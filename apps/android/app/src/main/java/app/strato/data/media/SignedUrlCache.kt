package app.strato.data.media

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.ConcurrentHashMap

/**
 * In-memory cache of signed URLs for private-bucket objects.
 *
 * A URL is reused until [refreshSkewMillis] before it expires, so an image shown just before
 * expiry is never handed to Coil with a URL that dies mid-load. Nothing is persisted: signed
 * URLs are bearer credentials.
 */
class SignedUrlCache(
    private val ttlSeconds: Int = 3600,
    private val refreshSkewMillis: Long = 5 * 60_000L,
    private val clock: () -> Long = System::currentTimeMillis,
    private val sign: suspend (mediaPath: String, ttlSeconds: Int) -> String
) {
    private data class Entry(val url: String, val expiresAtMillis: Long)

    private val entries = ConcurrentHashMap<String, Entry>()
    private val mutex = Mutex()

    suspend fun get(mediaPath: String): String {
        validEntry(mediaPath)?.let { return it.url }
        return mutex.withLock {
            validEntry(mediaPath)?.let { return@withLock it.url }
            val url = sign(mediaPath, ttlSeconds)
            entries[mediaPath] = Entry(url, clock() + ttlSeconds * 1000L)
            url
        }
    }

    fun clear() = entries.clear()

    private fun validEntry(path: String): Entry? =
        entries[path]?.takeIf { it.expiresAtMillis - refreshSkewMillis > clock() }
}
