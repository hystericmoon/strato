package app.strato.data.local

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

/** Value written to `items.source` for everything captured on this device. */
const val SOURCE_ANDROID = "android"

const val MAX_TAGS = 50

const val MAX_NOTE_LENGTH = 2000

const val MAX_TITLE_LENGTH = 500

/** At most [max] chars without splitting a surrogate pair. */
fun String.capped(max: Int): String {
    val head = take(max)
    return if (head.length < length && head.lastOrNull()?.isHighSurrogate() == true) head.dropLast(1) else head
}

/** items.note: trimmed, blank is null, at most [MAX_NOTE_LENGTH]. */
fun normalizeNote(input: String?): String? =
    input?.trim().orEmpty().capped(MAX_NOTE_LENGTH).ifEmpty { null }

/**
 * Normalizes user tag input: split on commas only (spaces are allowed inside a tag), trim,
 * drop a leading '#', drop empties, de-duplicate (case-sensitive, first wins), cap at [MAX_TAGS].
 */
fun parseTags(input: String): List<String> = input
    .split(",")
    .map { it.trim().removePrefix("#").trim() }
    .filter { it.isNotEmpty() }
    .distinct()
    .take(MAX_TAGS)

/** Mirrors public.collections. Tombstones are never stored locally: they delete the row. */
@Entity(tableName = "collections")
data class CollectionEntity(
    @PrimaryKey val id: String,
    val parentId: String? = null,
    val name: String,
    val color: String? = null,
    val icon: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val rev: Long = 0L
)

/**
 * Local copy of public.items plus offline-queue bookkeeping.
 *
 * Column mapping to the server: description <- items.description, imageUrl <- items.image_url
 * (external og:image only), mediaPath <- items.media_path (private bucket object path).
 */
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
    /** True when [title] was derived locally (not typed by the user) so the scraper may replace it. */
    val titleIsAuto: Boolean = false,
    val url: String? = null,
    val description: String? = null,
    /** items.note: why the user saved this, in their own words. */
    val note: String? = null,
    val localImagePath: String? = null,
    val imageUrl: String? = null,
    val mediaPath: String? = null,
    val collectionId: String? = null,
    val tagsCsv: String = "",
    val isFavorite: Boolean = false,
    val source: String? = null,
    val syncStatus: String = SyncStatus.PENDING,
    val lastError: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val rev: Long = 0L
) {
    /** Tags never contain commas, so the CSV round-trips exactly. */
    fun tagList(): List<String> = parseTags(tagsCsv)

    /** Vault search. [query] must already be trimmed and lowercase. */
    fun matchesQuery(query: String): Boolean =
        query.isEmpty() ||
            listOf(title, url, description, note, tagsCsv).any { it.orEmpty().lowercase().contains(query) }
}
