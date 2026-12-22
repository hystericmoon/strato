package app.strato

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.CaptureType
import app.strato.data.local.StratoDatabase
import app.strato.data.local.CollectionEntity
import app.strato.data.local.SyncStatus
import app.strato.data.prefs.SecureSessionStore
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.remote.AppUpdateManager
import app.strato.data.remote.SupabaseApiException
import app.strato.data.remote.SupabaseClient
import app.strato.data.util.ClipboardInspector
import app.strato.data.util.ClipboardPayload
import app.strato.data.util.ImageProcessor
import app.strato.share.ShareCaptureActivity
import com.squareup.moshi.Moshi
import androidx.datastore.preferences.core.edit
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
@Config(sdk = [36], application = TestStratoApp::class)
class StratoRobolectricTest {

    private lateinit var context: Context
    private lateinit var db: StratoDatabase
    private lateinit var moshi: Moshi

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, StratoDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        moshi = Moshi.Builder().build()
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

        colDao.upsertAll(listOf(CollectionEntity(id = "col-1", name = "Research")))
        assertEquals(1, colDao.observeAll().first().size)

        itemDao.insert(
            CaptureItemEntity(
                localId = "local-1",
                type = CaptureType.IMAGE,
                title = "Diagram",
                localImagePath = "/tmp/diagram.jpg",
                collectionId = "col-1",
                tagsCsv = "arch,diagram",
                syncStatus = SyncStatus.PENDING
            )
        )
        assertEquals(1, itemDao.observePendingCount().first())

        // Image uploaded, then the row insert failed: the media path must survive for the retry.
        itemDao.updateUploadedMedia("local-1", "uid/123-diagram.jpg")
        itemDao.updateSyncState("local-1", SyncStatus.FAILED, "Bad request")
        assertEquals("uid/123-diagram.jpg", itemDao.getByLocalId("local-1")?.mediaPath)
        assertTrue("FAILED is not retried automatically", itemDao.getPendingItems().isEmpty())

        itemDao.resetFailedToPending()
        assertEquals(1, itemDao.getPendingItems().size)

        itemDao.updateSyncState("local-1", SyncStatus.SYNCING, null)
        itemDao.resetSyncingToPending()
        assertEquals(SyncStatus.PENDING, itemDao.getByLocalId("local-1")?.syncStatus)

        itemDao.markSynced("local-1", "remote-99", "uid", null, "uid/123-diagram.jpg", rev = 7)
        val synced = itemDao.getByRemoteId("remote-99")
        assertNotNull(synced)
        assertEquals(SyncStatus.SYNCED, synced?.syncStatus)
        assertEquals(7L, synced?.rev)
        assertEquals(0, itemDao.observePendingCount().first())

        // Tombstone from the server removes the synced row but never a pending one.
        itemDao.insert(CaptureItemEntity(localId = "p", remoteId = "remote-p", syncStatus = SyncStatus.PENDING))
        itemDao.deleteSyncedByRemoteIds(listOf("remote-99", "remote-p"))
        assertNull(itemDao.getByRemoteId("remote-99"))
        assertNotNull(itemDao.getByRemoteId("remote-p"))
    }

    @Test
    fun `ClipboardInspector detects URLs notes and empty clipboard`() {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

        clipboard.setPrimaryClip(ClipData.newPlainText("url", "Check https://supabase.com/docs today"))
        val urlPayload = ClipboardInspector.inspect(context)
        assertTrue(urlPayload is ClipboardPayload.Url)
        assertEquals("https://supabase.com/docs", (urlPayload as ClipboardPayload.Url).url)

        clipboard.setPrimaryClip(ClipData.newPlainText("insecure", "http://example.com/page"))
        assertTrue(
            "plain http is not a capturable link",
            ClipboardInspector.inspect(context) is ClipboardPayload.Text
        )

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
        val client = SupabaseClient(SettingsDataStore(context, SecureSessionStore(plainPrefs())), moshi)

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

    // Keystore-backed EncryptedSharedPreferences is not available under Robolectric.
    private fun plainPrefs() =
        context.getSharedPreferences("test_session", Context.MODE_PRIVATE)

    @Test
    fun `legacy plaintext tokens migrate once into the session store`() = runTest {
        val store = SecureSessionStore(plainPrefs())
        val ds = SettingsDataStore(context, store)
        // Seed the legacy plaintext keys the way v1 wrote them.
        val legacy = androidx.datastore.preferences.core.stringPreferencesKey("access_token")
        val legacyRefresh = androidx.datastore.preferences.core.stringPreferencesKey("refresh_token")
        val legacyUser = androidx.datastore.preferences.core.stringPreferencesKey("user_id")
        val dataStoreField = Class.forName("app.strato.data.prefs.SettingsDataStoreKt")
            .getDeclaredMethod("getStratoDataStore", Context::class.java)
            .apply { isAccessible = true }
        @Suppress("UNCHECKED_CAST")
        val dataStore = dataStoreField.invoke(null, context)
            as androidx.datastore.core.DataStore<androidx.datastore.preferences.core.Preferences>
        dataStore.edit { it[legacy] = "old-access"; it[legacyRefresh] = "old-refresh"; it[legacyUser] = "u1" }

        ds.migrateLegacyTokens()

        assertEquals("old-access", store.read().accessToken)
        assertEquals("old-refresh", store.read().refreshToken)
        val after = dataStore.data.first()
        assertNull(after[legacy])
        assertNull(after[legacyRefresh])
        assertEquals("old-access", ds.currentSettings().accessToken)
    }
}
