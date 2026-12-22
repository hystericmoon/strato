package app.strato

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.assertWidthIsEqualTo
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import app.strato.service.EdgeSaveButton
import app.strato.service.EdgeTab
import app.strato.ui.theme.StratoTheme
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoEdgeTabUiTest {

    @get:Rule
    val compose = createComposeRule()

    private var open by mutableStateOf(false)
    private var onLeft by mutableStateOf(false)
    private var pending by mutableStateOf(0)
    private var screenshot by mutableStateOf(false)
    private val calls = mutableListOf<String>()

    private fun setContent() = compose.setContent {
        StratoTheme {
            if (!open) {
                EdgeTab(
                    pendingSyncCount = pending,
                    hasReadyScreenshot = screenshot,
                    onLeftEdge = onLeft,
                    onOpen = { open = true },
                    onMoveUp = { calls += "up" },
                    onMoveDown = { calls += "down" },
                    onMoveToOtherEdge = { calls += "across" }
                )
            } else {
                EdgeSaveButton(
                    pendingSyncCount = pending,
                    hasReadyScreenshot = screenshot,
                    onLeftEdge = onLeft,
                    onSave = { calls += "save" },
                    onDismissScreenshot = { screenshot = false; calls += "dismiss" }
                )
            }
        }
    }

    private fun tab() = compose.onNodeWithContentDescription("Strato, show save button")

    private fun hasState(state: String) =
        SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, state)

    @Test
    fun `tapping the tab opens the big button and Save calls the save callback`() {
        setContent()
        tab().assertWidthIsEqualTo(28.dp).assertHeightIsEqualTo(72.dp).performClick()

        compose.onNodeWithText("Save", useUnmergedTree = true).assertIsDisplayed()
        compose.onNodeWithContentDescription("Save to Strato").assertHeightIsAtLeast(56.dp).performClick()
        assertEquals(listOf("save"), calls)
    }

    @Test
    fun `state description says what is waiting`() {
        setContent()
        tab().assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.StateDescription))

        pending = 3
        tab().assert(hasState("3 waiting to sync"))
        screenshot = true
        tab().assert(hasState("3 waiting to sync, screenshot ready"))
        pending = 0
        tab().assert(hasState("screenshot ready"))
    }

    @Test
    fun `the big button shows the pending count`() {
        pending = 12
        open = true
        setContent()
        compose.onNodeWithText("9", useUnmergedTree = true).assertIsDisplayed()
        compose.onNodeWithContentDescription("Save to Strato").assert(hasState("12 waiting to sync"))
    }

    @Test
    fun `a ready screenshot renames the button and can be dismissed`() {
        screenshot = true
        open = true
        setContent()
        compose.onNodeWithText("Save screenshot", useUnmergedTree = true).assertIsDisplayed()
        compose.onNodeWithContentDescription("Save screenshot to Strato").performClick()
        compose.onNodeWithContentDescription("Dismiss screenshot", useUnmergedTree = true).assertIsDisplayed()
        compose.onNodeWithContentDescription("Dismiss screenshot")
            .assertWidthIsAtLeast(48.dp).assertHeightIsAtLeast(48.dp).performClick()

        assertEquals(listOf("save", "dismiss"), calls)
        compose.onNodeWithContentDescription("Save to Strato").assertIsDisplayed()
        compose.onNodeWithContentDescription("Dismiss screenshot").assertDoesNotExist()
    }

    @Test
    fun `custom actions move the tab and name the other edge`() {
        setContent()
        fun actions() = tab().fetchSemanticsNode().config[SemanticsActions.CustomActions]

        assertEquals(listOf("Move up", "Move down", "Move to left edge"), actions().map { it.label })
        compose.runOnIdle { actions().forEach { assertTrue(it.action()) } }
        assertEquals(listOf("up", "down", "across"), calls)

        onLeft = true
        assertEquals("Move to right edge", actions().last().label)
    }

    @Test
    fun `the chosen edge survives a preference round trip`() = runBlocking {
        val store = ApplicationProvider.getApplicationContext<TestStratoApp>().container.settingsDataStore
        assertFalse(store.currentSettings().bubbleOnLeftEdge)
        store.setBubbleOnLeftEdge(true)
        assertTrue(store.currentSettings().bubbleOnLeftEdge)
        store.setBubbleOnLeftEdge(false)
        assertFalse(store.currentSettings().bubbleOnLeftEdge)
    }
}
