package app.strato

import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.test.core.app.ApplicationProvider
import app.strato.data.prefs.SecureSessionStore
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.remote.AppUpdateInfo
import app.strato.data.remote.AppUpdateManager
import app.strato.data.remote.UpdateCheckResult
import app.strato.data.remote.UpdateException
import app.strato.data.remote.UpdateFailure
import app.strato.ui.update.CheckStatus
import app.strato.ui.update.UpdateController
import app.strato.ui.update.UpdateState
import app.strato.ui.update.UpdateStep
import com.squareup.moshi.Moshi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.Interceptor
import okhttp3.MediaType
import okhttp3.OkHttpClient
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import okio.Source
import okio.Timeout
import okio.buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.IOException
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class)
class StratoUpdateTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val moshi = Moshi.Builder().build()
    private val server = FakeReleaseServer()
    private var clock = 1_000_000_000_000L
    private var free = Long.MAX_VALUE
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private val started = mutableListOf<Intent>()

    private val client = OkHttpClient.Builder()
        .addInterceptor(Interceptor { server(it) })
        .build()
    private val manager = AppUpdateManager(context, moshi, client, installedVersionCode = 8, freeBytes = { free })
    private val store = SettingsDataStore(
        context,
        SecureSessionStore(context.getSharedPreferences("test_session", Context.MODE_PRIVATE))
    )

    private fun controller() = UpdateController(
        manager, store, moshi, scope, startActivity = { started.add(it) }, now = { clock }
    )

    @Before
    fun setUp() = runBlocking {
        clearSettings(context)
        resetFileProvider()
        shadowOf(context.packageManager).setCanRequestPackageInstalls(true)
    }

    @After
    fun tearDown() {
        scope.cancel()
    }

    private suspend fun check() = manager.checkForUpdates()

    private suspend fun info(): AppUpdateInfo = (check() as UpdateCheckResult.Available).info

    private suspend fun UpdateController.await(what: (UpdateState) -> Boolean): UpdateState =
        runCatching { withTimeout(10_000) { state.first(what) } }
            .getOrElse { throw AssertionError("state stayed ${state.value}", it) }

    private suspend fun eventually(condition: suspend () -> Boolean) = withTimeout(10_000) {
        while (!condition()) delay(10)
    }

    private fun failureOf(block: suspend () -> Unit): UpdateFailure {
        val error = runCatching { runBlocking { block() } }.exceptionOrNull()
        assertTrue("expected an UpdateException, got $error", error is UpdateException)
        return (error as UpdateException).failure
    }

    /** A body that sends one chunk and then stalls until the call is cancelled. */
    private fun stallingBody(total: Long): (Interceptor.Chain) -> ResponseBody = { chain ->
        object : Source {
            var sent = false
            override fun read(sink: Buffer, byteCount: Long): Long {
                if (!sent) {
                    sent = true
                    sink.write(ByteArray(1000))
                    return 1000
                }
                while (!chain.call().isCanceled()) Thread.sleep(5)
                throw IOException("Canceled")
            }
            override fun timeout() = Timeout.NONE
            override fun close() = Unit
        }.buffer().asResponseBody(null as MediaType?, total)
    }

    // Contract

    @Test
    fun `a release in the published shape is offered with its details`() = runBlocking {
        val info = info()
        assertEquals(9, info.versionCode)
        assertEquals("1.0.9", info.versionName)
        assertEquals("strato-1.0.9.apk", info.apkName)
        assertEquals(listOf("Faster sync", "Fixes a crash"), info.notes)
        assertTrue(info.sha256Url.endsWith("/android-v9/strato-1.0.9.apk.sha256"))
    }

    @Test
    fun `the check asks the fixed repo and sends nothing about the user`() = runBlocking {
        check()
        val request = server.requests.single()
        assertEquals("https://api.github.com/repos/hystericmoon/strato/releases/latest", request.url.toString())
        assertEquals("Strato-Android", request.header("User-Agent"))
        assertEquals(setOf("User-Agent", "Accept"), request.headers.names())
    }

    @Test
    fun `only a higher version code is an update`() = runBlocking {
        server.versionCode = 8
        assertEquals(UpdateCheckResult.UpToDate, check())
        server.versionCode = 7
        assertEquals(UpdateCheckResult.UpToDate, check())
        server.versionCode = 9
        assertTrue(check() is UpdateCheckResult.Available)
    }

    @Test
    fun `a latest release for something else is not an update and not an error`() = runBlocking {
        for (tag in listOf("v2.0.0", "extension-v12", "android-v9-beta", "android-v")) {
            server.tag = tag
            assertEquals(tag, UpdateCheckResult.UpToDate, check())
        }
    }

    @Test
    fun `an incomplete release is never offered`() = runBlocking {
        server.body = "- Something\n"
        assertEquals("no versionCode", UpdateCheckResult.UpToDate, check())
        server.body = "- Something\nversionCode: 12"
        assertEquals("tag and body disagree", UpdateCheckResult.UpToDate, check())
        server.body = null
        server.includeApk = false
        assertEquals("no APK", UpdateCheckResult.UpToDate, check())
        server.includeApk = true
        server.includeChecksum = false
        assertEquals("no checksum", UpdateCheckResult.UpToDate, check())
    }

    @Test
    fun `Windows line endings in the body still parse`() = runBlocking {
        server.body = "- One\r\n- Two\r\n\r\nversionCode: 9\r\n"
        assertEquals(listOf("One", "Two"), info().notes)
    }

    @Test
    fun `rate limiting, a missing release and being offline are failed checks`() = runBlocking {
        for (status in listOf(403, 404, 429, 500)) {
            server.latestStatus = status
            assertEquals(UpdateCheckResult.Failed(serverAnswered = true), check())
        }
        server.offline = true
        assertEquals(UpdateCheckResult.Failed(serverAnswered = false), check())
    }

    @Test
    fun `release notes become bounded plain text`() {
        val notes = AppUpdateManager.plainNotes(
            """
            ## What's new
            - **Bold**, _italic_, `code` and ~~gone~~
            * A [link](https://evil.example/(x)) and ![image](https://x/y.png)
            - <img src=x onerror=alert(1)>Keeps snake_case_names and 2 < 3
            - right${'\u202E'}left
            -
            Not a bullet
            versionCode: 9
            """.trimIndent()
        )
        assertEquals(
            listOf(
                "Bold, italic, code and gone",
                "A link and image",
                "Keeps snake_case_names and 2 < 3",
                "right left"
            ),
            notes
        )
        val long = AppUpdateManager.plainNotes((1..50).joinToString("\n") { "- " + "a".repeat(500) })
        assertEquals(20, long.size)
        assertTrue(long.all { it.length == 200 && it.endsWith("…") })
    }

    // Download and verification

    @Test
    fun `a matching download signed by the same key is returned`() = runBlocking {
        fakeSigning(context, server.apkName)
        val percents = mutableListOf<Int?>()
        var verifying = false
        val file = manager.downloadVerifiedApk(info(), { percents.add(it) }, { verifying = true })
        assertEquals(server.apkBytes.size.toLong(), file.length())
        assertEquals(listOf("strato-1.0.9.apk"), updateFiles(context))
        assertEquals(0, percents.first())
        assertEquals(100, percents.last())
        assertTrue(verifying)
    }

    @Test
    fun `a checksum mismatch is refused and nothing stays on disk`() = runBlocking {
        fakeSigning(context, server.apkName)
        server.checksum = "0".repeat(64)
        val info = info()
        assertEquals(UpdateFailure.DAMAGED, failureOf { manager.downloadVerifiedApk(info) })
        assertEquals(emptyList<String>(), updateFiles(context))
    }

    @Test
    fun `a different signing certificate is refused and deleted`() = runBlocking {
        fakeSigning(context, server.apkName, archiveCertificate = 7)
        val info = info()
        assertEquals(UpdateFailure.WRONG_SIGNATURE, failureOf { manager.downloadVerifiedApk(info) })
        assertEquals(emptyList<String>(), updateFiles(context))
    }

    @Test
    fun `a different package is refused`() = runBlocking {
        fakeSigning(context, server.apkName, archivePackage = "com.example.other")
        val info = info()
        assertEquals(UpdateFailure.WRONG_SIGNATURE, failureOf { manager.downloadVerifiedApk(info) })
    }

    @Test
    fun `a file Android cannot read is damaged`() = runBlocking {
        val info = info()
        assertEquals(UpdateFailure.DAMAGED, failureOf { manager.downloadVerifiedApk(info) })
        assertEquals(emptyList<String>(), updateFiles(context))
    }

    @Test
    fun `offline, cut off and full disk are told apart`() = runBlocking {
        val info = info()
        server.offline = true
        assertEquals(UpdateFailure.NO_CONNECTION, failureOf { manager.downloadVerifiedApk(info) })
        server.offline = false

        server.apkBody = { _ ->
            Buffer().write(ByteArray(10)).asResponseBody(null as MediaType?, 5000)
        }
        assertEquals(UpdateFailure.INTERRUPTED, failureOf { manager.downloadVerifiedApk(info) })
        server.apkBody = null

        free = 10
        assertEquals(UpdateFailure.NO_SPACE, failureOf { manager.downloadVerifiedApk(info) })
        assertEquals(emptyList<String>(), updateFiles(context))
    }

    @Test
    fun `a download from an untrusted host is refused without a request`() = runBlocking {
        val info = info().copy(apkUrl = "https://evil.example/strato-1.0.9.apk")
        server.requests.clear()
        assertEquals(UpdateFailure.DOWNLOAD, failureOf { manager.downloadVerifiedApk(info) })
        assertTrue(server.requests.isEmpty())
    }

    @Test
    fun `cancelling aborts the transfer and removes the partial file`() = runBlocking {
        val info = info()
        server.apkBody = stallingBody(100_000)
        var received = false
        val download = async(Dispatchers.Default) {
            manager.downloadVerifiedApk(info, onProgress = { if ((it ?: 0) > 0) received = true })
        }
        eventually { received }
        withTimeout(5_000) { download.cancelAndJoin() }
        assertTrue(download.isCancelled)
        assertEquals(emptyList<String>(), updateFiles(context))
    }

    @Test
    fun `stale and partial downloads are cleaned up`() {
        val dir = java.io.File(context.cacheDir, "updates").apply { mkdirs() }
        java.io.File(dir, "strato-1.0.7.apk").writeText("old")
        java.io.File(dir, "strato-1.0.9.apk.part").writeText("half")
        manager.deleteStaleDownloads()
        assertEquals(emptyList<String>(), updateFiles(context))
    }

    // When to check and when to ask

    @Test
    fun `existing installs with the old default stored get automatic checks`() = runBlocking {
        settingsPreferences(context).edit {
            it[booleanPreferencesKey("check_updates_on_launch")] = false
            it[stringPreferencesKey("github_release_endpoint")] = "someone/else"
        }
        assertTrue(store.currentSettings().autoUpdateCheck)
        assertTrue(store.updatePrefs().autoCheck)
        controller().onResume()
        eventually { server.checks() == 1 }
        assertEquals("/repos/hystericmoon/strato/releases/latest", server.requests.first().url.encodedPath)
    }

    @Test
    fun `automatic checks happen at most once every 12 hours`() = runBlocking {
        server.versionCode = 8
        controller().apply { onResume(); await { it.status == CheckStatus.UP_TO_DATE } }
        clock += TimeUnit.HOURS.toMillis(12) - 1
        controller().onResume()
        delay(200)
        assertEquals(1, server.checks())
        clock += 1
        controller().apply { onResume(); await { it.status == CheckStatus.UP_TO_DATE } }
        assertEquals(2, server.checks())
    }

    @Test
    fun `an offline automatic check is silent and does not use up the 12 hours`() = runBlocking {
        server.offline = true
        val updates = controller()
        updates.onResume()
        eventually { server.checks() == 1 }
        delay(100)
        assertEquals(UpdateState(), updates.state.value)
        server.offline = false
        updates.onResume()
        updates.await { it.promptPending }
        assertEquals(2, server.checks())
    }

    @Test
    fun `a rate limited automatic check is silent and waits, a manual one says so`() = runBlocking {
        server.latestStatus = 429
        val updates = controller()
        updates.onResume()
        eventually { store.updatePrefs().lastCheckMillis == clock }
        assertEquals(UpdateState(), updates.state.value)
        updates.checkNow()
        updates.await { it.status == CheckStatus.FAILED }
        assertNull(updates.state.value.dialog)
    }

    @Test
    fun `turning automatic checks off stops the requests`() = runBlocking {
        store.setAutoUpdateCheck(false)
        controller().onResume()
        delay(200)
        assertEquals(0, server.checks())
    }

    @Test
    fun `a found update is remembered between checks`() = runBlocking {
        controller().apply { onResume(); await { it.promptPending } }
        val again = controller()
        again.onResume()
        again.await { it.promptPending }
        assertEquals("1.0.9", again.state.value.available?.versionName)
        assertEquals(1, server.checks())
    }

    @Test
    fun `later snoozes that version for three days, and a manual check still shows it`() = runBlocking {
        val first = controller()
        first.onResume()
        first.await { it.promptPending }
        first.showPrompt()
        assertEquals(UpdateStep.Offer, first.state.value.dialog?.step)
        first.later()
        assertNull(first.state.value.dialog)
        eventually { store.updatePrefs().snoozedVersion == 9 }

        clock += TimeUnit.DAYS.toMillis(3) - 1
        val snoozed = controller()
        snoozed.onResume()
        snoozed.await { it.status == CheckStatus.AVAILABLE }
        assertEquals(false, snoozed.state.value.promptPending)
        snoozed.checkNow()
        assertNotNull(snoozed.await { it.dialog != null }.dialog)

        clock += TimeUnit.HOURS.toMillis(13)
        val later = controller()
        later.onResume()
        later.await { it.promptPending }
        Unit
    }

    @Test
    fun `a newer version is not covered by an older snooze`() = runBlocking {
        store.snoozeUpdate(9, clock + UpdateController.SNOOZE_MILLIS)
        server.versionCode = 10
        controller().apply { onResume(); await { it.promptPending } }
        Unit
    }

    private suspend fun offered(): UpdateController {
        val updates = controller()
        updates.onResume()
        updates.await { it.promptPending }
        updates.showPrompt()
        return updates
    }

    @Test
    fun `update downloads, verifies and opens the installer`() = runBlocking {
        fakeSigning(context, server.apkName)
        val updates = offered()
        updates.update()
        updates.await { it.dialog?.step is UpdateStep.Ready }
        val application = shadowOf(context as android.app.Application)
        eventually { application.peekNextStartedActivity() != null }
        assertEquals("application/vnd.android.package-archive", application.nextStartedActivity.type)
    }

    @Test
    fun `without install permission it explains, then continues when granted`() = runBlocking {
        fakeSigning(context, server.apkName)
        shadowOf(context.packageManager).setCanRequestPackageInstalls(false)
        val updates = offered()
        updates.update()
        assertEquals(UpdateStep.NeedsPermission, updates.state.value.dialog?.step)
        assertEquals(1, server.requests.size)

        updates.openPermissionSettings()
        assertEquals(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, started.single().action)
        updates.onStop()
        updates.onResume()
        assertEquals(UpdateStep.NeedsPermission, updates.state.value.dialog?.step)

        shadowOf(context.packageManager).setCanRequestPackageInstalls(true)
        updates.onStop()
        updates.onResume()
        updates.await { it.dialog?.step is UpdateStep.Ready }
        Unit
    }

    @Test
    fun `the installer waits until the app is in front again`() = runBlocking {
        fakeSigning(context, server.apkName)
        val updates = offered()
        updates.onStop()
        updates.update()
        updates.await { it.dialog?.step is UpdateStep.Ready }
        val application = shadowOf(context as android.app.Application)
        assertNull(application.peekNextStartedActivity())
        updates.onResume()
        assertNotNull(application.nextStartedActivity)
    }

    @Test
    fun `cancel returns to the offer and a second attempt works`() = runBlocking {
        fakeSigning(context, server.apkName)
        server.apkBody = stallingBody(100_000)
        val updates = offered()
        updates.update()
        updates.await { (it.dialog?.step as? UpdateStep.Downloading)?.percent == 1 }
        updates.cancel()
        assertEquals(UpdateStep.Offer, updates.state.value.dialog?.step)
        eventually { updateFiles(context).isEmpty() }
        assertEquals(UpdateStep.Offer, updates.state.value.dialog?.step)

        server.apkBody = null
        updates.update()
        updates.await { it.dialog?.step is UpdateStep.Ready }
        Unit
    }

    @Test
    fun `a failed download can be tried again`() = runBlocking {
        fakeSigning(context, server.apkName)
        val updates = offered()
        server.offline = true
        updates.update()
        updates.await { it.dialog?.step == UpdateStep.Failed(UpdateFailure.NO_CONNECTION) }
        server.offline = false
        updates.update()
        updates.await { it.dialog?.step is UpdateStep.Ready }
        Unit
    }
}
