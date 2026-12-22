package app.strato.data.remote

import app.strato.data.prefs.AppSettings
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.prefs.StoredSession
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Authenticator
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.Route
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

open class SupabaseApiException(
    message: String,
    val statusCode: Int = -1,
    /** Supabase's `error_code`, e.g. "invalid_credentials", when the response had one. */
    val errorCode: String? = null
) : IOException(message) {
    /**
     * 4xx other than 408/429 will fail the same way every time, so retrying is pointless.
     * Network errors (statusCode -1) and 5xx are retryable.
     */
    val isRetryable: Boolean
        get() = statusCode !in 400..499 || statusCode == 408 || statusCode == 429
}

/** The build has no usable SUPABASE_URL or anon key, so no request can be made. */
class SupabaseConfigException(message: String) : SupabaseApiException(message)

class SupabaseClient(
    private val settingsDataStore: SettingsDataStore,
    private val moshi: Moshi,
    baseClient: OkHttpClient? = null
) {
    /** Guards token refresh so concurrent 401s trigger exactly one refresh. */
    private val refreshLock = Any()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val jpegMediaType = "image/jpeg".toMediaType()
    private val sessionStore get() = settingsDataStore.sessionStore

    val okHttpClient: OkHttpClient = (baseClient?.newBuilder() ?: OkHttpClient.Builder())
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .authenticator(SessionAuthenticator())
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
    private val softDeleteAdapter = moshi.adapter(SoftDeleteRequest::class.java)
    private val signedUrlRequestAdapter = moshi.adapter(SignedUrlRequest::class.java)
    private val signedUrlResponseAdapter = moshi.adapter(SignedUrlResponse::class.java)
    private val scrapeRequestAdapter = moshi.adapter(ScrapeRequest::class.java)
    private val scrapeResultAdapter = moshi.adapter(ScrapeResult::class.java)

    fun validateSupabaseUrl(rawUrl: String): String {
        val cleaned = rawUrl.trim().trimEnd('/')
        if (cleaned.isBlank()) {
            throw SupabaseConfigException(
                "SUPABASE_URL is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in apps/android/.env and rebuild."
            )
        }
        val parsed = cleaned.toHttpUrlOrNull()
            ?: throw SupabaseConfigException("Invalid SUPABASE_URL format.")
        if (parsed.scheme != "https") {
            throw SupabaseConfigException("SUPABASE_URL must use HTTPS.")
        }
        return cleaned
    }

    // ------------------------------------------------------------------ auth

    suspend fun signInWithPassword(email: String, password: String): SupabaseAuthResponse =
        withContext(Dispatchers.IO) {
            val settings = settingsDataStore.currentSettings()
            val baseUrl = validateSupabaseUrl(settings.supabaseUrl)
            if (settings.supabaseAnonKey.isBlank()) {
                throw SupabaseConfigException(
                    "SUPABASE_ANON_KEY is missing. Set it in apps/android/.env and rebuild."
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
                        response.code,
                        parseErrorCode(bodyStr)
                    )
                }
                val parsed = authResponseAdapter.fromJson(bodyStr)
                    ?: throw SupabaseApiException("Empty auth response from Supabase.")
                synchronized(refreshLock) { sessionStore.save(parsed.toStoredSession()) }
                parsed
            }
        }

    /** Forces a token refresh (used by Settings and the proactive pre-expiry refresh). */
    suspend fun refreshSession(): SupabaseAuthResponse = withContext(Dispatchers.IO) {
        synchronized(refreshLock) { refreshLocked() }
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

    /**
     * Must be called with [refreshLock] held. Blocking by design: OkHttp's Authenticator is
     * synchronous, and the encrypted session store is synchronous too, so no runBlocking.
     */
    private fun refreshLocked(): SupabaseAuthResponse {
        val settings = AppSettings(
            supabaseUrl = AppSettings.bakedSupabaseUrl(),
            supabaseAnonKey = AppSettings.bakedSupabaseAnonKey()
        )
        val baseUrl = validateSupabaseUrl(settings.supabaseUrl)
        val session = sessionStore.read()
        if (session.refreshToken.isBlank()) {
            throw SupabaseApiException("Session expired. Please sign in again.", 401)
        }
        val payload = refreshRequestAdapter.toJson(RefreshTokenRequest(session.refreshToken))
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
                    // Refresh token revoked or already rotated: only a new sign-in helps.
                    sessionStore.clear()
                }
                throw SupabaseApiException(
                    parseError(bodyStr, "Token refresh failed (${response.code})"),
                    response.code
                )
            }
            val parsed = authResponseAdapter.fromJson(bodyStr)
                ?: throw SupabaseApiException("Invalid token refresh payload.")
            sessionStore.save(parsed.toStoredSession())
            return parsed
        }
    }

    /**
     * Retries a request once with a fresh access token after a 401. Requests that carry no
     * Bearer token (sign-in, refresh) are never retried. If another thread already refreshed
     * while we waited for the lock, its token is reused instead of refreshing again.
     */
    private inner class SessionAuthenticator : Authenticator {
        override fun authenticate(route: Route?, response: Response): Request? {
            val sentHeader = response.request.header("Authorization") ?: return null
            val sentToken = sentHeader.removePrefix("Bearer ").trim()
            if (response.priorResponse != null) return null // already retried once

            val fresh = synchronized(refreshLock) {
                val current = sessionStore.read().accessToken
                if (current.isNotBlank() && current != sentToken) {
                    current
                } else {
                    runCatching { refreshLocked().accessToken }.getOrNull()
                }
            } ?: return null

            return response.request.newBuilder()
                .header("Authorization", "Bearer $fresh")
                .build()
        }
    }

    // ----------------------------------------------------------- collections

    /** One page of collections with `rev > afterRev`, ascending by rev. Includes tombstones. */
    suspend fun fetchCollectionsPage(afterRev: Long, limit: Int = SYNC_PAGE_SIZE): List<SupabaseCollectionDto> =
        executeAuthed { settings, baseUrl ->
            val url = restUrl(baseUrl, "collections", afterRev, limit, settings.userId)
            val request = authed(Request.Builder().url(url), settings)
                .addHeader("Accept", "application/json")
                .get()
                .build()
            execute(request, "Failed to load collections") { collectionListAdapter.fromJson(it).orEmpty() }
        }

    suspend fun createCollection(name: String, color: String? = null): SupabaseCollectionDto =
        executeAuthed { settings, baseUrl ->
            val payload = createCollectionAdapter.toJson(
                CreateCollectionRequest(userId = settings.userId, name = name.trim(), color = color)
            )
            val request = authed(Request.Builder().url("$baseUrl/rest/v1/collections"), settings)
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "return=representation")
                .post(payload.toRequestBody(jsonMediaType))
                .build()
            execute(request, "Failed to create collection") {
                collectionListAdapter.fromJson(it)?.firstOrNull()
                    ?: throw SupabaseApiException("Supabase did not return created collection.")
            }
        }

    // ----------------------------------------------------------------- items

    /** One page of items with `rev > afterRev`, ascending by rev. Includes tombstones. */
    suspend fun fetchItemsPage(afterRev: Long, limit: Int = SYNC_PAGE_SIZE): List<SupabaseItemDto> =
        executeAuthed { settings, baseUrl ->
            val url = restUrl(baseUrl, "items", afterRev, limit, settings.userId)
            val request = authed(Request.Builder().url(url), settings)
                .addHeader("Accept", "application/json")
                .get()
                .build()
            execute(request, "Failed to load references") { itemListAdapter.fromJson(it).orEmpty() }
        }

    /**
     * Idempotent insert: the client-generated id plus `on_conflict=id` / merge-duplicates means
     * a retry after a lost response updates the same row instead of failing or duplicating.
     */
    suspend fun upsertItem(body: CreateItemRequest): SupabaseItemDto =
        executeAuthed { settings, baseUrl ->
            val payload = createItemAdapter.toJson(body.copy(userId = settings.userId))
            val request = authed(Request.Builder().url("$baseUrl/rest/v1/items?on_conflict=id"), settings)
                .addHeader("Content-Type", "application/json")
                .addHeader("Prefer", "resolution=merge-duplicates,return=representation")
                .post(payload.toRequestBody(jsonMediaType))
                .build()
            execute(request, "Failed to save reference") {
                itemListAdapter.fromJson(it)?.firstOrNull()
                    ?: throw SupabaseApiException("Supabase did not return the saved reference.")
            }
        }

    /** Soft delete: sets deleted_at. Storage objects are intentionally left to the server. */
    suspend fun softDeleteItem(remoteId: String, deletedAtIso: String) =
        executeAuthed { settings, baseUrl ->
            val url = "$baseUrl/rest/v1/items".toHttpUrlOrNull()!!.newBuilder()
                .addQueryParameter("id", "eq.$remoteId")
                .addQueryParameter("user_id", "eq.${settings.userId}")
                .build()
            val request = authed(Request.Builder().url(url), settings)
                .addHeader("Content-Type", "application/json")
                .patch(softDeleteAdapter.toJson(SoftDeleteRequest(deletedAtIso)).toRequestBody(jsonMediaType))
                .build()
            execute(request, "Failed to delete reference") { }
        }

    // ----------------------------------------------------------------- media

    /** Uploads to the private `media` bucket at `{user_id}/{epochMillis}-{safe-name}`. */
    suspend fun uploadImageToMediaBucket(
        imageFile: File,
        fileName: String
    ): UploadedMedia = executeAuthed { settings, baseUrl ->
        val mediaPath = buildMediaPath(settings.userId, fileName)
        val url = "$baseUrl/storage/v1/object/media".toHttpUrlOrNull()!!.newBuilder()
            .apply { mediaPath.split('/').forEach { addPathSegment(it) } }
            .build()
        val request = authed(Request.Builder().url(url), settings)
            .addHeader("Content-Type", "image/jpeg")
            .post(imageFile.asRequestBody(jpegMediaType))
            .build()
        execute(request, "Media upload failed") { UploadedMedia(mediaPath) }
    }

    /** POST /storage/v1/object/sign/media/{path}; returns an absolute URL valid for [expiresInSeconds]. */
    suspend fun createSignedMediaUrl(mediaPath: String, expiresInSeconds: Int = 3600): String =
        executeAuthed { settings, baseUrl ->
            val url = "$baseUrl/storage/v1/object/sign/media".toHttpUrlOrNull()!!.newBuilder()
                .apply { mediaPath.split('/').forEach { addPathSegment(it) } }
                .build()
            val request = authed(Request.Builder().url(url), settings)
                .addHeader("Content-Type", "application/json")
                .post(signedUrlRequestAdapter.toJson(SignedUrlRequest(expiresInSeconds)).toRequestBody(jsonMediaType))
                .build()
            execute(request, "Failed to sign media URL") { body ->
                val signed = signedUrlResponseAdapter.fromJson(body)?.signedUrl
                    ?: throw SupabaseApiException("Supabase did not return a signed URL.")
                resolveSignedUrl(baseUrl, signed)
            }
        }

    // ---------------------------------------------------------------- scrape

    /** Calls the `scrape` edge function. Returns null on any failure: scraping is best-effort. */
    suspend fun scrapeLink(url: String): ScrapeResult? = runCatching {
        executeAuthed { settings, baseUrl ->
            val request = authed(Request.Builder().url("$baseUrl/functions/v1/scrape"), settings)
                .addHeader("Content-Type", "application/json")
                .post(scrapeRequestAdapter.toJson(ScrapeRequest(url)).toRequestBody(jsonMediaType))
                .build()
            execute(request, "Link preview failed") { scrapeResultAdapter.fromJson(it) }
        }
    }.getOrNull()

    // --------------------------------------------------------------- helpers

    private fun authed(builder: Request.Builder, settings: AppSettings): Request.Builder =
        builder
            .addHeader("apikey", settings.supabaseAnonKey)
            .addHeader("Authorization", "Bearer ${settings.accessToken}")

    private fun <T> execute(request: Request, failureMessage: String, parse: (String) -> T): T =
        okHttpClient.newCall(request).execute().use { response ->
            val bodyStr = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw SupabaseApiException(
                    parseError(bodyStr, "$failureMessage (${response.code})"),
                    response.code
                )
            }
            parse(bodyStr)
        }

    private suspend fun <T> executeAuthed(
        block: suspend (settings: AppSettings, baseUrl: String) -> T
    ): T = withContext(Dispatchers.IO) {
        val settings = ensureFreshSession()
        val baseUrl = validateSupabaseUrl(settings.supabaseUrl)
        // 401s are handled by SessionAuthenticator (single refresh + one retry).
        block(settings, baseUrl)
    }

    /**
     * Supabase Storage answers an expired JWT with 400 instead of 401, so the Authenticator
     * never sees it. Refresh slightly before expiry to avoid that.
     */
    private suspend fun ensureFreshSession(): AppSettings {
        val current = settingsDataStore.currentSettings()
        if (!current.isSignedIn) {
            throw SupabaseApiException("Not signed in to Supabase.", 401)
        }
        val expiresSoon = current.tokenExpiresAtMillis > 0L &&
            System.currentTimeMillis() >= current.tokenExpiresAtMillis - 60_000L
        if (expiresSoon && current.refreshToken.isNotBlank()) {
            synchronized(refreshLock) {
                // Someone else may have refreshed while we waited.
                val latest = sessionStore.read()
                if (latest.accessToken == current.accessToken) refreshLocked()
            }
            return settingsDataStore.currentSettings()
        }
        return current
    }

    private fun SupabaseAuthResponse.toStoredSession(): StoredSession {
        val expiresAtMillis = when {
            expiresAt != null && expiresAt > 0L -> expiresAt * 1000L
            expiresIn != null && expiresIn > 0L -> System.currentTimeMillis() + expiresIn * 1000L
            else -> System.currentTimeMillis() + TimeUnit.HOURS.toMillis(1)
        }
        return StoredSession(
            accessToken = accessToken,
            refreshToken = refreshToken,
            userId = user.id,
            email = user.email.orEmpty(),
            expiresAtMillis = expiresAtMillis
        )
    }

    private fun parseErrorCode(body: String): String? =
        runCatching { errorAdapter.fromJson(body)?.errorCode }.getOrNull()

    private fun parseError(body: String, fallback: String): String {
        if (body.isBlank()) return fallback
        return runCatching { errorAdapter.fromJson(body)?.readableMessage() }.getOrNull()
            ?.takeIf { it.isNotBlank() }
            ?: fallback
    }

    companion object {
        const val SYNC_PAGE_SIZE = 500
        const val MEDIA_BUCKET = "media"

        /** Same rule as `buildMediaPath` in packages/shared/src/models.ts. */
        fun buildMediaPath(userId: String, fileName: String, now: Long = System.currentTimeMillis()): String {
            val safe = fileName.lowercase()
                .replace(Regex("[^a-z0-9._-]+"), "-")
                .trim('-')
                .ifEmpty { "file" }
            return "$userId/$now-$safe"
        }

        /** `signedURL` is relative to /storage/v1 (e.g. "/object/sign/media/uid/f.jpg?token=..."). */
        fun resolveSignedUrl(baseUrl: String, signed: String): String = when {
            signed.startsWith("https://") -> signed
            signed.startsWith("/storage/v1/") -> baseUrl + signed
            signed.startsWith("/") -> "$baseUrl/storage/v1$signed"
            else -> "$baseUrl/storage/v1/$signed"
        }

        /** `rev=gt.{cursor}&order=rev.asc&limit=N&user_id=eq.{uid}` for [table]. */
        fun restUrl(baseUrl: String, table: String, afterRev: Long, limit: Int, userId: String): HttpUrl =
            "$baseUrl/rest/v1/$table".toHttpUrlOrNull()!!.newBuilder()
                .addQueryParameter("select", "*")
                .addQueryParameter("user_id", "eq.$userId")
                .addQueryParameter("rev", "gt.$afterRev")
                .addQueryParameter("order", "rev.asc")
                .addQueryParameter("limit", limit.toString())
                .build()
    }
}
