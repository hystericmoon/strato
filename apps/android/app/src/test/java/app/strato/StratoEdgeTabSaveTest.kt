package app.strato

import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import app.strato.service.FloatingBubbleService
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowSettings
import org.robolectric.shadows.ShadowWindowManagerImpl

/** Uses the save sheet inside the real overlay window, which has no Activity behind it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoEdgeTabSaveTest {

    @get:Rule
    val compose = createEmptyComposeRule()

    private val app = ApplicationProvider.getApplicationContext<TestStratoApp>()
    private lateinit var service: ServiceController<FloatingBubbleService>
    private lateinit var root: View

    @Before
    fun openSheet() {
        ShadowSettings.setCanDrawOverlays(true)
        service = Robolectric.buildService(FloatingBubbleService::class.java).create()
        root = Shadow.extract<ShadowWindowManagerImpl>(app.getSystemService(WindowManager::class.java)).views.single()
        compose.onNodeWithContentDescription("Strato, show save button").performClick()
        compose.onNodeWithContentDescription("Save to Strato").performClick()
        compose.onNodeWithText("Save reference").assertIsDisplayed()
    }

    @After
    fun stop() {
        service.destroy()
        // The database outlives the test, and others expect an empty library.
        runBlocking {
            val repository = app.container.vaultRepository
            repository.itemsFlow.first().forEach { repository.deleteItem(it) }
        }
    }

    private fun pressBack() {
        compose.runOnUiThread {
            root.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_BACK))
            root.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_BACK))
        }
        compose.waitForIdle()
    }

    @Test
    fun `a link saved from the edge tab reaches the library and the tab comes back`() {
        val link = "https://example.com/edge-tab"
        compose.onNodeWithTag("capture_url_note_input").performTextInput(link)
        compose.onNodeWithTag("capture_save_button").performScrollTo().performClick()

        // waitUntil alone does not run Robolectric's paused main thread, where the save continues.
        compose.waitUntil(5_000) {
            compose.waitForIdle()
            compose.onAllNodes(hasContentDescription("Strato, show save button")).fetchSemanticsNodes().isNotEmpty()
        }
        assertTrue(runBlocking { app.container.vaultRepository.itemsFlow.first() }.any { it.url == link })
        compose.onNodeWithText("Save reference").assertDoesNotExist()
    }

    @Test
    fun `back closes the collection menu first, then the sheet`() {
        compose.onNodeWithTag("capture_collections_row").performScrollTo().performClick()
        compose.onAllNodes(hasText("Inbox")).assertCountEquals(2)

        pressBack()
        compose.onNodeWithText("Inbox").assertExists()
        compose.onNodeWithText("Save reference").assertIsDisplayed()

        pressBack()
        compose.onNodeWithText("Save reference").assertDoesNotExist()
        compose.onNodeWithContentDescription("Strato, show save button").assertExists()
    }
}
