package app.strato

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.StratoDatabase
import app.strato.data.local.SyncStatus
import app.strato.data.prefs.SecureSessionStore
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.prefs.StoredSession
import app.strato.data.remote.SupabaseClient
import app.strato.data.repository.VaultRepository
import app.strato.data.util.ImageProcessor
import app.strato.ui.toFindItem
import com.squareup.moshi.Moshi
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.UUID

/** Pull and push of patterns, platform and colours, against a stand-in server: nothing leaves the process. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestStratoApp::class)
class StratoFindSyncTest {

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val userId = "user-${UUID.randomUUID()}"
    private val itemPulls = mutableListOf<String>()
    private val pushes = mutableListOf<String>()
    private var pushStatus = 201
    private var serverItems = "[]"

    private lateinit var db: StratoDatabase
    private lateinit var settings: SettingsDataStore
    private lateinit var repository: VaultRepository

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(context, StratoDatabase::class.java).allowMainThreadQueries().build()
        val session = SecureSessionStore(context.getSharedPreferences("find_sync", Context.MODE_PRIVATE))
        session.save(StoredSession("access", "refresh", userId, "a@b.c", System.currentTimeMillis() + 3_600_000))
        // Its own address, so the test does not depend on a local .env.
        settings = SettingsDataStore(context, session, "https://test.supabase.co", "sb_publishable_test")
        // Answers every request itself and never calls proceed().
        val server = OkHttpClient.Builder().addInterceptor { chain -> respond(chain.request()) }.build()
        repository = VaultRepository(
            context, db.collectionDao(), db.captureItemDao(), settings,
            SupabaseClient(settings, Moshi.Builder().build(), server), ImageProcessor(context)
        )
    }

    @After
    fun tearDown() = db.close()

    private fun respond(request: Request): Response {
        val path = request.url.encodedPath
        var status = 200
        val body = when {
            path.endsWith("/rest/v1/items") && request.method == "GET" -> {
                val after = request.url.queryParameter("rev")!!
                itemPulls += after
                if (after == "gt.0") serverItems else "[]"
            }
            path.endsWith("/rest/v1/items") && request.method == "POST" -> {
                val sent = Buffer().also { request.body!!.writeTo(it) }.readUtf8()
                pushes += sent
                status = pushStatus
                if (status == 201) "[${sent.dropLast(1)},\"rev\":90}]" else "{}"
            }
            else -> "[]"
        }
        return Response.Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(status)
            .message("stub")
            .body(body.toResponseBody("application/json".toMediaType()))
            .build()
    }

    private fun serverItem(id: String, rev: Int, extra: String) =
        """{"id":"$id","type":"link","url":"https://example.com","rev":$rev,"created_at":"2026-01-01T00:00:00Z"$extra}"""

    @Test
    fun `pull stores the three fields and keeps null apart from empty and none`() = runBlocking {
        serverItems = "[" + listOf(
            serverItem("set", 1, ""","title":"A","patterns":["pricing","form"],"platform":"web","colors":["teal"]"""),
            serverItem("empty", 2, ""","title":"B","patterns":[],"platform":"none","colors":[]"""),
            serverItem("unset", 3, ""","title":"","patterns":null,"platform":null,"colors":null""")
        ).joinToString(",") + "]"

        assertTrue(repository.syncAllNow().isSuccess)

        val set = db.captureItemDao().getByRemoteId("set")!!.toFindItem()
        assertEquals(listOf("pricing", "form"), set.patterns)
        assertEquals("web", set.platform)
        assertEquals(listOf("teal"), set.colors)

        val empty = db.captureItemDao().getByRemoteId("empty")!!.toFindItem()
        assertEquals(emptyList<String>(), empty.patterns)
        assertEquals("none", empty.platform)
        assertEquals(emptyList<String>(), empty.colors)

        val row = db.captureItemDao().getByRemoteId("unset")!!
        assertNull(row.toFindItem().patterns)
        assertNull(row.platform)
        assertNull(row.toFindItem().colors)
        assertEquals("a stand-in title is shown", "example.com", row.title)
        assertEquals("but is not searched", "", row.toFindItem().title)
    }

    @Test
    fun `after the upgrade synced references are pulled again exactly once and pending ones are safe`() = runBlocking {
        val dao = db.captureItemDao()
        // What the previous version left behind: a cursor past these rows, under its old name.
        settings.setSyncCursor("items", userId, 50L)
        dao.insert(CaptureItemEntity(localId = "old", remoteId = "old", title = "Old", syncStatus = SyncStatus.SYNCED, rev = 5))
        dao.insert(CaptureItemEntity(localId = "waiting", type = "note", title = "Waiting", syncStatus = SyncStatus.PENDING))
        // Reached the server, but the answer was lost: pending here, present there.
        dao.insert(CaptureItemEntity(localId = "lost", type = "note", title = "Mine", syncStatus = SyncStatus.PENDING))
        pushStatus = 503
        serverItems = "[" + listOf(
            serverItem("old", 5, ""","title":"Old","colors":["red"],"platform":"mobile""""),
            serverItem("lost", 7, ""","title":"Server copy"""")
        ).joinToString(",") + "]"

        repository.syncAllNow()

        assertEquals(listOf("gt.0"), itemPulls)
        assertEquals("red", dao.getByLocalId("old")!!.colorsCsv)
        assertEquals("mobile", dao.getByLocalId("old")!!.platform)
        listOf("waiting" to "Waiting", "lost" to "Mine").forEach { (id, title) ->
            assertEquals(title, dao.getByLocalId(id)!!.title)
            assertEquals(SyncStatus.PENDING, dao.getByLocalId(id)!!.syncStatus)
        }

        itemPulls.clear()
        repository.syncAllNow()
        assertEquals(listOf("gt.7"), itemPulls)
    }

    @Test
    fun `saving and re-saving never sends patterns platform or colours`() = runBlocking {
        db.captureItemDao().insert(
            CaptureItemEntity(
                localId = "p", remoteId = "p", type = "note", title = "Edited here", syncStatus = SyncStatus.PENDING,
                patternsCsv = "pricing", platform = "web", colorsCsv = "teal"
            )
        )
        db.captureItemDao().insert(CaptureItemEntity(localId = "new", type = "note", title = "New"))

        repository.syncAllNow()

        assertEquals(2, pushes.size)
        pushes.forEach { body ->
            listOf("patterns", "platform", "colors").forEach { assertFalse(body, body.contains("\"$it\"")) }
        }
        assertEquals("kept locally", "teal", db.captureItemDao().getByLocalId("p")!!.colorsCsv)
    }
}
