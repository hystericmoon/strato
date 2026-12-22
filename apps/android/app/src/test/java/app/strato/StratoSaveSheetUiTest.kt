package app.strato

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import app.strato.ui.components.CaptureCardContent
import app.strato.ui.theme.StratoTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoSaveSheetUiTest {

    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `why field is hidden for a plain text note unless it already has text`() {
        var content by mutableStateOf("https://example.com")
        var note by mutableStateOf("")
        compose.setContent {
            StratoTheme {
                CaptureCardContent(
                    textOrUrl = content, onTextOrUrlChange = {}, imageUri = null, onClearImage = {}, title = "", onTitleChange = {},
                    collections = emptyList(), selectedCollectionId = null, onSelectCollection = {},
                    tagsText = "", onTagsTextChange = {}, note = note, onNoteChange = {},
                    isSaving = false, errorMessage = null, onPasteClick = {}, onSaveClick = {}, onDismiss = {}
                )
            }
        }
        compose.onNodeWithText("Save reference").assertIsDisplayed()
        compose.onNodeWithTag("capture_note_input").assertExists()

        content = "just a thought"
        compose.onNodeWithTag("capture_note_input").assertDoesNotExist()

        note = "typed earlier"
        compose.onNodeWithTag("capture_note_input").assertExists()
    }
}
