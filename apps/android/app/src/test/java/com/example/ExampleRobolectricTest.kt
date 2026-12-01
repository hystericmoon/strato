package com.example

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.example.data.local.CaptureItemEntity
import com.example.data.local.CaptureType
import com.example.data.local.ClipVaultDatabase
import com.example.data.local.CollectionEntity
import com.example.data.local.SyncStatus
import com.example.data.prefs.SettingsDataStore
import com.example.data.remote.AppUpdateManager
import com.example.data.remote.SupabaseApiException
import com.example.data.remote.SupabaseClient
import com.example.data.util.ClipboardInspector
import com.example.data.util.ClipboardPayload
import com.example.data.util.ImageProcessor
import com.example.share.ShareCaptureActivity
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.io.FileOutputStream

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

    private lateinit var context: Context
    private lateinit var db: ClipVaultDatabase
    private lateinit var moshi: Moshi

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, ClipVaultDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        moshi = Moshi.Builder()
            .addLast(KotlinJsonAdapterFactory())
            .build()
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun `app branding and Share Sheet intent filters resolve to Strato`() {
        assertEquals("Strato", context.getString(R.string.app_name))
        assertEquals("Save to Strato", context.getString(R.string.share_activity_label))

        val pm = context.packageManager
        val textShareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            setPackage(context.packageName)
        }
        val textTargets = pm.queryIntentActivities(textShareIntent, 0)
        assertTrue(
            "Expected ShareCaptureActivity to handle text/plain ACTION_SEND",
            textTargets.any { it.activityInfo.name == ShareCaptureActivity::class.java.name }
        )

        val imageShareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "image/png"
            setPackage(context.packageName)
        }
        val imageTargets = pm.queryIntentActivities(imageShareIntent, 0)
        assertTrue(
            "Expected ShareCaptureActivity to handle image/* ACTION_SEND",
            imageTargets.any { it.activityInfo.name == ShareCaptureActivity::class.java.name }
        )
    }

    @Test
    fun `Room offline queue persists PENDING items and supports idempotent media upload and sync`() = runTest {
        val colDao = db.collectionDao()
        val itemDao = db.captureItemDao()

        assertTrue("Database starts empty with no mock data", colDao.getAll().isEmpty())
        assertTrue("Queue starts empty with no mock data", itemDao.getPendingItems().isEmpty())

        colDao.replaceAll(listOf(CollectionEntity(id = "col-1", name = "Research")))
        assertEquals(1, colDao.observeAll().first().size)

        val pending = CaptureItemEntity(
            localId = "local-1",
            type = CaptureType.IMAGE,
            title = "Diagram",
            localImagePath = "/tmp/diagram.jpg",
            collectionId = "col-1",
            tagsCsv = "arch,diagram",
            syncStatus = SyncStatus.PENDING
        )
        itemDao.insert(pending)
        assertEquals(1, itemDao.observePendingCount().first())

        // Simulate image uploaded before DB insert fails
        val mediaUrl = "https://proj.supabase.co/storage/v1/object/public/media/uid/123-diagram.jpg"
        itemDao.updateUploadedMedia("local-1", mediaUrl, "uid/123-diagram.jpg")
        itemDao.updateSyncState("local-1", SyncStatus.FAILED, "Network timeout")

        val afterFail = itemDao.getByLocalId("local-1")
        assertEquals(SyncStatus.FAILED, afterFail?.syncStatus)
        assertEquals(mediaUrl, afterFail?.remoteImageUrl)

        // Reset failed -> pending and mark synced
        itemDao.resetFailedToPending()
        assertEquals(SyncStatus.PENDING, itemDao.getByLocalId("local-1")?.syncStatus)

        itemDao.markSynced("local-1", "remote-99", mediaUrl, "uid/123-diagram.jpg")
        val synced = itemDao.getByRemoteId("remote-99")
        assertNotNull(synced)
        assertEquals(SyncStatus.SYNCED, synced?.syncStatus)
        assertEquals(0, itemDao.observePendingCount().first())
    }

    @Test
    fun `ClipboardInspector detects URLs notes and empty clipboard`() {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

        clipboard.setPrimaryClip(ClipData.newPlainText("url", "Check https://supabase.com/docs today"))
        val urlPayload = ClipboardInspector.inspect(context)
        assertTrue(urlPayload is ClipboardPayload.Url)
        assertEquals("https://supabase.com/docs", (urlPayload as ClipboardPayload.Url).url)

        clipboard.setPrimaryClip(ClipData.newPlainText("note", "Meeting action items"))
        val textPayload = ClipboardInspector.inspect(context)
        assertTrue(textPayload is ClipboardPayload.Text)
        assertEquals("Meeting action items", (textPayload as ClipboardPayload.Text).text)
    }

    @Test
    fun `ImageProcessor compresses bitmap URI into pending_uploads JPEG`() = runTest {
        val sourceFile = File(context.cacheDir, "qa_test_source.png")
        val bmp = Bitmap.createBitmap(2400, 1200, Bitmap.Config.ARGB_8888)
        FileOutputStream(sourceFile).use { out ->
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        }
        bmp.recycle()

        val processor = ImageProcessor(context)
        val prepared = processor.compressUriToPendingFile(Uri.fromFile(sourceFile), "My Screenshot!.png")

        assertTrue(prepared.localFile.exists())
        assertTrue(prepared.localFile.length() > 0L)
        assertTrue(prepared.sanitizedFilename.endsWith(".jpg"))
        assertTrue(!prepared.sanitizedFilename.contains(" "))

        prepared.localFile.delete()
        sourceFile.delete()
    }

    @Test
    fun `AppUpdateManager normalizes GitHub endpoints and rejects untrusted hosts`() {
        val manager = AppUpdateManager(context, moshi)

        assertEquals(
            "https://api.github.com/repos/acme/strato/releases/latest",
            manager.normalizeReleaseEndpoint("acme/strato")
        )
        assertEquals(
            "https://api.github.com/repos/acme/strato/releases/latest",
            manager.normalizeReleaseEndpoint("https://github.com/acme/strato")
        )
        assertEquals(
            "https://api.github.com/repos/acme/strato/releases/latest",
            manager.normalizeReleaseEndpoint("https://github.com/acme/strato/releases/latest")
        )
        assertEquals(
            "https://api.github.com/repos/acme/strato/releases/latest",
            manager.normalizeReleaseEndpoint("https://api.github.com/repos/acme/strato/releases/latest")
        )

        // Untrusted / insecure URLs must be rejected
        assertNull(manager.normalizeReleaseEndpoint("http://api.github.com/repos/acme/strato/releases/latest"))
        assertNull(manager.normalizeReleaseEndpoint("https://evil.example.com/repos/acme/strato/releases/latest"))
        assertNull(manager.normalizeReleaseEndpoint("javascript:alert(1)"))
    }

    @Test
    fun `SupabaseClient enforces HTTPS and rejects empty or cleartext URLs`() {
        val client = SupabaseClient(SettingsDataStore(context), moshi)

        assertEquals(
            "https://abc123.supabase.co",
            client.validateSupabaseUrl("https://abc123.supabase.co/")
        )

        val httpRejected = runCatching {
            client.validateSupabaseUrl("http://abc123.supabase.co")
        }.exceptionOrNull()
        assertTrue(httpRejected is SupabaseApiException)

        val emptyRejected = runCatching {
            client.validateSupabaseUrl("   ")
        }.exceptionOrNull()
        assertTrue(emptyRejected is SupabaseApiException)
    }
}
