package app.strato.data.repository

import android.content.Context
import android.net.Uri
import app.strato.data.local.CaptureItemDao
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.CaptureType
import app.strato.data.local.CollectionDao
import app.strato.data.local.CollectionEntity
import app.strato.data.local.MAX_TITLE_LENGTH
import app.strato.data.local.capped
import app.strato.data.local.SOURCE_ANDROID
import app.strato.data.local.SyncStatus
import app.strato.data.local.normalizeNote
import app.strato.data.local.parseTags
import app.strato.data.media.SignedUrlCache
import app.strato.data.prefs.AppSettings
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.remote.CreateItemRequest
import app.strato.data.remote.SupabaseApiException
import app.strato.data.remote.SupabaseClient
import app.strato.data.remote.SupabaseCollectionDto
import app.strato.data.remote.SupabaseItemDto
import app.strato.data.util.ClipboardInspector
import app.strato.data.util.ImageProcessor
import app.strato.data.util.IsoTime
import app.strato.sync.SyncWorker
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.io.IOException
import java.util.UUID

data class SyncOutcome(
    val isSuccess: Boolean,
    val retryable: Boolean = false,
    val uploadedCount: Int = 0,
    val pulledItemsCount: Int = 0,
    val pulledCollectionsCount: Int = 0,
    val errorMessage: String? = null
)

/** A failure that will fail identically on every retry (e.g. the local file is gone). */
class NonRetryableSyncException(message: String) : Exception(message)

class VaultRepository(
    private val context: Context,
    private val collectionDao: CollectionDao,
    private val captureItemDao: CaptureItemDao,
    private val settingsDataStore: SettingsDataStore,
    private val supabaseClient: SupabaseClient,
    private val imageProcessor: ImageProcessor
) {
    private val syncMutex = Mutex()

    private val signedUrls = SignedUrlCache { path, ttl ->
        supabaseClient.createSignedMediaUrl(path, ttl)
    }

    val settingsFlow: Flow<AppSettings> = settingsDataStore.settingsFlow
    val collectionsFlow: Flow<List<CollectionEntity>> = collectionDao.observeAll()
    val itemsFlow: Flow<List<CaptureItemEntity>> = captureItemDao.observeAll()
    val queueFlow: Flow<List<CaptureItemEntity>> = captureItemDao.observeQueue()
    val pendingCountFlow: Flow<Int> = captureItemDao.observePendingCount()

    suspend fun currentSettings(): AppSettings = settingsDataStore.currentSettings()

    /** Signed, cached URL for an object in the private `media` bucket; null if it cannot be signed. */
    suspend fun signedMediaUrl(mediaPath: String): String? =
        try {
            signedUrls.get(mediaPath)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }

    suspend fun signIn(email: String, password: String): Result<Unit> = runCatching {
        supabaseClient.signInWithPassword(email, password)
        SyncWorker.enqueue(context)
    }

    suspend fun refreshToken(): Result<Unit> = runCatching {
        supabaseClient.refreshSession()
    }

    /**
     * Signs out and removes this account's server-backed data from the device so the next account
     * never sees it. Unsynced captures (PENDING/FAILED) stay: they were made on this device and are
     * not recoverable from the server.
     */
    suspend fun signOut() {
        val userId = settingsDataStore.currentSettings().userId
        SyncWorker.cancel(context)
        syncMutex.withLock {
            runCatching { supabaseClient.signOut() }
            signedUrls.clear()
            captureItemDao.clearSyncedItems()
            collectionDao.deleteAll()
            if (userId.isNotBlank()) {
                settingsDataStore.setSyncCursor("collections", userId, 0L)
                settingsDataStore.setSyncCursor("items", userId, 0L)
            }
        }
    }

    suspend fun createCollection(name: String, color: String? = null): Result<CollectionEntity> =
        runCatching {
            val entity = supabaseClient.createCollection(name, color).toEntity()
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
        tagsInput: String = "",
        note: String? = null
    ): Result<CaptureItemEntity> = runCatching {
        val settings = settingsDataStore.currentSettings()
        val trimmedInput = rawTextOrUrl.trim()

        var preparedLocalPath: String? = null
        val captureType: String
        var resolvedUrl: String? = null
        var resolvedDescription: String? = null

        if (imageUri != null) {
            val prepared = imageProcessor.compressUriToPendingFile(imageUri)
            preparedLocalPath = prepared.localFile.absolutePath
            captureType = CaptureType.IMAGE
            resolvedDescription = trimmedInput.takeIf { it.isNotBlank() }
        } else {
            val extractedUrl = ClipboardInspector.extractFirstUrl(trimmedInput)
            if (extractedUrl != null) {
                captureType = CaptureType.LINK
                resolvedUrl = extractedUrl
                resolvedDescription = trimmedInput.takeIf { it != extractedUrl }
            } else {
                captureType = CaptureType.NOTE
                resolvedDescription = trimmedInput
            }
        }

        if (captureType != CaptureType.IMAGE && resolvedUrl.isNullOrBlank() && resolvedDescription.isNullOrBlank()) {
            throw IllegalArgumentException("Enter an https link, a note, or attach an image to save.")
        }

        val userTitle = title?.trim()?.takeIf { it.isNotBlank() }
        val now = System.currentTimeMillis()
        val entity = CaptureItemEntity(
            localId = UUID.randomUUID().toString(),
            userId = settings.userId.takeIf { it.isNotBlank() },
            type = captureType,
            title = userTitle ?: deriveDefaultTitle(captureType, resolvedUrl, resolvedDescription),
            titleIsAuto = userTitle == null,
            url = resolvedUrl,
            description = resolvedDescription,
            note = normalizeNote(note),
            localImagePath = preparedLocalPath,
            collectionId = collectionId?.takeIf { it.isNotBlank() },
            tagsCsv = parseTags(tagsInput).joinToString(","),
            source = SOURCE_ANDROID,
            syncStatus = SyncStatus.PENDING,
            createdAt = now,
            updatedAt = now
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

    /** Called by the worker when WorkManager gives up: surface the stuck items for manual retry. */
    suspend fun markRetriesExhausted() {
        captureItemDao.getPendingItems()
            .filter { it.lastError != null }
            .forEach { captureItemDao.updateSyncState(it.localId, SyncStatus.FAILED, it.lastError) }
    }

    /** Soft delete on the server (`deleted_at`), hard delete locally. Storage objects are untouched. */
    suspend fun deleteItem(item: CaptureItemEntity): Result<Unit> = runCatching {
        if (item.remoteId != null) {
            val settings = settingsDataStore.currentSettings()
            if (!settings.isSignedIn) {
                throw IllegalStateException("Sign in to delete synced references.")
            }
            supabaseClient.softDeleteItem(item.remoteId, IsoTime.format(System.currentTimeMillis()))
        }
        item.localImagePath?.let { path ->
            runCatching { File(path).delete() }
        }
        captureItemDao.deleteByLocalId(item.localId)
    }

    /**
     * 1. Push PENDING captures (upload image to the private bucket, scrape link metadata, upsert).
     * 2. Pull collections, then items, with `rev > cursor`, 500 per page, until a short page.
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

        captureItemDao.resetSyncingToPending()

        for (item in captureItemDao.getPendingItems()) {
            captureItemDao.updateSyncState(item.localId, SyncStatus.SYNCING, null)
            try {
                pushItem(item, settings)
                uploadedCount++
            } catch (e: CancellationException) {
                captureItemDao.updateSyncState(item.localId, SyncStatus.PENDING, null)
                throw e
            } catch (e: Exception) {
                val msg = e.message ?: "Sync failed"
                lastErrorMsg = msg
                if (isRetryable(e)) {
                    // Stays in the queue; WorkManager backoff will bring us back.
                    captureItemDao.updateSyncState(item.localId, SyncStatus.PENDING, msg)
                    anyRetryableFailure = true
                } else {
                    captureItemDao.updateSyncState(item.localId, SyncStatus.FAILED, msg)
                }
            }
        }

        var pulledCollections = 0
        var pulledItems = 0
        try {
            pulledCollections = pullCollections(settings.userId)
            pulledItems = pullItems(settings.userId)
            cleanupOrphanedUploads()
            settingsDataStore.setLastSyncEpochMillis(System.currentTimeMillis())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            lastErrorMsg = e.message ?: "Unable to refresh data from Supabase."
            if (isRetryable(e)) anyRetryableFailure = true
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

    private suspend fun pushItem(item: CaptureItemEntity, settings: AppSettings) {
        var current = item

        if (current.type == CaptureType.IMAGE && current.mediaPath.isNullOrBlank()) {
            val localPath = current.localImagePath
                ?: throw NonRetryableSyncException("Local image file is missing, so it cannot be uploaded.")
            val file = File(localPath)
            if (!file.exists()) {
                throw NonRetryableSyncException("Local image file no longer exists, so it cannot be uploaded.")
            }
            val upload = supabaseClient.uploadImageToMediaBucket(
                imageFile = file,
                fileName = file.name.substringAfter("_", file.name)
            )
            captureItemDao.updateUploadedMedia(current.localId, upload.mediaPath)
            current = current.copy(mediaPath = upload.mediaPath)
        }

        // A link the user titled is still scraped for its preview; the typed title is kept.
        if (current.type == CaptureType.LINK && !current.url.isNullOrBlank() &&
            (current.titleIsAuto || current.imageUrl == null)
        ) {
            // Best effort: scrape() returning null (offline function, blocked site) is not an error.
            val scraped = supabaseClient.scrapeLink(current.url!!)
            if (scraped != null) {
                val title = titleAfterScrape(current, scraped.title)
                val description = current.description ?: scraped.description?.trim()?.takeIf { it.isNotEmpty() }
                val image = scraped.imageUrl?.takeIf { it.startsWith("https://") }
                captureItemDao.updateScraped(
                    localId = current.localId,
                    title = title,
                    description = description,
                    imageUrl = image ?: current.imageUrl
                )
                current = current.copy(
                    title = title,
                    description = description,
                    imageUrl = image ?: current.imageUrl
                )
            }
        }

        val saved = supabaseClient.upsertItem(
            CreateItemRequest(
                id = current.remoteId ?: current.localId,
                userId = settings.userId,
                collectionId = current.collectionId,
                type = current.type,
                url = current.url,
                title = current.title.orEmpty().take(500),
                description = current.description?.take(20000),
                note = normalizeNote(current.note),
                imageUrl = current.imageUrl,
                mediaPath = current.mediaPath,
                tags = current.tagList(),
                isFavorite = current.isFavorite,
                source = current.source ?: SOURCE_ANDROID,
                createdAt = IsoTime.format(current.createdAt)
            )
        )
        captureItemDao.markSynced(
            localId = current.localId,
            remoteId = saved.id,
            userId = saved.userId ?: settings.userId,
            imageUrl = saved.imageUrl ?: current.imageUrl,
            mediaPath = saved.mediaPath ?: current.mediaPath,
            rev = saved.rev
        )
    }

    private suspend fun pullCollections(userId: String): Int {
        var cursor = settingsDataStore.getSyncCursor(TABLE_COLLECTIONS, userId)
        var total = 0
        while (true) {
            val page = supabaseClient.fetchCollectionsPage(cursor, PAGE_SIZE)
            if (page.isEmpty()) break
            val (tombstones, live) = page.partition { it.deletedAt != null }
            if (tombstones.isNotEmpty()) collectionDao.deleteByIds(tombstones.map { it.id })
            if (live.isNotEmpty()) collectionDao.upsertAll(live.map { it.toEntity() })
            total += page.size
            val next = page.maxOf { it.rev }
            if (next <= cursor) break
            cursor = next
            settingsDataStore.setSyncCursor(TABLE_COLLECTIONS, userId, cursor)
            if (page.size < PAGE_SIZE) break
        }
        return total
    }

    private suspend fun pullItems(userId: String): Int {
        var cursor = settingsDataStore.getSyncCursor(TABLE_ITEMS, userId)
        var total = 0
        while (true) {
            val page = supabaseClient.fetchItemsPage(cursor, PAGE_SIZE)
            if (page.isEmpty()) break
            applyItemPage(page, userId)
            total += page.size
            val next = page.maxOf { it.rev }
            if (next <= cursor) break
            cursor = next
            settingsDataStore.setSyncCursor(TABLE_ITEMS, userId, cursor)
            if (page.size < PAGE_SIZE) break
        }
        return total
    }

    private suspend fun applyItemPage(page: List<SupabaseItemDto>, userId: String) {
        val existingByRemote = captureItemDao.getByRemoteIds(page.map { it.id }).associateBy { it.remoteId }
        val (tombstones, live) = page.partition { it.deletedAt != null }

        tombstones.forEach { dto ->
            existingByRemote[dto.id]
                ?.takeIf { it.syncStatus == SyncStatus.SYNCED }
                ?.localImagePath
                ?.let { runCatching { File(it).delete() } }
        }
        if (tombstones.isNotEmpty()) captureItemDao.deleteSyncedByRemoteIds(tombstones.map { it.id })

        // A push whose response was lost is on the server, but not yet linked to its local row.
        val unsynced = captureItemDao.getUnsyncedLocalIds(live.map { it.id }).toSet()
        val now = System.currentTimeMillis()
        val mapped = live.mapNotNull { dto ->
            val existing = existingByRemote[dto.id]
            // Never overwrite a local capture that has not finished syncing.
            if (dto.id in unsynced || existing != null && existing.syncStatus != SyncStatus.SYNCED) {
                return@mapNotNull null
            }
            val type = dto.type ?: when {
                !dto.mediaPath.isNullOrBlank() || !dto.imageUrl.isNullOrBlank() -> CaptureType.IMAGE
                !dto.url.isNullOrBlank() -> CaptureType.LINK
                else -> CaptureType.NOTE
            }
            CaptureItemEntity(
                localId = existing?.localId ?: dto.id,
                remoteId = dto.id,
                userId = dto.userId ?: userId,
                type = type,
                title = dto.title?.takeIf { it.isNotBlank() }
                    ?: deriveDefaultTitle(type, dto.url, dto.description),
                titleIsAuto = dto.title.isNullOrBlank(),
                url = dto.url,
                description = dto.description,
                note = dto.note,
                localImagePath = existing?.localImagePath,
                imageUrl = dto.imageUrl,
                mediaPath = dto.mediaPath,
                collectionId = dto.collectionId,
                tagsCsv = dto.tags.orEmpty().joinToString(","),
                patternsCsv = dto.patterns?.joinToString(","),
                platform = dto.platform,
                colorsCsv = dto.colors?.joinToString(","),
                isFavorite = dto.isFavorite,
                source = dto.source,
                syncStatus = SyncStatus.SYNCED,
                lastError = null,
                createdAt = IsoTime.parse(dto.createdAt) ?: existing?.createdAt ?: now,
                updatedAt = IsoTime.parse(dto.updatedAt) ?: now,
                rev = dto.rev
            )
        }
        if (mapped.isNotEmpty()) captureItemDao.insertAll(mapped)
    }

    private fun SupabaseCollectionDto.toEntity(): CollectionEntity {
        val now = System.currentTimeMillis()
        return CollectionEntity(
            id = id,
            parentId = parentId,
            name = name,
            color = color,
            icon = icon,
            createdAt = IsoTime.parse(createdAt) ?: now,
            updatedAt = IsoTime.parse(updatedAt) ?: now,
            rev = rev
        )
    }

    private fun deriveDefaultTitle(type: String, url: String?, description: String?): String {
        return when (type) {
            CaptureType.LINK -> {
                val host = runCatching { Uri.parse(url).host?.removePrefix("www.") }.getOrNull()
                host ?: url?.take(48) ?: "Saved Link"
            }
            CaptureType.IMAGE -> description?.take(48)?.ifBlank { null } ?: "Saved Image"
            else -> description?.lineSequence()?.firstOrNull()?.take(60)?.ifBlank { null } ?: "Quick Note"
        }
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
        private const val TABLE_COLLECTIONS = "collections"

        /**
         * Names the items cursor. It was "items" until patterns, platform and colours were stored:
         * a new name starts at 0, so everything already synced is pulled once more.
         */
        const val TABLE_ITEMS = "items_find"
        private const val PAGE_SIZE = SupabaseClient.SYNC_PAGE_SIZE

        /** A page title only ever replaces an automatic one, never one the user typed. */
        fun titleAfterScrape(item: CaptureItemEntity, scrapedTitle: String?): String? =
            scrapedTitle?.trim()?.takeIf { item.titleIsAuto && it.isNotEmpty() }?.capped(MAX_TITLE_LENGTH)
                ?: item.title

        /** 4xx except 408/429 and local-file problems are permanent; network errors and 5xx are not. */
        fun isRetryable(e: Exception): Boolean = when (e) {
            is SupabaseApiException -> e.isRetryable
            is NonRetryableSyncException -> false
            is IOException -> true
            else -> false
        }
    }
}
