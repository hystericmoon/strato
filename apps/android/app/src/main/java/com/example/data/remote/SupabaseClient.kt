package com.example.data.remote

import com.example.data.prefs.AppSettings
import com.example.data.prefs.SettingsDataStore
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class SupabaseApiException(
    message: String,
    val statusCode: Int = -1
) : IOException(message)

class SupabaseClient(
    private val settingsDataStore: SettingsDataStore,
    private val moshi: Moshi,
    baseClient: OkHttpClient? = null
) {
    private val refreshMutex = Mutex()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val jpegMediaType = "image/jpeg".toMediaType()

    val okHttpClient: OkHttpClient = (baseClient?.newBuilder() ?: OkHttpClient.Builder())
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .build()

    private val authResponseAdapter = moshi.adapter(SupabaseAuthResponse::class.java)
    private val signInRequestAdapter = moshi.adapter(PasswordSignInRequest::class.java)
    private val refreshRequestAdapter = moshi.adapter(RefreshTokenRequest::class.java)
    private val errorAdapter = moshi.adapter(SupabaseErrorDto::class.java)
    private val collectionListAdapter = moshi.adapter<List<SupabaseCollectionDto>>(
        Types.newParameterizedType(List::class.java, SupabaseCollectionDto::class.java)
    )
    private val createCollectionAdapter = moshi.adapter(CreateCollectionRequest::class.java)
    private val itemListAdapter = moshi.adapter<List<SupabaseItemDto>>(
        Types.newParameterizedType(List::class.java, SupabaseItemDto::class.java)
    )
    private val createItemAdapter = moshi.adapter(CreateItemRequest::class.java)

    fun validateSupabaseUrl(rawUrl: String): String {
        val cleaned = rawUrl.trim().trimEnd('/')
        if (cleaned.isBlank()) {
            throw SupabaseApiException(
                "SUPABASE_URL is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in the AI Studio Secrets panel."
            )
        }
        val parsed = cleaned.toHttpUrlOrNull()
            ?: throw SupabaseApiException("Invalid SUPABASE_URL format.")
        if (parsed.scheme != "https") {
            throw SupabaseApiException("SUPABASE_URL must use HTTPS.")
        }
        return cleaned
    }

    suspend fun signInWithPassword(email: String, password: String): SupabaseAuthResponse =
        withContext(Dispatchers.IO) {
            val settings = settingsDataStore.currentSettings()
            val baseUrl = validateSupabaseUrl(settings.supabaseUrl)
            if (settings.supabaseAnonKey.isBlank()) {
                throw SupabaseApiException(
                    "SUPABASE_ANON_KEY is missing. Set it in the AI Studio Secrets panel and rebuild."
                )
            }

            val payload = signInRequestAdapter.toJson(
                PasswordSignInRequest(email = email.trim(), password = password)
            )
            val request = Request.Builder()
                .url("$baseUrl/auth/v1/token?grant_type=password")
                .addHeader("apikey", settings.supabaseAnonKey)
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMediaType))
                .build()

            okHttpClient.newCall(request).execute().use { response ->
                val bodyStr = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw SupabaseApiException(
                        parseError(bodyStr, "Sign-in failed (${response.code})"),
                        response.code
                    )
                }
                val parsed = authResponseAdapter.fromJson(bodyStr)
                    ?: throw SupabaseApiException("Empty auth response from Supabase.")
                persistSession(parsed)
                parsed
            }
        }

    suspend fun refreshSession(): SupabaseAuthResponse = refreshMutex.withLock {
        withContext(Dispatchers.IO) {
            val settings = settingsDataStore.currentSettings()
            val baseUrl = validateSupabaseUrl(settings.supabaseUrl)
            if (settings.refreshToken.isBlank()) {
                throw SupabaseApiException("Session expired. Please sign in again.", 401)
            }

            val payload = refreshRequestAdapter.toJson(
                RefreshTokenRequest(refreshToken = settings.refreshToken)
            )
            val request = Request.Builder()
                .url("$baseUrl/auth/v1/token?grant_type=refresh_token")
                .addHeader("apikey", settings.supabaseAnonKey)
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMediaType))
                .build()

            okHttpClient.newCall(request).execute().use { response ->
                val bodyStr = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    if (response.code == 400 || response.code == 401) {
                        settingsDataStore.clearAuthSession()
                    }
                    throw SupabaseApiException(
                        parseError(bodyStr, "Token refresh failed (${response.code})"),
                        response.code
                    )
                }
                val parsed = authResponseAdapter.fromJson(bodyStr)
                    ?: throw SupabaseApiException("Invalid token refresh payload.")
                persistSession(parsed)
                parsed
            }
        }
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        val settings = settingsDataStore.currentSettings()
        if (settings.isSignedIn) {
            runCatching {
                val baseUrl = validateSupabaseUrl(settings.supabaseUrl)
                val request = Request.Builder()
                    .url("$baseUrl/auth/v1/logout")
                    .addHeader("apikey", settings.supabaseAnonKey)
                    .addHeader("Authorization", "Bearer ${settings.accessToken}")
                    .post("".toRequestBody(jsonMediaType))
                    .build()
                okHttpClient.newCall(request).execute().close()
            }
        }
        settingsDataStore.clearAuthSession()
    }

    suspend fun fetchCollections(): List<SupabaseCollectionDto> = executeAuthed { settings, baseUrl ->
        val request = Request.Builder()
            .url("$baseUrl/rest/v1/collections?select=*&order=name.asc")
            .addHeader("apikey", settings.supabaseAnonKey)
            .addHeader("Authorization", "Bearer ${settings.accessToken}")
            .addHeader("Accept", "application/json")
            .get()
            .build()

        okHttpClient.newCall(request).execute().use { response ->
            val bodyStr = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw SupabaseApiException(
                    parseError(bodyStr, "Failed to load collections (${response.code})"),
                    response.code
                )
            }
            collectionListAdapter.fromJson(bodyStr).orEmpty()
        }
    }

    suspend fun createCollection(name: String, color: String? = null): SupabaseCollectionDto =
        executeAuthed { settings, baseUrl ->
            val payload = createCollectionAdapter.toJson(
                CreateCollectionRequest(
                    name = name.trim(),
                    color = color,
                    userId = settings.userId
                )
            )
            val request = Request.Builder()
                .url("$baseUrl/rest/v1/collections")
                .addHeader("apikey", settings.supabaseAnonKey)
                .addHeader("Authorization", "Bearer ${settings.accessToken}")
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "return=representation")
                .post(payload.toRequestBody(jsonMediaType))
                .build()

            okHttpClient.newCall(request).execute().use { response ->
                val bodyStr = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw SupabaseApiException(
                        parseError(bodyStr, "Failed to create collection (${response.code})"),
                        response.code
                    )
                }
                collectionListAdapter.fromJson(bodyStr)?.firstOrNull()
                    ?: throw SupabaseApiException("Supabase did not return created collection.")
            }
        }

    suspend fun fetchRecentItems(limit: Int = 100): List<SupabaseItemDto> =
        executeAuthed { settings, baseUrl ->
            val request = Request.Builder()
                .url("$baseUrl/rest/v1/items?select=*&order=created_at.desc&limit=$limit")
                .addHeader("apikey", settings.supabaseAnonKey)
                .addHeader("Authorization", "Bearer ${settings.accessToken}")
                .addHeader("Accept", "application/json")
                .get()
                .build()

            okHttpClient.newCall(request).execute().use { response ->
                val bodyStr = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw SupabaseApiException(
                        parseError(bodyStr, "Failed to load items (${response.code})"),
                        response.code
                    )
                }
                itemListAdapter.fromJson(bodyStr).orEmpty()
            }
        }

    suspend fun uploadImageToMediaBucket(
        imageFile: File,
        sanitizedFilename: String
    ): UploadedMedia = executeAuthed { settings, baseUrl ->
        val safeName = sanitizedFilename
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .trim('_')
            .ifBlank { "capture.jpg" }
        val timestamp = System.currentTimeMillis()
        // Required Supabase media bucket path convention: {user_id}/{timestamp}-{filename}
        val storagePath = "${settings.userId}/$timestamp-$safeName"
        val uploadUrl = "$baseUrl/storage/v1/object/media/$storagePath"

        val request = Request.Builder()
            .url(uploadUrl)
            .addHeader("apikey", settings.supabaseAnonKey)
            .addHeader("Authorization", "Bearer ${settings.accessToken}")
            .addHeader("Content-Type", "image/jpeg")
            .addHeader("x-upsert", "true")
            .post(imageFile.asRequestBody(jpegMediaType))
            .build()

        okHttpClient.newCall(request).execute().use { response ->
            val bodyStr = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw SupabaseApiException(
                    parseError(bodyStr, "Media upload failed (${response.code})"),
                    response.code
                )
            }
            UploadedMedia(
                storagePath = storagePath,
                publicUrl = "$baseUrl/storage/v1/object/public/media/$storagePath"
            )
        }
    }

    suspend fun insertItem(
        type: String,
        title: String?,
        url: String?,
        content: String?,
        imageUrl: String?,
        collectionId: String?,
        tags: List<String>
    ): SupabaseItemDto = executeAuthed { settings, baseUrl ->
        val payload = createItemAdapter.toJson(
            CreateItemRequest(
                userId = settings.userId,
                type = type,
                title = title?.takeIf { it.isNotBlank() },
                url = url?.takeIf { it.isNotBlank() },
                content = content?.takeIf { it.isNotBlank() },
                imageUrl = imageUrl?.takeIf { it.isNotBlank() },
                collectionId = collectionId?.takeIf { it.isNotBlank() },
                tags = tags
            )
        )
        val request = Request.Builder()
            .url("$baseUrl/rest/v1/items")
            .addHeader("apikey", settings.supabaseAnonKey)
            .addHeader("Authorization", "Bearer ${settings.accessToken}")
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "return=representation")
            .post(payload.toRequestBody(jsonMediaType))
            .build()

        okHttpClient.newCall(request).execute().use { response ->
            val bodyStr = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw SupabaseApiException(
                    parseError(bodyStr, "Failed to save item (${response.code})"),
                    response.code
                )
            }
            itemListAdapter.fromJson(bodyStr)?.firstOrNull()
                ?: SupabaseItemDto(
                    userId = settings.userId,
                    type = type,
                    title = title,
                    url = url,
                    content = content,
                    imageUrl = imageUrl,
                    collectionId = collectionId,
                    tags = tags
                )
        }
    }

    suspend fun deleteItem(remoteId: String) = executeAuthed { settings, baseUrl ->
        val encodedId = URLEncoder.encode(remoteId, "UTF-8")
        val request = Request.Builder()
            .url("$baseUrl/rest/v1/items?id=eq.$encodedId")
            .addHeader("apikey", settings.supabaseAnonKey)
            .addHeader("Authorization", "Bearer ${settings.accessToken}")
            .delete()
            .build()

        okHttpClient.newCall(request).execute().use { response ->
            val bodyStr = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw SupabaseApiException(
                    parseError(bodyStr, "Failed to delete item (${response.code})"),
                    response.code
                )
            }
        }
    }

    private suspend fun <T> executeAuthed(
        block: suspend (settings: AppSettings, baseUrl: String) -> T
    ): T = withContext(Dispatchers.IO) {
        var settings = ensureFreshSession()
        val baseUrl = validateSupabaseUrl(settings.supabaseUrl)
        try {
            block(settings, baseUrl)
        } catch (e: SupabaseApiException) {
            if (e.statusCode == 401 && settings.refreshToken.isNotBlank()) {
                refreshSession()
                settings = settingsDataStore.currentSettings()
                block(settings, baseUrl)
            } else {
                throw e
            }
        }
    }

    private suspend fun ensureFreshSession(): AppSettings {
        val current = settingsDataStore.currentSettings()
        if (!current.isSignedIn) {
            throw SupabaseApiException("Not signed in to Supabase.", 401)
        }
        val now = System.currentTimeMillis()
        val expiresSoon = current.tokenExpiresAtMillis > 0L && now >= (current.tokenExpiresAtMillis - 60_000L)
        if (expiresSoon && current.refreshToken.isNotBlank()) {
            refreshSession()
            return settingsDataStore.currentSettings()
        }
        return current
    }

    private suspend fun persistSession(response: SupabaseAuthResponse) {
        val expiresAtMillis = when {
            response.expiresAt != null && response.expiresAt > 0L -> response.expiresAt * 1000L
            response.expiresIn != null && response.expiresIn > 0L ->
                System.currentTimeMillis() + (response.expiresIn * 1000L)
            else -> System.currentTimeMillis() + TimeUnit.HOURS.toMillis(1)
        }
        settingsDataStore.saveAuthSession(
            accessToken = response.accessToken,
            refreshToken = response.refreshToken,
            userId = response.user.id,
            email = response.user.email.orEmpty(),
            expiresAtMillis = expiresAtMillis
        )
    }

    private fun parseError(body: String, fallback: String): String {
        if (body.isBlank()) return fallback
        return runCatching { errorAdapter.fromJson(body)?.readableMessage() }.getOrNull()
            ?.takeIf { it.isNotBlank() }
            ?: fallback
    }
}
