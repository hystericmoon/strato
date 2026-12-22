package app.strato.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface CollectionDao {
    @Query("SELECT * FROM collections ORDER BY name COLLATE NOCASE ASC")
    fun observeAll(): Flow<List<CollectionEntity>>

    @Query("SELECT * FROM collections ORDER BY name COLLATE NOCASE ASC")
    suspend fun getAll(): List<CollectionEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(collections: List<CollectionEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(collection: CollectionEntity)

    @Query("DELETE FROM collections WHERE id IN (:ids)")
    suspend fun deleteByIds(ids: List<String>)

    @Query("DELETE FROM collections")
    suspend fun deleteAll()
}

@Dao
interface CaptureItemDao {
    @Query("SELECT * FROM capture_items ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<CaptureItemEntity>>

    @Query("SELECT * FROM capture_items WHERE syncStatus IN ('PENDING', 'SYNCING', 'FAILED') ORDER BY createdAt DESC")
    fun observeQueue(): Flow<List<CaptureItemEntity>>

    @Query("SELECT COUNT(*) FROM capture_items WHERE syncStatus IN ('PENDING', 'FAILED')")
    fun observePendingCount(): Flow<Int>

    /** Only PENDING: FAILED items are non-retryable until the user retries them explicitly. */
    @Query("SELECT * FROM capture_items WHERE syncStatus = 'PENDING' ORDER BY createdAt ASC")
    suspend fun getPendingItems(): List<CaptureItemEntity>

    @Query("SELECT * FROM capture_items WHERE localId = :localId LIMIT 1")
    suspend fun getByLocalId(localId: String): CaptureItemEntity?

    @Query("SELECT * FROM capture_items WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getByRemoteId(remoteId: String): CaptureItemEntity?

    @Query("SELECT * FROM capture_items WHERE remoteId IN (:remoteIds)")
    suspend fun getByRemoteIds(remoteIds: List<String>): List<CaptureItemEntity>

    @Query("SELECT localId FROM capture_items WHERE localId IN (:localIds) AND syncStatus != 'SYNCED'")
    suspend fun getUnsyncedLocalIds(localIds: List<String>): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(item: CaptureItemEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(items: List<CaptureItemEntity>)

    @Query("SELECT localImagePath FROM capture_items WHERE localImagePath IS NOT NULL")
    suspend fun getAllLocalImagePaths(): List<String>

    @Update
    suspend fun update(item: CaptureItemEntity)

    @Query("UPDATE capture_items SET syncStatus = :status, lastError = :error, updatedAt = :updatedAt WHERE localId = :localId")
    suspend fun updateSyncState(
        localId: String,
        status: String,
        error: String?,
        updatedAt: Long = System.currentTimeMillis()
    )

    /** An image that already reached the bucket must not be uploaded again on retry. */
    @Query("UPDATE capture_items SET mediaPath = :mediaPath, updatedAt = :updatedAt WHERE localId = :localId")
    suspend fun updateUploadedMedia(
        localId: String,
        mediaPath: String,
        updatedAt: Long = System.currentTimeMillis()
    )

    @Query(
        """
        UPDATE capture_items
        SET title = :title, titleIsAuto = 0, description = :description, imageUrl = :imageUrl,
            updatedAt = :updatedAt
        WHERE localId = :localId
        """
    )
    suspend fun updateScraped(
        localId: String,
        title: String?,
        description: String?,
        imageUrl: String?,
        updatedAt: Long = System.currentTimeMillis()
    )

    @Query(
        """
        UPDATE capture_items
        SET remoteId = :remoteId,
            userId = :userId,
            imageUrl = :imageUrl,
            mediaPath = :mediaPath,
            rev = :rev,
            titleIsAuto = 0,
            syncStatus = 'SYNCED',
            lastError = NULL,
            updatedAt = :updatedAt
        WHERE localId = :localId
        """
    )
    suspend fun markSynced(
        localId: String,
        remoteId: String?,
        userId: String?,
        imageUrl: String?,
        mediaPath: String?,
        rev: Long = 0L,
        updatedAt: Long = System.currentTimeMillis()
    )

    @Query("DELETE FROM capture_items WHERE localId = :localId")
    suspend fun deleteByLocalId(localId: String)

    /** Tombstone from the server. Pending local rows are left alone. */
    @Query("DELETE FROM capture_items WHERE remoteId IN (:remoteIds) AND syncStatus = 'SYNCED'")
    suspend fun deleteSyncedByRemoteIds(remoteIds: List<String>)

    @Query("DELETE FROM capture_items WHERE syncStatus = 'SYNCED'")
    suspend fun clearSyncedItems()

    @Query("UPDATE capture_items SET syncStatus = 'PENDING', lastError = NULL WHERE syncStatus = 'FAILED'")
    suspend fun resetFailedToPending()

    /** A process death mid-sync leaves SYNCING rows behind. */
    @Query("UPDATE capture_items SET syncStatus = 'PENDING' WHERE syncStatus = 'SYNCING'")
    suspend fun resetSyncingToPending()
}
