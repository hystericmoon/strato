package app.strato.data.remote

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

@JsonClass(generateAdapter = true)
data class PasswordSignInRequest(
    val email: String,
    val password: String
)

@JsonClass(generateAdapter = true)
data class RefreshTokenRequest(
    @Json(name = "refresh_token") val refreshToken: String
)

@JsonClass(generateAdapter = true)
data class SupabaseUserDto(
    val id: String,
    val email: String? = null
)

@JsonClass(generateAdapter = true)
data class SupabaseAuthResponse(
    @Json(name = "access_token") val accessToken: String,
    @Json(name = "token_type") val tokenType: String? = null,
    @Json(name = "expires_in") val expiresIn: Long? = null,
    @Json(name = "expires_at") val expiresAt: Long? = null,
    @Json(name = "refresh_token") val refreshToken: String,
    val user: SupabaseUserDto
)

@JsonClass(generateAdapter = true)
data class SupabaseErrorDto(
    val error: String? = null,
    @Json(name = "error_code") val errorCode: String? = null,
    @Json(name = "error_description") val errorDescription: String? = null,
    val message: String? = null,
    val msg: String? = null,
    val details: String? = null
) {
    fun readableMessage(): String =
        errorDescription ?: message ?: msg ?: details ?: error ?: "Unknown Supabase error"
}

/** Row of public.collections. A non-null [deletedAt] is a tombstone. */
@JsonClass(generateAdapter = true)
data class SupabaseCollectionDto(
    val id: String,
    @Json(name = "user_id") val userId: String? = null,
    @Json(name = "parent_id") val parentId: String? = null,
    val name: String = "",
    val icon: String? = null,
    val color: String? = null,
    @Json(name = "created_at") val createdAt: String? = null,
    @Json(name = "updated_at") val updatedAt: String? = null,
    @Json(name = "deleted_at") val deletedAt: String? = null,
    val rev: Long = 0L
)

@JsonClass(generateAdapter = true)
data class CreateCollectionRequest(
    @Json(name = "user_id") val userId: String,
    val name: String,
    val color: String? = null
)

/** Row of public.items. A non-null [deletedAt] is a tombstone. */
@JsonClass(generateAdapter = true)
data class SupabaseItemDto(
    val id: String,
    @Json(name = "user_id") val userId: String? = null,
    @Json(name = "collection_id") val collectionId: String? = null,
    val type: String? = null,
    val url: String? = null,
    val title: String? = null,
    val description: String? = null,
    val note: String? = null,
    @Json(name = "image_url") val imageUrl: String? = null,
    @Json(name = "media_path") val mediaPath: String? = null,
    val tags: List<String>? = null,
    @Json(name = "is_favorite") val isFavorite: Boolean = false,
    val source: String? = null,
    @Json(name = "created_at") val createdAt: String? = null,
    @Json(name = "updated_at") val updatedAt: String? = null,
    @Json(name = "deleted_at") val deletedAt: String? = null,
    val rev: Long = 0L,
    val patterns: List<String>? = null,
    val platform: String? = null,
    val colors: List<String>? = null
)

/**
 * Insert/upsert body for public.items. [id] is client-generated so retries are idempotent.
 * patterns, platform and colors are deliberately absent: an upsert only touches the columns it
 * names, so what was set elsewhere survives.
 */
@JsonClass(generateAdapter = true)
data class CreateItemRequest(
    val id: String,
    @Json(name = "user_id") val userId: String,
    @Json(name = "collection_id") val collectionId: String? = null,
    val type: String,
    val url: String? = null,
    val title: String = "",
    val description: String? = null,
    val note: String? = null,
    @Json(name = "image_url") val imageUrl: String? = null,
    @Json(name = "media_path") val mediaPath: String? = null,
    val tags: List<String> = emptyList(),
    @Json(name = "is_favorite") val isFavorite: Boolean = false,
    val source: String = "android",
    @Json(name = "created_at") val createdAt: String? = null
)

@JsonClass(generateAdapter = true)
data class SoftDeleteRequest(
    @Json(name = "deleted_at") val deletedAt: String
)

@JsonClass(generateAdapter = true)
data class SignedUrlRequest(val expiresIn: Int)

@JsonClass(generateAdapter = true)
data class SignedUrlResponse(
    @Json(name = "signedURL") val signedUrl: String? = null
)

/** Body of the `scrape` edge function request. */
@JsonClass(generateAdapter = true)
data class ScrapeRequest(val url: String)

/** Response of the `scrape` edge function (packages/shared ScrapeResult). */
@JsonClass(generateAdapter = true)
data class ScrapeResult(
    val url: String? = null,
    val title: String? = null,
    val description: String? = null,
    @Json(name = "image_url") val imageUrl: String? = null
)

/** Result of a successful upload to the private `media` bucket. */
data class UploadedMedia(val mediaPath: String)

@JsonClass(generateAdapter = true)
data class GitHubReleaseAssetDto(
    val name: String,
    @Json(name = "browser_download_url") val browserDownloadUrl: String,
    val size: Long = 0L,
    @Json(name = "content_type") val contentType: String? = null
)

@JsonClass(generateAdapter = true)
data class GitHubReleaseDto(
    @Json(name = "tag_name") val tagName: String,
    val name: String? = null,
    val body: String? = null,
    @Json(name = "html_url") val htmlUrl: String,
    val prerelease: Boolean = false,
    val draft: Boolean = false,
    val assets: List<GitHubReleaseAssetDto> = emptyList()
)
