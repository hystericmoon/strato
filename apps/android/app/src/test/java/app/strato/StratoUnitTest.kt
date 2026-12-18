package app.strato

import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.CaptureType
import app.strato.data.local.parseTags
import app.strato.data.media.SignedUrlCache
import app.strato.data.remote.AppUpdateManager
import app.strato.data.remote.CreateItemRequest
import app.strato.data.remote.GitHubReleaseDto
import app.strato.data.remote.ScrapeResult
import app.strato.data.remote.SignedUrlResponse
import app.strato.data.remote.SupabaseApiException
import app.strato.data.remote.SupabaseAuthResponse
import app.strato.data.remote.SupabaseClient
import app.strato.data.remote.SupabaseCollectionDto
import app.strato.data.remote.SupabaseItemDto
import app.strato.data.util.IsoTime
import com.squareup.moshi.Moshi
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StratoUnitTest {

    private val moshi: Moshi = Moshi.Builder().build()

    @Test
    fun `tags split on commas only keep inner spaces trim dedupe and cap at 50`() {
        assertEquals(
            listOf("Design", "inspiration", "read later", "design"),
            parseTags("#Design,  inspiration, read later,, design , Design")
        )
        assertEquals(emptyList<String>(), parseTags(" , ,"))
        assertEquals(50, parseTags((1..80).joinToString(",") { "t$it" }).size)
        assertEquals(
            listOf("a b", "c"),
            CaptureItemEntity(type = CaptureType.LINK, tagsCsv = "a b,c").tagList()
        )
    }

    @Test
    fun `moshi parses SupabaseAuthResponse and user_id`() {
        val json = """
            {"access_token":"jwt.access.token","token_type":"bearer","expires_in":3600,
             "expires_at":1796100000,"refresh_token":"refresh_tok_123",
             "user":{"id":"550e8400-e29b-41d4-a716-446655440000","email":"user@strato.app"}}
        """.trimIndent()
        val parsed = moshi.adapter(SupabaseAuthResponse::class.java).fromJson(json)
        assertNotNull(parsed)
        assertEquals("jwt.access.token", parsed?.accessToken)
        assertEquals("refresh_tok_123", parsed?.refreshToken)
        assertEquals("550e8400-e29b-41d4-a716-446655440000", parsed?.user?.id)
    }

    @Test
    fun `CreateItemRequest uses the items table column names`() {
        val req = CreateItemRequest(
            id = "i1",
            userId = "user-123",
            type = CaptureType.IMAGE,
            title = "UI Sketch",
            mediaPath = "user-123/1700000-sketch.jpg",
            collectionId = "col-99",
            description = "d",
            tags = listOf("ui", "mobile")
        )
        val json = moshi.adapter(CreateItemRequest::class.java).toJson(req)
        assertTrue(json, json.contains("\"user_id\":\"user-123\""))
        assertTrue(json, json.contains("\"media_path\":\"user-123/1700000-sketch.jpg\""))
        assertTrue(json, json.contains("\"collection_id\":\"col-99\""))
        assertTrue(json, json.contains("\"description\":\"d\""))
        assertTrue(json, json.contains("\"is_favorite\":false"))
        assertTrue(json, json.contains("\"source\":\"android\""))
        assertFalse(json, json.contains("\"content\""))
        assertFalse("null fields must be omitted", json.contains("image_url"))
    }

    @Test
    fun `moshi parses rows with rev and tombstones plus scrape and signed url payloads`() {
        val col = moshi.adapter(SupabaseCollectionDto::class.java).fromJson(
            """{"id":"c1","user_id":"u","parent_id":"p","name":"Arch","color":"#0E5E63","rev":42,"deleted_at":"2026-12-18T10:00:00+00:00"}"""
        )
        assertEquals("p", col?.parentId)
        assertEquals(42L, col?.rev)
        assertNotNull(col?.deletedAt)

        val item = moshi.adapter(SupabaseItemDto::class.java).fromJson(
            """{"id":"i1","user_id":"u1","type":"link","url":"https://kotlinlang.org","tags":["kotlin"],
               "description":"d","media_path":"u1/1-a.jpg","is_favorite":true,"rev":9007199254740991}"""
        )
        assertEquals("d", item?.description)
        assertEquals("u1/1-a.jpg", item?.mediaPath)
        assertEquals(true, item?.isFavorite)
        assertEquals(9007199254740991L, item?.rev)
        assertNull(item?.deletedAt)

        val scrape = moshi.adapter(ScrapeResult::class.java)
            .fromJson("""{"url":"https://x.com/","title":"T","description":"D","image_url":null}""")
        assertEquals("T", scrape?.title)
        assertNull(scrape?.imageUrl)

        val signed = moshi.adapter(SignedUrlResponse::class.java)
            .fromJson("""{"signedURL":"/object/sign/media/u/f.jpg?token=abc"}""")
        assertEquals("/object/sign/media/u/f.jpg?token=abc", signed?.signedUrl)
    }

    @Test
    fun `GitHub release payload parses`() {
        val release = moshi.adapter(GitHubReleaseDto::class.java).fromJson(
            """{"tag_name":"v1.2.0","name":"Strato 1.2.0","body":"versionCode: 4",
               "html_url":"https://github.com/acme/strato/releases/tag/v1.2.0",
               "assets":[{"name":"strato-vc4.apk","browser_download_url":"https://github.com/a/b/strato-vc4.apk","size":1}]}"""
        )
        assertEquals("v1.2.0", release?.tagName)
        assertEquals("strato-vc4.apk", release?.assets?.first()?.name)
    }

    @Test
    fun `media path follows the shared buildMediaPath rule`() {
        assertEquals("u1/1700-my-shot.jpg", SupabaseClient.buildMediaPath("u1", "My Shot!!.JPG".replace("!!", ""), 1700))
        assertEquals("u1/5-a-b.jpg", SupabaseClient.buildMediaPath("u1", "  A  B.jpg", 5))
        assertEquals("u1/5-file", SupabaseClient.buildMediaPath("u1", "***", 5))
    }

    @Test
    fun `sync url and signed url resolution`() {
        val url = SupabaseClient.restUrl("https://p.supabase.co", "items", 120, 500, "uid-1").toString()
        assertTrue(url, url.startsWith("https://p.supabase.co/rest/v1/items?"))
        assertTrue(url, url.contains("user_id=eq.uid-1"))
        assertTrue(url, url.contains("rev=gt.120"))
        assertTrue(url, url.contains("order=rev.asc"))
        assertTrue(url, url.contains("limit=500"))

        assertEquals(
            "https://p.supabase.co/storage/v1/object/sign/media/u/f.jpg?token=t",
            SupabaseClient.resolveSignedUrl("https://p.supabase.co", "/object/sign/media/u/f.jpg?token=t")
        )
        assertEquals(
            "https://p.supabase.co/storage/v1/object/sign/media/u/f.jpg?token=t",
            SupabaseClient.resolveSignedUrl("https://p.supabase.co", "/storage/v1/object/sign/media/u/f.jpg?token=t")
        )
    }

    @Test
    fun `retry classification`() {
        assertFalse(SupabaseApiException("bad", 400).isRetryable)
        assertFalse(SupabaseApiException("rls", 403).isRetryable)
        assertFalse(SupabaseApiException("conflict", 409).isRetryable)
        assertTrue(SupabaseApiException("timeout", 408).isRetryable)
        assertTrue(SupabaseApiException("slow down", 429).isRetryable)
        assertTrue(SupabaseApiException("boom", 503).isRetryable)
        assertTrue(SupabaseApiException("offline", -1).isRetryable)
    }

    @Test
    fun `iso timestamps from postgres parse with microseconds and offsets`() {
        assertEquals(1_700_000_000_123L, IsoTime.parse("2023-11-14T22:13:20.123456+00:00"))
        assertEquals(1_700_000_000_000L, IsoTime.parse("2023-11-14T22:13:20Z"))
        assertEquals(1_700_000_000_000L, IsoTime.parse("2023-11-15T00:13:20+02:00"))
        assertNull(IsoTime.parse("garbage"))
        assertEquals("2023-11-14T22:13:20.123Z", IsoTime.format(1_700_000_000_123L))
    }

    @Test
    fun `update checksum and signer helpers`() {
        val hex = "a".repeat(64)
        assertEquals(hex, AppUpdateManager.parseSha256Token("${hex.uppercase()}  strato.apk\n"))
        assertNull(AppUpdateManager.parseSha256Token("not a hash"))
        assertEquals(hex, AppUpdateManager.parseSha256FromNotes("Notes\nsha256: $hex\nmore"))
        assertNull(AppUpdateManager.parseSha256FromNotes("sha256: deadbeef"))
        assertNull(AppUpdateManager.parseSha256FromNotes(null))

        assertTrue(AppUpdateManager.signersMatch(setOf("x"), setOf("x")))
        assertFalse(AppUpdateManager.signersMatch(setOf("x"), setOf("y")))
        assertFalse(AppUpdateManager.signersMatch(setOf("x"), setOf("x", "y")))
        assertFalse(AppUpdateManager.signersMatch(emptySet(), emptySet()))
    }

    @Test
    fun `signed url cache reuses until near expiry then refreshes`() = runTest {
        var now = 0L
        var calls = 0
        val cache = SignedUrlCache(ttlSeconds = 3600, clock = { now }) { path, _ ->
            calls++
            "https://signed/$path?n=$calls"
        }
        assertEquals("https://signed/a?n=1", cache.get("a"))
        now = 10 * 60_000L
        assertEquals("https://signed/a?n=1", cache.get("a"))
        assertEquals(1, calls)
        now = 56 * 60_000L // inside the 5 minute refresh skew
        assertEquals("https://signed/a?n=2", cache.get("a"))
        assertEquals("https://signed/b?n=3", cache.get("b"))
    }
}
