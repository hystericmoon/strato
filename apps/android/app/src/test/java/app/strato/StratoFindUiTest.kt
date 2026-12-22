package app.strato

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.assertTouchHeightIsEqualTo
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.SyncStatus
import app.strato.data.prefs.AppSettings
import app.strato.ui.LibrarySearch
import app.strato.ui.VaultFilterState
import app.strato.ui.theme.StratoTheme
import app.strato.ui.vault.VaultScreen
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xhdpi")
class StratoFindUiTest {

    @get:Rule
    val compose = createComposeRule()

    private var filter by mutableStateOf(VaultFilterState())
    private lateinit var inputMode: InputModeManager

    private fun row(id: String, title: String, patterns: String?, platform: String?, colors: String?) =
        CaptureItemEntity(
            localId = id, remoteId = id, type = "link", title = title, createdAt = id.hashCode().toLong(),
            patternsCsv = patterns, platform = platform, colorsCsv = colors, syncStatus = SyncStatus.SYNCED
        )

    private val rows = listOf(
        row("a", "Calm welcome", "onboarding", "mobile", "teal"),
        row("b", "Stripe plans", "pricing", "web", "violet"),
        row("c", "Untitled", null, null, null)
    )

    private fun show(start: VaultFilterState = VaultFilterState()) {
        filter = start
        val search = LibrarySearch()
        compose.setContent {
            inputMode = LocalInputModeManager.current
            StratoTheme {
                VaultScreen(
                    settings = AppSettings(),
                    collections = emptyList(),
                    library = search.run(rows, emptyList(), filter),
                    pendingCount = 0,
                    filterState = filter,
                    isRefreshing = false,
                    isBubbleRunning = false,
                    onRefresh = {},
                    onQueryChange = { filter = filter.copy(query = it) },
                    onSelectCollection = { filter = filter.copy(selectedCollectionId = it) },
                    onSelectType = { filter = filter.copy(selectedType = it) },
                    onFindChange = { filter = filter.copy(find = it) },
                    onClearFilters = { filter = VaultFilterState() },
                    onCreateCollection = { _, _ -> },
                    onOpenUrl = {},
                    onRetryItem = {},
                    onDeleteItem = {},
                    onOpenQuickCapture = {},
                    onOpenSettings = {},
                    onOpenCaptureHub = {}
                )
            }
        }
    }

    private fun count() = compose.onNodeWithTag("vault_result_count")

    @Test
    fun `the sheet offers what the library has, filters live and resets`() {
        show()
        count().assertTextEquals("3 references")
        compose.onNodeWithTag("vault_filters_button").assertTextEquals("Filters").performClick()

        listOf("Pattern", "Platform", "Colour", "Onboarding", "Pricing", "Mobile", "Web", "Teal", "Violet")
            .forEach { compose.onNodeWithText(it).assertExists() }
        compose.onNodeWithText("Dashboard").assertDoesNotExist()
        compose.onNodeWithText("Red").assertDoesNotExist()
        compose.onNodeWithText("Show 3 references").assertIsDisplayed()
        compose.onNodeWithText("Teal").assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)

        compose.onNodeWithText("Teal").assertIsNotSelected().performClick()
        compose.onNodeWithText("Teal").assertIsSelected()
        compose.onNodeWithText("Show 1 reference").assertIsDisplayed()
        compose.onNodeWithText("Web").performClick()
        compose.onNodeWithText("Show 0 references").assertIsDisplayed()

        compose.onNodeWithTag("filter_sheet_reset").performClick()
        compose.onNodeWithText("Teal").assertIsNotSelected()
        compose.onNodeWithText("Show 3 references").performClick()
        compose.onAllNodesWithTag("filter_sheet").assertCountEquals(0)
    }

    @Test
    fun `active filters are removable chips and focus returns to the Filters button`() {
        show()
        compose.runOnIdle { inputMode.requestInputMode(InputMode.Keyboard) }
        compose.onNodeWithTag("vault_filters_button").performClick()
        compose.onNodeWithText("Onboarding").performScrollTo().performClick()
        compose.onNodeWithText("Show 1 reference").performClick()

        compose.onNodeWithTag("vault_filters_button").assertTextEquals("Filters, 1 active").assertIsFocused()
        count().assertTextEquals("1 match in 3 references")

        compose.onNodeWithContentDescription("Remove Onboarding filter")
            .assertTouchHeightIsEqualTo(48.dp)
            .performClick()
        compose.onNodeWithContentDescription("Remove Onboarding filter").assertDoesNotExist()
        count().assertTextEquals("3 references")
        assertEquals(VaultFilterState(), filter)
    }

    @Test
    fun `searching says best match first and no results offers to clear`() {
        show()
        compose.onNodeWithText("Describe what you remember").performTextInput("calm stripe")
        compose.mainClock.advanceTimeBy(600)
        count().assertTextEquals("0 matches in 3 references")
        compose.onNodeWithText("Best match first").assertDoesNotExist()

        compose.runOnIdle { filter = VaultFilterState(query = "welcome plans untitled") }
        compose.mainClock.advanceTimeBy(600)
        count().assertTextEquals("0 matches in 3 references")

        compose.runOnIdle { filter = VaultFilterState(query = "https calm stripe plans") }
        compose.mainClock.advanceTimeBy(600)
        compose.onNodeWithText("No matching references").assertDoesNotExist()

        compose.runOnIdle { filter = VaultFilterState(query = "brutalist", find = filter.find.copy(platform = "web")) }
        compose.mainClock.advanceTimeBy(600)
        compose.onNodeWithTag("vault_list")
            .performScrollToNode(hasText("Clear filters"))
        compose.onNodeWithText("Try removing the platform filter, or describing it in other words.").assertExists()
        compose.onNodeWithText("Clear filters").performClick()
        assertEquals(VaultFilterState(), filter)
    }
}
