package com.example.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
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

    @Query("DELETE FROM collections")
    suspend fun clearAll()

    @Transaction
    suspend fun replaceAll(collections: List<CollectionEntity>) {
        clearAll()
        if (collections.isNotEmpty()) {
            upsertAll(collections)
        }
    }
}

@Dao
interface CaptureItemDao {
    @Query("SELECT * FROM capture_items ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<CaptureItemEntity>>

    @Query("SELECT * FROM capture_items WHERE syncStatus IN ('PENDING', 'SYNCING', 'FAILED') ORDER BY createdAt DESC")
    fun observeQueue(): Flow<List<CaptureItemEntity>>

    @Query("SELECT COUNT(*) FROM capture_items WHERE syncStatus IN ('PENDING', 'FAILED')")
    fun observePendingCount(): Flow<Int>

    @Query("SELECT * FROM capture_items WHERE syncStatus IN ('PENDING', 'FAILED') ORDER BY createdAt ASC")
    suspend fun getPendingItems(): List<CaptureItemEntity>

    @Query("SELECT * FROM capture_items WHERE localId = :localId LIMIT 1")
    suspend fun getByLocalId(localId: String): CaptureItemEntity?

    @Query("SELECT * FROM capture_items WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getByRemoteId(remoteId: String): CaptureItemEntity?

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

    @Query(
        """
        UPDATE capture_items
        SET remoteImageUrl = :remoteImageUrl,
            storagePath = :storagePath,
            updatedAt = :updatedAt
        WHERE localId = :localId
        """
    )
    suspend fun updateUploadedMedia(
        localId: String,
        remoteImageUrl: String,
        storagePath: String,
        updatedAt: Long = System.currentTimeMillis()
    )

    @Query(
        """
        UPDATE capture_items
        SET remoteId = :remoteId,
            remoteImageUrl = :remoteImageUrl,
            storagePath = :storagePath,
            syncStatus = 'SYNCED',
            lastError = NULL,
            updatedAt = :updatedAt
        WHERE localId = :localId
        """
    )
    suspend fun markSynced(
        localId: String,
        remoteId: String?,
        remoteImageUrl: String?,
        storagePath: String?,
        updatedAt: Long = System.currentTimeMillis()
    )

    @Query("DELETE FROM capture_items WHERE localId = :localId")
    suspend fun deleteByLocalId(localId: String)

    @Query("DELETE FROM capture_items WHERE syncStatus = 'SYNCED'")
    suspend fun clearSyncedItems()

    @Query("UPDATE capture_items SET syncStatus = 'PENDING', lastError = NULL WHERE syncStatus = 'FAILED'")
    suspend fun resetFailedToPending()
}
