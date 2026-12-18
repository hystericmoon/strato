package com.example.data.repository

import android.content.Context
import android.net.Uri
import com.example.data.local.CaptureItemDao
import com.example.data.local.CaptureItemEntity
import com.example.data.local.CaptureType
import com.example.data.local.CollectionDao
import com.example.data.local.CollectionEntity
import com.example.data.local.SyncStatus
import com.example.data.prefs.AppSettings
import com.example.data.prefs.SettingsDataStore
import com.example.data.remote.SupabaseApiException
import com.example.data.remote.SupabaseClient
import com.example.data.util.ClipboardInspector
import com.example.data.util.ImageProcessor
import com.example.sync.SyncWorker
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class SyncOutcome(
    val isSuccess: Boolean,
    val retryable: Boolean = false,
    val uploadedCount: Int = 0,
    val pulledItemsCount: Int = 0,
    val pulledCollectionsCount: Int = 0,
    val errorMessage: String? = null
)

class VaultRepository(
    private val context: Context,
    private val collectionDao: CollectionDao,
    private val captureItemDao: CaptureItemDao,
    private val settingsDataStore: SettingsDataStore,
    private val supabaseClient: SupabaseClient,
    private val imageProcessor: ImageProcessor
) {
    private val syncMutex = Mutex()

    val settingsFlow: Flow<AppSettings> = settingsDataStore.settingsFlow
    val collectionsFlow: Flow<List<CollectionEntity>> = collectionDao.observeAll()
    val itemsFlow: Flow<List<CaptureItemEntity>> = captureItemDao.observeAll()
    val queueFlow: Flow<List<CaptureItemEntity>> = captureItemDao.observeQueue()
    val pendingCountFlow: Flow<Int> = captureItemDao.observePendingCount()

    suspend fun currentSettings(): AppSettings = settingsDataStore.currentSettings()

    suspend fun signIn(email: String, password: String): Result<Unit> = runCatching {
        supabaseClient.signInWithPassword(email, password)
        SyncWorker.enqueue(context)
    }

    suspend fun refreshToken(): Result<Unit> = runCatching {
        supabaseClient.refreshSession()
    }

    suspend fun signOut() {
        supabaseClient.signOut()
    }

    suspend fun createCollection(name: String, color: String? = null): Result<CollectionEntity> =
        runCatching {
            val dto = supabaseClient.createCollection(name, color)
            val entity = CollectionEntity(
                id = dto.id,
                name = dto.name,
                color = dto.color,
                icon = dto.icon
            )
            collectionDao.upsert(entity)
            entity
        }

    /**
     * Offline-first save: always inserts into Room with syncStatus = PENDING first so captures are
     * never lost when offline, then schedules WorkManager to sync to Supabase.
     */
    suspend fun enqueueCapture(
        rawTextOrUrl: String,
        title: String? = null,
        imageUri: Uri? = null,
        collectionId: String? = null,
        tagsInput: String = ""
    ): Result<CaptureItemEntity> = runCatching {
        val settings = settingsDataStore.currentSettings()
        val trimmedInput = rawTextOrUrl.trim()

        var preparedLocalPath: String? = null
        var captureType: String
        var resolvedUrl: String? = null
        var resolvedContent: String? = null

        if (imageUri != null) {
            val prepared = imageProcessor.compressUriToPendingFile(imageUri)
            preparedLocalPath = prepared.localFile.absolutePath
            captureType = CaptureType.IMAGE
            resolvedContent = trimmedInput.takeIf { it.isNotBlank() }
        } else {
            val extractedUrl = ClipboardInspector.extractFirstUrl(trimmedInput)
            if (extractedUrl != null) {
                captureType = CaptureType.LINK
                resolvedUrl = extractedUrl
                resolvedContent = trimmedInput.takeIf { it != extractedUrl }
            } else {
                captureType = CaptureType.NOTE
                resolvedContent = trimmedInput
            }
        }

        if (captureType != CaptureType.IMAGE && resolvedUrl.isNullOrBlank() && resolvedContent.isNullOrBlank()) {
            throw IllegalArgumentException("Enter a URL, note, or attach an image to save.")
        }

        val normalizedTags = tagsInput
            .split(",", " ")
            .map { it.trim().removePrefix("#") }
            .filter { it.isNotEmpty() }
            .distinct()
            .joinToString(",")

        val entity = CaptureItemEntity(
            localId = UUID.randomUUID().toString(),
            userId = settings.userId.takeIf { it.isNotBlank() },
            type = captureType,
            title = title?.trim()?.takeIf { it.isNotBlank() }
                ?: deriveDefaultTitle(captureType, resolvedUrl, resolvedContent),
            url = resolvedUrl,
            content = resolvedContent,
            localImagePath = preparedLocalPath,
            collectionId = collectionId?.takeIf { it.isNotBlank() },
            tagsCsv = normalizedTags,
            syncStatus = SyncStatus.PENDING,
            createdAt = System.currentTimeMillis(),
            updatedAt = System.currentTimeMillis()
        )

        captureItemDao.insert(entity)
        SyncWorker.enqueue(context)
        entity
    }

    suspend fun retryFailedItems() {
        captureItemDao.resetFailedToPending()
        SyncWorker.enqueue(context)
    }

    suspend fun retrySingleItem(localId: String) {
        captureItemDao.updateSyncState(localId, SyncStatus.PENDING, null)
        SyncWorker.enqueue(context)
    }

    suspend fun deleteItem(item: CaptureItemEntity): Result<Unit> = runCatching {
        val settings = settingsDataStore.currentSettings()
        if (item.remoteId != null && settings.isSignedIn) {
            supabaseClient.deleteItem(item.remoteId)
        }
        item.localImagePath?.let { path ->
            runCatching { File(path).delete() }
        }
        captureItemDao.deleteByLocalId(item.localId)
    }

    /**
     * Pushes all PENDING/FAILED captures (uploading compressed images to media/{user_id}/{timestamp}-{filename}
     * first) and pulls the latest collections and recent items from Supabase.
     */
    suspend fun syncAllNow(): SyncOutcome = syncMutex.withLock {
        val settings = settingsDataStore.currentSettings()
        if (!settings.isSignedIn) {
            return@withLock SyncOutcome(
                isSuccess = false,
                retryable = false,
                errorMessage = "Configure Supabase and sign in to sync."
            )
        }

        var uploadedCount = 0
        var anyRetryableFailure = false
        var lastErrorMsg: String? = null

        // 1. Push pending/failed offline captures
        val pendingItems = captureItemDao.getPendingItems()
        for (item in pendingItems) {
            captureItemDao.updateSyncState(item.localId, SyncStatus.SYNCING, null)
            try {
                var uploadedUrl = item.remoteImageUrl
                var uploadedStoragePath = item.storagePath

                if (item.type == CaptureType.IMAGE && uploadedUrl.isNullOrBlank()) {
                    val localPath = item.localImagePath
                        ?: throw IllegalStateException("Local image file missing for upload.")
                    val file = File(localPath)
                    if (!file.exists()) {
                        throw IllegalStateException("Compressed image file no longer exists.")
                    }
                    val upload = supabaseClient.uploadImageToMediaBucket(
                        imageFile = file,
                        sanitizedFilename = file.name.substringAfter("_", file.name)
                    )
                    uploadedUrl = upload.publicUrl
                    uploadedStoragePath = upload.storagePath
                    captureItemDao.updateUploadedMedia(
                        localId = item.localId,
                        remoteImageUrl = upload.publicUrl,
                        storagePath = upload.storagePath
                    )
                }

                val inserted = supabaseClient.insertItem(
                    type = item.type,
                    title = item.title,
                    url = item.url,
                    content = item.content,
                    imageUrl = uploadedUrl,
                    collectionId = item.collectionId,
                    tags = item.tagList()
                )

                captureItemDao.markSynced(
                    localId = item.localId,
                    remoteId = inserted.id,
                    remoteImageUrl = inserted.imageUrl ?: uploadedUrl,
                    storagePath = uploadedStoragePath
                )
                uploadedCount++
            } catch (e: Exception) {
                val msg = e.message ?: "Sync failed"
                lastErrorMsg = msg
                captureItemDao.updateSyncState(item.localId, SyncStatus.FAILED, msg)
                if (e !is SupabaseApiException || e.statusCode !in 400..499 || e.statusCode == 408 || e.statusCode == 429) {
                    anyRetryableFailure = true
                }
            }
        }

        // 2. Pull collections & recent items from Supabase
        var pulledCollections = 0
        var pulledItems = 0
        try {
            val remoteCollections = supabaseClient.fetchCollections()
            val mappedCollections = remoteCollections.map { dto ->
                CollectionEntity(
                    id = dto.id,
                    name = dto.name,
                    color = dto.color,
                    icon = dto.icon
                )
            }
            collectionDao.replaceAll(mappedCollections)
            pulledCollections = mappedCollections.size

            val remoteItems = supabaseClient.fetchRecentItems(limit = 100)
            val nowMillis = System.currentTimeMillis()
            val mappedItems = remoteItems.mapNotNull { dto ->
                val remoteId = dto.id ?: return@mapNotNull null
                val existing = captureItemDao.getByRemoteId(remoteId)
                val parsedTimestamp = parseIsoTimestamp(dto.createdAt)
                    ?: existing?.createdAt
                    ?: nowMillis
                CaptureItemEntity(
                    localId = existing?.localId ?: remoteId,
                    remoteId = remoteId,
                    userId = dto.userId ?: settings.userId,
                    type = dto.type ?: when {
                        !dto.imageUrl.isNullOrBlank() -> CaptureType.IMAGE
                        !dto.url.isNullOrBlank() -> CaptureType.LINK
                        else -> CaptureType.NOTE
                    },
                    title = dto.title ?: deriveDefaultTitle(
                        dto.type ?: CaptureType.NOTE,
                        dto.url,
                        dto.content
                    ),
                    url = dto.url,
                    content = dto.content,
                    localImagePath = existing?.localImagePath,
                    remoteImageUrl = dto.imageUrl,
                    storagePath = existing?.storagePath,
                    collectionId = dto.collectionId,
                    tagsCsv = dto.tags.orEmpty().joinToString(","),
                    syncStatus = SyncStatus.SYNCED,
                    lastError = null,
                    createdAt = parsedTimestamp,
                    updatedAt = nowMillis
                )
            }
            if (mappedItems.isNotEmpty()) {
                captureItemDao.insertAll(mappedItems)
            }
            pulledItems = mappedItems.size
            cleanupOrphanedUploads()
            settingsDataStore.setLastSyncEpochMillis(System.currentTimeMillis())
        } catch (e: Exception) {
            lastErrorMsg = e.message ?: "Unable to refresh data from Supabase."
            anyRetryableFailure = e !is SupabaseApiException || e.statusCode !in 400..499
        }

        SyncOutcome(
            isSuccess = lastErrorMsg == null,
            retryable = anyRetryableFailure,
            uploadedCount = uploadedCount,
            pulledItemsCount = pulledItems,
            pulledCollectionsCount = pulledCollections,
            errorMessage = lastErrorMsg
        )
    }

    private fun deriveDefaultTitle(type: String, url: String?, content: String?): String {
        return when (type) {
            CaptureType.LINK -> {
                val host = runCatching { Uri.parse(url).host?.removePrefix("www.") }.getOrNull()
                host ?: url?.take(48) ?: "Saved Link"
            }
            CaptureType.IMAGE -> content?.take(48)?.ifBlank { null } ?: "Captured Image"
            else -> content?.lineSequence()?.firstOrNull()?.take(60)?.ifBlank { null } ?: "Quick Note"
        }
    }

    private fun parseIsoTimestamp(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        val formatters = isoDateFormatters.get() ?: return null
        for (formatter in formatters) {
            val parsed = runCatching { formatter.parse(iso)?.time }.getOrNull()
            if (parsed != null) return parsed
        }
        return null
    }

    private suspend fun cleanupOrphanedUploads() {
        runCatching {
            val uploadsDir = File(context.filesDir, "pending_uploads")
            if (!uploadsDir.isDirectory) return
            val referencedPaths = captureItemDao.getAllLocalImagePaths().toHashSet()
            val cutoffMillis = System.currentTimeMillis() - 60_000L
            uploadsDir.listFiles()?.forEach { file ->
                if (file.isFile &&
                    file.lastModified() < cutoffMillis &&
                    file.absolutePath !in referencedPaths
                ) {
                    file.delete()
                }
            }
        }
    }

    companion object {
        private val isoDateFormatters = object : ThreadLocal<List<SimpleDateFormat>>() {
            override fun initialValue(): List<SimpleDateFormat> {
                val utc = TimeZone.getTimeZone("UTC")
                return listOf(
                    "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
                    "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
                    "yyyy-MM-dd'T'HH:mm:ssXXX",
                    "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
                    "yyyy-MM-dd'T'HH:mm:ss'Z'"
                ).map { pattern ->
                    SimpleDateFormat(pattern, Locale.US).apply { timeZone = utc }
                }
            }
        }
    }
}
