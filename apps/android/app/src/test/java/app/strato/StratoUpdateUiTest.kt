package app.strato

import android.content.Context
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.activity.ComponentDialog
import org.robolectric.shadows.ShadowDialog
import app.strato.data.remote.AppUpdateInfo
import app.strato.data.remote.UpdateFailure
import app.strato.ui.components.UpdateDialogView
import app.strato.ui.settings.UpdatesCard
import app.strato.ui.theme.StratoTheme
import app.strato.ui.update.CheckStatus
import app.strato.ui.update.UpdateDialog
import app.strato.ui.update.UpdateState
import app.strato.ui.update.UpdateStep
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

private val INFO = AppUpdateInfo(
    versionCode = 13,
    versionName = "1.0.13",
    notes = listOf("Faster sync", "Fixes a crash when saving a screenshot"),
    apkUrl = "https://github.com/a/b/strato-1.0.13.apk",
    apkName = "strato-1.0.13.apk",
    sha256Url = "https://github.com/a/b/strato-1.0.13.apk.sha256"
)

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoUpdateUiTest {

    @get:Rule
    val compose = createEmptyComposeRule()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val calls = mutableListOf<String>()
    private var scenario: ActivityScenario<*>? = null

    @Before
    fun setUp() = runBlocking { clearSettings(context) }

    @After
    fun tearDown() {
        scenario?.close()
        TestStratoApp.updateServer = null
    }

    /** Back inside the topmost dialog window. */
    private fun pressBack() {
        compose.runOnIdle {
            (ShadowDialog.getLatestDialog() as ComponentDialog).onBackPressedDispatcher.onBackPressed()
        }
        compose.waitForIdle()
    }

    private fun showContent(content: @androidx.compose.runtime.Composable () -> Unit) {
        scenario = ActivityScenario.launch(ComponentActivity::class.java).also { launched ->
            launched.onActivity { it.setContent { StratoTheme { content() } } }
        }
        compose.waitForIdle()
    }

    private var step by mutableStateOf<UpdateStep>(UpdateStep.Offer)

    private fun showDialog(initial: UpdateStep) {
        step = initial
        showContent {
            UpdateDialogView(
                dialog = UpdateDialog(INFO, step),
                onUpdate = { calls.add("update") },
                onLater = { calls.add("later") },
                onCancel = { calls.add("cancel") },
                onOpenSettings = { calls.add("settings") },
                onInstall = { calls.add("install") }
            )
        }
    }

    private val isHeading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
    private val isPolite = SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite)

    @Test
    fun `the offer names the version, lists what's new and has two large buttons`() {
        showDialog(UpdateStep.Offer)
        compose.onNodeWithText("Update Strato?").assertIsDisplayed().assert(isHeading)
        compose.onNodeWithText("Version 1.0.13").assertIsDisplayed()
        compose.onNodeWithText("What's new").assertIsDisplayed()
        compose.onNodeWithText("Faster sync", substring = true).assertIsDisplayed()
        compose.onNodeWithTag("update_primary_button").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithTag("update_later_button").assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(listOf("update", "later"), calls)
    }

    @Test
    fun `back means Later on the offer and Cancel while downloading`() {
        showDialog(UpdateStep.Offer)
        pressBack()
        compose.waitForIdle()
        step = UpdateStep.Downloading(10)
        compose.waitForIdle()
        pressBack()
        compose.waitForIdle()
        assertEquals(listOf("later", "cancel"), calls)
    }

    @Test
    fun `downloading shows each percent but announces quarters`() {
        showDialog(UpdateStep.Downloading(43))
        compose.onNode(hasContentDescription("Downloading… 25%")).assertIsDisplayed().assert(isPolite)
        step = UpdateStep.Downloading(76)
        compose.onNode(hasContentDescription("Downloading… 25%")).assertDoesNotExist()
        compose.onNode(hasContentDescription("Downloading… 75%")).assertIsDisplayed()
        compose.onNodeWithTag("update_primary_button").assertDoesNotExist()
        compose.onNodeWithTag("update_cancel_button").performClick()
        assertEquals(listOf("cancel"), calls)
    }

    @Test
    fun `unknown size and verifying states`() {
        showDialog(UpdateStep.Downloading(null))
        compose.onNode(hasContentDescription("Downloading…")).assertIsDisplayed()
        step = UpdateStep.Verifying
        compose.onNodeWithText("Checking the download…").assertIsDisplayed()
        compose.onNodeWithTag("update_cancel_button").assertIsDisplayed()
    }

    @Test
    fun `the permission step explains and opens settings`() {
        showDialog(UpdateStep.NeedsPermission)
        compose.onNodeWithText("Android asks for this because", substring = true).assertIsDisplayed()
        compose.onNodeWithText("Open settings").performClick()
        assertEquals(listOf("settings"), calls)
    }

    @Test
    fun `ready offers Install`() {
        showDialog(UpdateStep.Ready(File("unused")))
        compose.onNodeWithText("Install").performClick()
        assertEquals(listOf("install"), calls)
    }

    @Test
    fun `errors are in plain words with Try again`() {
        showDialog(UpdateStep.Failed(UpdateFailure.DAMAGED))
        val expected = mapOf(
            UpdateFailure.DAMAGED to "The download was damaged",
            UpdateFailure.WRONG_SIGNATURE to "This update isn't signed by Strato, so it wasn't installed",
            UpdateFailure.NO_CONNECTION to "No connection. Check your internet connection.",
            UpdateFailure.INTERRUPTED to "The download was interrupted",
            UpdateFailure.NO_SPACE to "There isn't enough space. Free some up first.",
            UpdateFailure.DOWNLOAD to "The update couldn't be downloaded",
            UpdateFailure.INSTALLER to "Android couldn't open the installer"
        )
        assertEquals(UpdateFailure.entries.toSet(), expected.keys)
        expected.forEach { (failure, message) ->
            step = UpdateStep.Failed(failure)
            compose.onNodeWithText(message).assertIsDisplayed()
        }
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("update"), calls)
    }

    private var updateState by mutableStateOf(UpdateState())
    private var autoCheck by mutableStateOf(true)

    @Test
    fun `the Updates group toggles as one element and reports the status`() {
        showContent {
            UpdatesCard(
                autoCheck = autoCheck,
                updateState = updateState,
                onToggleAutoCheck = { autoCheck = it },
                onCheckNow = { calls.add("check") }
            )
        }
        compose.onNodeWithTag("settings_auto_update_switch")
            .assertIsOn()
            .assertHeightIsAtLeast(48.dp)
            .assertTextEquals("Check for updates automatically")
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Switch))
            .performClick()
            .assertIsOff()
        compose.onNodeWithText("Version ${BuildConfig.VERSION_NAME}").assertIsDisplayed()
        compose.onNodeWithTag("settings_check_updates_button").assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(listOf("check"), calls)

        updateState = UpdateState(CheckStatus.UP_TO_DATE)
        compose.onNodeWithTag("settings_update_status").assertTextEquals("You're up to date").assert(isPolite)
        updateState = UpdateState(CheckStatus.AVAILABLE, available = INFO)
        compose.onNodeWithTag("settings_update_status").assertTextEquals("Version 1.0.13 is available")
        updateState = UpdateState(CheckStatus.FAILED)
        compose.onNodeWithTag("settings_update_status").assertTextEquals("Couldn't check. Try again.")
        updateState = UpdateState(CheckStatus.CHECKING)
        compose.onNodeWithTag("settings_check_updates_button").assertIsNotEnabled()
    }

    private fun exists(matcher: SemanticsMatcher) =
        compose.onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty()

    /** Also runs the main looper, which the app's coroutines resume on. */
    private fun await(condition: () -> Boolean) = compose.waitUntil(10_000) {
        compose.waitForIdle()
        condition()
    }

    private fun dialogShown(): Boolean {
        compose.waitForIdle()
        return compose.onAllNodes(isDialog()).fetchSemanticsNodes().isNotEmpty()
    }

    @Test
    fun `opening the app offers a newer version and Later closes it`() {
        TestStratoApp.updateServer = FakeReleaseServer()
        scenario = ActivityScenario.launch(MainActivity::class.java)
        await { dialogShown() }
        compose.onNodeWithText("Version 1.0.9").assertIsDisplayed()
        compose.onNodeWithTag("update_later_button").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("update_dialog").assertDoesNotExist()
    }

    @Test
    fun `the offer waits for the save sheet to close`() {
        val server = FakeReleaseServer().apply { offline = true }
        TestStratoApp.updateServer = server
        val launched = ActivityScenario.launch(MainActivity::class.java).also { scenario = it }
        await { server.checks() == 1 }
        compose.onNodeWithTag("main_quick_capture_fab").performClick()
        compose.waitForIdle()

        server.offline = false
        launched.moveToState(Lifecycle.State.STARTED)
        launched.moveToState(Lifecycle.State.RESUMED)
        await { server.checks() == 2 }
        Thread.sleep(300)
        compose.waitForIdle()
        compose.onNodeWithTag("update_dialog").assertDoesNotExist()

        pressBack()
        await { exists(hasTestTag("update_dialog")) }
    }

    @Test
    fun `the Settings tab has no address field and can check by hand`() {
        val server = FakeReleaseServer().apply { versionCode = 1 }
        TestStratoApp.updateServer = server
        scenario = ActivityScenario.launch(MainActivity::class.java)
        compose.onNodeWithTag("nav_item_settings").performClick()
        compose.waitForIdle()
        compose.onNode(hasScrollToNodeAction())
            .performScrollToNode(hasTestTag("settings_check_updates_button"))
        compose.onNodeWithTag("settings_check_updates_button").performClick()
        await { exists(hasText("You're up to date")) }
        compose.onNodeWithText("GitHub", substring = true).assertDoesNotExist()
    }
}
