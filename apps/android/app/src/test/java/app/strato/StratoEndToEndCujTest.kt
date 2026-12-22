package app.strato

import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import app.strato.share.ShareCaptureActivity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoEndToEndCujTest {

    @get:Rule
    val composeTestRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun `end to end CUJ navigation empty vault quick capture offline queue and settings`() {
        composeTestRule.waitForIdle()

        // 1. Verify Strato launches cleanly with zero mock data
        composeTestRule.onNodeWithText("Strato").assertIsDisplayed()
        composeTestRule.onNodeWithText("Nothing saved here yet").assertIsDisplayed()

        // 2. Open Quick Capture dialog via FAB and save a link + tags offline
        composeTestRule.onNodeWithTag("main_quick_capture_fab").performClick()
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithTag("capture_url_note_input")
            .performTextInput("https://developer.android.com/compose")
        composeTestRule.onNodeWithTag("capture_tags_input")
            .performTextInput("android, compose")
        composeTestRule.onNodeWithTag("capture_save_button").performScrollTo().performClick()

        composeTestRule.waitUntil(timeoutMillis = 5_000) {
            composeTestRule.onAllNodes(
                androidx.compose.ui.test.hasTestTag("capture_save_button")
            ).fetchSemanticsNodes().isEmpty()
        }
        composeTestRule.waitUntil(timeoutMillis = 5_000) {
            composeTestRule.onAllNodes(
                androidx.compose.ui.test.hasText("developer.android.com")
            ).fetchSemanticsNodes().isNotEmpty()
        }
        composeTestRule.onNodeWithText("developer.android.com").assertIsDisplayed()
        composeTestRule.onNodeWithText("https://developer.android.com/compose", useUnmergedTree = true)
            .assertIsDisplayed()

        // 3. Verify Search filters live items accurately
        composeTestRule.onNodeWithTag("vault_search_input").performTextInput("nonexistent-xyz")
        // Results are computed off the main thread.
        composeTestRule.waitUntil(timeoutMillis = 5_000) {
            composeTestRule.onAllNodes(
                androidx.compose.ui.test.hasText("No matching references")
            ).fetchSemanticsNodes().isNotEmpty()
        }
        composeTestRule.onNodeWithText("No matching references").assertIsDisplayed()

        // 4. Navigate to Capture & Sync Queue tab and verify pending item is queued in Room
        composeTestRule.onNodeWithTag("nav_item_capture").performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("Save & Sync Queue").assertIsDisplayed()
        composeTestRule.onNodeWithTag("capture_bubble_switch").assertIsDisplayed()
        composeTestRule.onNodeWithTag("capture_screenshot_switch").assertIsDisplayed()
        composeTestRule.onNodeWithText("Offline Sync Queue (1)").assertIsDisplayed()

        // 5. Navigate to Settings tab and verify BuildConfig Supabase status + auth + updater
        composeTestRule.onNodeWithTag("nav_item_settings").performClick()
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("Setup & Settings").assertIsDisplayed()
        composeTestRule.onNodeWithTag("settings_supabase_status_card").assertIsDisplayed()
        composeTestRule.onNodeWithTag("settings_email_input").assertIsDisplayed()
        composeTestRule.onNodeWithTag("settings_password_input").assertIsDisplayed()
        composeTestRule.onNodeWithTag("settings_sign_in_button").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun `ShareCaptureActivity launches cleanly with ACTION_SEND text intent`() {
        val shareIntent = Intent(
            ApplicationProvider.getApplicationContext(),
            ShareCaptureActivity::class.java
        ).apply {
            action = Intent.ACTION_SEND
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "Jetpack Compose Guide")
            putExtra(Intent.EXTRA_TEXT, "https://developer.android.com/develop/ui/compose")
        }

        ActivityScenario.launch<ShareCaptureActivity>(shareIntent).use { scenario ->
            scenario.onActivity { activity ->
                assert(!activity.isFinishing)
            }
        }
    }
}
