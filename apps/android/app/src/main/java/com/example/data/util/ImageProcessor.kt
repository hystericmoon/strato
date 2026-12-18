package com.example.data.util

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

data class PreparedImage(
    val localFile: File,
    val sanitizedFilename: String
)

class ImageProcessor(private val context: Context) {

    private val pendingUploadsDir: File
        get() = File(context.filesDir, "pending_uploads").apply { mkdirs() }

    /**
     * Reads an image from a content:// or file:// Uri, scales it down to max 1600px on the longest
     * edge, compresses to JPEG (quality 82), and stores it in app-private storage so WorkManager
     * can reliably upload it later even when offline or after temporary URI permissions expire.
     */
    suspend fun compressUriToPendingFile(
        uri: Uri,
        preferredName: String? = null
    ): PreparedImage = withContext(Dispatchers.IO) {
        val rawName = preferredName ?: queryDisplayName(uri) ?: "image.jpg"
        val baseName = rawName
            .substringBeforeLast(".")
            .replace(Regex("[^a-zA-Z0-9_-]"), "_")
            .trim('_')
            .take(48)
            .ifBlank { "capture" }
        val sanitizedFilename = "$baseName.jpg"

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, bounds)
        } ?: throw IOException("Unable to open image stream.")

        val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDim = 1600)
        val decodeOpts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }

        val bitmap = context.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, decodeOpts)
        } ?: throw IOException("Unable to decode image.")

        val scaledBitmap = scaleDownIfNeeded(bitmap, maxDim = 1600)
        val outFile = File(pendingUploadsDir, "${System.currentTimeMillis()}_$sanitizedFilename")

        try {
            FileOutputStream(outFile).use { fos ->
                if (!scaledBitmap.compress(Bitmap.CompressFormat.JPEG, 82, fos)) {
                    throw IOException("Failed to compress image as JPEG.")
                }
                fos.flush()
            }
        } finally {
            if (scaledBitmap !== bitmap) {
                scaledBitmap.recycle()
            }
            bitmap.recycle()
        }

        PreparedImage(localFile = outFile, sanitizedFilename = sanitizedFilename)
    }

    private fun queryDisplayName(uri: Uri): String? {
        return runCatching {
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) cursor.getString(idx) else null
                } else null
            }
        }.getOrNull()
    }

    private fun calculateInSampleSize(width: Int, height: Int, maxDim: Int): Int {
        if (width <= 0 || height <= 0) return 1
        var inSampleSize = 1
        val longest = maxOf(width, height)
        while ((longest / inSampleSize) > maxDim * 2) {
            inSampleSize *= 2
        }
        return inSampleSize
    }

    private fun scaleDownIfNeeded(source: Bitmap, maxDim: Int): Bitmap {
        val longest = maxOf(source.width, source.height)
        if (longest <= maxDim) return source
        val ratio = maxDim.toFloat() / longest.toFloat()
        val targetW = (source.width * ratio).toInt().coerceAtLeast(1)
        val targetH = (source.height * ratio).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(source, targetW, targetH, true)
    }
}
