package app.strato

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import app.strato.data.prefs.AppSettings
import app.strato.ui.UpdateDialogState
import app.strato.ui.settings.SettingsScreen
import app.strato.ui.settings.passwordResetUrl
import app.strato.ui.theme.StratoTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoPasswordResetTest {
    @get:Rule
    val compose = createComposeRule()

    private val opened = mutableListOf<String>()

    private fun show(resetUrl: String?) = compose.setContent {
        CompositionLocalProvider(
            LocalUriHandler provides object : UriHandler {
                override fun openUri(uri: String) {
                    opened += uri
                }
            }
        ) {
            StratoTheme {
                SettingsScreen(
                    settings = AppSettings(),
                    isAuthBusy = false,
                    updateState = UpdateDialogState(),
                    onSignIn = { _, _, _ -> },
                    onRefreshToken = {},
                    onSignOut = {},
                    onToggleScreenshotPrompt = {},
                    onSelectThemeMode = {},
                    onSaveUpdatePrefs = { _, _ -> },
                    onCheckUpdatesNow = {},
                    passwordResetUrl = resetUrl
                )
            }
        }
    }

    @Test
    fun `forgot password opens the web reset page`() {
        show("https://strato.example/?reset=1")
        compose.onNode(hasScrollToNodeAction())
            .performScrollToNode(hasTestTag("settings_forgot_password"))
        compose.onNodeWithTag("settings_forgot_password").assertIsDisplayed().performClick()
        assertEquals(listOf("https://strato.example/?reset=1"), opened)
    }

    @Test
    fun `no link without a web app`() {
        show(null)
        compose.onNodeWithTag("settings_forgot_password").assertDoesNotExist()
    }

    @Test
    fun `reset url needs an https web app`() {
        assertEquals("https://a.example/?reset=1", passwordResetUrl(" https://a.example/ "))
        assertNull(passwordResetUrl("YOUR_WEB_APP_URL"))
        assertNull(passwordResetUrl("http://a.example"))
        assertNull(passwordResetUrl(""))
    }
}
