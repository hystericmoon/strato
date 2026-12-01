package com.example

import com.example.data.local.CaptureItemEntity
import com.example.data.local.CaptureType
import com.example.data.remote.CreateItemRequest
import com.example.data.remote.GitHubReleaseDto
import com.example.data.remote.SupabaseAuthResponse
import com.example.data.remote.SupabaseCollectionDto
import com.example.data.remote.SupabaseItemDto
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ExampleUnitTest {

    private val moshi: Moshi = Moshi.Builder()
        .addLast(KotlinJsonAdapterFactory())
        .build()

    @Test
    fun `tagList normalizes hashes commas spaces and duplicates`() {
        val item = CaptureItemEntity(
            type = CaptureType.LINK,
            tagsCsv = "#Design,  inspiration, design #M3  read-later, "
        )
        assertEquals(listOf("Design", "inspiration", "design", "M3", "read-later"), item.tagList())
    }

    @Test
    fun `moshi parses SupabaseAuthResponse and user_id`() {
        val json = """
            {
              "access_token": "jwt.access.token",
              "token_type": "bearer",
              "expires_in": 3600,
              "expires_at": 1796100000,
              "refresh_token": "refresh_tok_123",
              "user": {
                "id": "550e8400-e29b-41d4-a716-446655440000",
                "email": "user@strato.app"
              }
            }
        """.trimIndent()

        val parsed = moshi.adapter(SupabaseAuthResponse::class.java).fromJson(json)
        assertNotNull(parsed)
        assertEquals("jwt.access.token", parsed?.accessToken)
        assertEquals("refresh_tok_123", parsed?.refreshToken)
        assertEquals("550e8400-e29b-41d4-a716-446655440000", parsed?.user?.id)
        assertEquals("user@strato.app", parsed?.user?.email)
    }

    @Test
    fun `moshi serializes CreateItemRequest with expected Supabase column names`() {
        val req = CreateItemRequest(
            userId = "user-123",
            type = CaptureType.IMAGE,
            title = "UI Sketch",
            imageUrl = "https://proj.supabase.co/storage/v1/object/public/media/user-123/1700000-sketch.jpg",
            collectionId = "col-99",
            tags = listOf("ui", "mobile")
        )
        val json = moshi.adapter(CreateItemRequest::class.java).toJson(req)
        assertTrue(json.contains("\"user_id\":\"user-123\""))
        assertTrue(json.contains("\"type\":\"image\""))
        assertTrue(json.contains("\"image_url\":"))
        assertTrue(json.contains("\"collection_id\":\"col-99\""))
    }

    @Test
    fun `moshi parses collections items and GitHub latest release payloads`() {
        val colJson = """{"id":"c1","name":"Architecture","color":"#0E5E63"}"""
        val col = moshi.adapter(SupabaseCollectionDto::class.java).fromJson(colJson)
        assertEquals("Architecture", col?.name)

        val itemJson = """{"id":"i1","user_id":"u1","type":"link","url":"https://kotlinlang.org","tags":["kotlin"]}"""
        val item = moshi.adapter(SupabaseItemDto::class.java).fromJson(itemJson)
        assertEquals("https://kotlinlang.org", item?.url)
        assertEquals(listOf("kotlin"), item?.tags)

        val releaseJson = """
            {
              "tag_name": "v1.2.0",
              "name": "Strato 1.2.0",
              "body": "versionCode: 4\nBug fixes",
              "html_url": "https://github.com/acme/strato/releases/tag/v1.2.0",
              "assets": [
                {
                  "name": "strato-release-vc4.apk",
                  "browser_download_url": "https://github.com/acme/strato/releases/download/v1.2.0/strato-release-vc4.apk",
                  "size": 1234567
                }
              ]
            }
        """.trimIndent()
        val release = moshi.adapter(GitHubReleaseDto::class.java).fromJson(releaseJson)
        assertEquals("v1.2.0", release?.tagName)
        assertEquals(1, release?.assets?.size)
        assertEquals("strato-release-vc4.apk", release?.assets?.first()?.name)
    }
}
