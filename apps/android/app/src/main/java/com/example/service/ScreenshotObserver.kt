package com.example.service

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import androidx.core.content.ContextCompat

/**
 * Observes MediaStore.Images.Media for newly created screenshots while the Floating Bubble
 * foreground service is active and the user has granted runtime media permission + enabled the
 * Screenshot Auto-Prompt setting.
 */
class ScreenshotObserver(
    private val context: Context,
    private val onScreenshotDetected: (Uri) -> Unit
) {
    private var isRegistered = false
    private var lastDetectedMediaId: Long = -1L
    private var lastTriggerTimeMillis: Long = 0L

    private val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean, uri: Uri?) {
            super.onChange(selfChange, uri)
            if (!hasMediaReadPermission(context)) return
            inspectLatestImage()
        }
    }

    fun start() {
        if (isRegistered) return
        if (!hasMediaReadPermission(context)) return
        // Seed with current newest ID so existing screenshots don't trigger immediately on start
        lastDetectedMediaId = queryNewestImageId() ?: -1L
        context.contentResolver.registerContentObserver(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            true,
            observer
        )
        isRegistered = true
    }

    fun stop() {
        if (!isRegistered) return
        runCatching { context.contentResolver.unregisterContentObserver(observer) }
        isRegistered = false
    }

    private fun inspectLatestImage() {
        val nowMillis = System.currentTimeMillis()
        if (nowMillis - lastTriggerTimeMillis < 1200L) return

        val projection = buildList {
            add(MediaStore.Images.Media._ID)
            add(MediaStore.Images.Media.DISPLAY_NAME)
            add(MediaStore.Images.Media.DATE_ADDED)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                add(MediaStore.Images.Media.RELATIVE_PATH)
                add(MediaStore.Images.Media.IS_PENDING)
            } else {
                @Suppress("DEPRECATION")
                add(MediaStore.Images.Media.DATA)
            }
        }.toTypedArray()

        runCatching {
            context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                projection,
                null,
                null,
                "${MediaStore.Images.Media.DATE_ADDED} DESC"
            )?.use { cursor ->
                if (!cursor.moveToFirst()) return

                val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                val nameIdx = cursor.getColumnIndex(MediaStore.Images.Media.DISPLAY_NAME)
                val dateAddedIdx = cursor.getColumnIndex(MediaStore.Images.Media.DATE_ADDED)

                val mediaId = cursor.getLong(idIdx)
                if (mediaId <= lastDetectedMediaId) return

                // Ignore incomplete pending writes on Android 10+
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val pendingIdx = cursor.getColumnIndex(MediaStore.Images.Media.IS_PENDING)
                    if (pendingIdx >= 0 && cursor.getInt(pendingIdx) == 1) return
                }

                val dateAddedSec = if (dateAddedIdx >= 0) cursor.getLong(dateAddedIdx) else 0L
                val nowSec = nowMillis / 1000L
                if (dateAddedSec > 0L && (nowSec - dateAddedSec) > 25L) return

                val displayName = if (nameIdx >= 0) cursor.getString(nameIdx).orEmpty() else ""
                val pathHint = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val relIdx = cursor.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
                    if (relIdx >= 0) cursor.getString(relIdx).orEmpty() else ""
                } else {
                    @Suppress("DEPRECATION")
                    val dataIdx = cursor.getColumnIndex(MediaStore.Images.Media.DATA)
                    if (dataIdx >= 0) cursor.getString(dataIdx).orEmpty() else ""
                }

                val combined = "$displayName $pathHint".lowercase()
                val looksLikeScreenshot = combined.contains("screenshot") ||
                    combined.contains("screen_shot") ||
                    combined.contains("screencap")

                if (looksLikeScreenshot) {
                    lastDetectedMediaId = mediaId
                    lastTriggerTimeMillis = nowMillis
                    val contentUri = ContentUris.withAppendedId(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                        mediaId
                    )
                    onScreenshotDetected(contentUri)
                }
            }
        }
    }

    private fun queryNewestImageId(): Long? {
        return runCatching {
            context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                arrayOf(MediaStore.Images.Media._ID),
                null,
                null,
                "${MediaStore.Images.Media._ID} DESC"
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID))
                } else null
            }
        }.getOrNull()
    }

    companion object {
        fun requiredPermission(): String {
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Manifest.permission.READ_MEDIA_IMAGES
            } else {
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
        }

        fun hasMediaReadPermission(context: Context): Boolean {
            return ContextCompat.checkSelfPermission(
                context,
                requiredPermission()
            ) == PackageManager.PERMISSION_GRANTED
        }
    }
}
