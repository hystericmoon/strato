package com.example.data.remote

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
    @Json(name = "error_description") val errorDescription: String? = null,
    val message: String? = null,
    val msg: String? = null,
    val details: String? = null
) {
    fun readableMessage(): String =
        errorDescription ?: message ?: msg ?: details ?: error ?: "Unknown Supabase error"
}

@JsonClass(generateAdapter = true)
data class SupabaseCollectionDto(
    val id: String,
    val name: String,
    val color: String? = null,
    val icon: String? = null,
    @Json(name = "user_id") val userId: String? = null,
    @Json(name = "created_at") val createdAt: String? = null
)

@JsonClass(generateAdapter = true)
data class CreateCollectionRequest(
    val name: String,
    val color: String? = null,
    @Json(name = "user_id") val userId: String
)

@JsonClass(generateAdapter = true)
data class SupabaseItemDto(
    val id: String? = null,
    @Json(name = "user_id") val userId: String? = null,
    val type: String? = null,
    val title: String? = null,
    val url: String? = null,
    val content: String? = null,
    @Json(name = "image_url") val imageUrl: String? = null,
    @Json(name = "collection_id") val collectionId: String? = null,
    val tags: List<String>? = null,
    @Json(name = "created_at") val createdAt: String? = null
)

@JsonClass(generateAdapter = true)
data class CreateItemRequest(
    @Json(name = "user_id") val userId: String,
    val type: String,
    val title: String? = null,
    val url: String? = null,
    val content: String? = null,
    @Json(name = "image_url") val imageUrl: String? = null,
    @Json(name = "collection_id") val collectionId: String? = null,
    val tags: List<String> = emptyList()
)

data class UploadedMedia(
    val storagePath: String,
    val publicUrl: String
)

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
