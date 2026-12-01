package com.example.data.local

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.util.UUID

object SyncStatus {
    const val PENDING = "PENDING"
    const val SYNCING = "SYNCING"
    const val SYNCED = "SYNCED"
    const val FAILED = "FAILED"
}

object CaptureType {
    const val LINK = "link"
    const val NOTE = "note"
    const val IMAGE = "image"
}

@Entity(tableName = "collections")
data class CollectionEntity(
    @PrimaryKey val id: String,
    val name: String,
    val color: String? = null,
    val icon: String? = null,
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "capture_items",
    indices = [
        Index(value = ["remoteId"], unique = true),
        Index(value = ["syncStatus"]),
        Index(value = ["collectionId"]),
        Index(value = ["createdAt"])
    ]
)
data class CaptureItemEntity(
    @PrimaryKey val localId: String = UUID.randomUUID().toString(),
    val remoteId: String? = null,
    val userId: String? = null,
    val type: String = CaptureType.NOTE,
    val title: String? = null,
    val url: String? = null,
    val content: String? = null,
    val localImagePath: String? = null,
    val remoteImageUrl: String? = null,
    val storagePath: String? = null,
    val collectionId: String? = null,
    val tagsCsv: String = "",
    val syncStatus: String = SyncStatus.PENDING,
    val lastError: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
) {
    fun tagList(): List<String> = tagsCsv
        .split(",", " ")
        .map { it.trim().removePrefix("#") }
        .filter { it.isNotEmpty() }
        .distinct()
}
