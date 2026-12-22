package app.strato

import android.content.Context
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import app.strato.data.prefs.AppSettings
import app.strato.data.prefs.SecureSessionStore
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.remote.SupabaseApiException
import app.strato.data.remote.SupabaseClient
import app.strato.ui.SignInError
import app.strato.ui.settings.SettingsScreen
import app.strato.ui.signInErrorFor
import app.strato.ui.theme.StratoTheme
import app.strato.ui.update.UpdateState
import com.squareup.moshi.Moshi
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoSignInErrorTest {
    @get:Rule
    val compose = createComposeRule()

    private var clears = 0
    private var error by mutableStateOf<SignInError?>(null)
    private var onScreen by mutableStateOf(true)

    private fun show(initial: SignInError?, fontScale: Float = 1f) {
        error = initial
        compose.setContent {
            StratoTheme {
                val density = Density(LocalDensity.current.density, fontScale)
                if (onScreen) CompositionLocalProvider(LocalDensity provides density) {
                    SettingsScreen(
                        settings = AppSettings(),
                        isAuthBusy = false,
                        updateState = UpdateState(),
                        onSignIn = { _, _, _ -> },
                        onRefreshToken = {},
                        onSignOut = {},
                        onToggleScreenshotPrompt = {},
                        onSelectThemeMode = {},
                        onToggleAutoUpdateCheck = {},
                        onCheckUpdatesNow = {},
                        signInError = error,
                        onClearSignInError = { clears++ }
                    )
                }
            }
        }
        compose.onNode(hasScrollToNodeAction())
            .performScrollToNode(hasTestTag("settings_sign_in_button"))
    }

    private val inError = SemanticsMatcher.keyIsDefined(SemanticsProperties.Error)
    private val notInError = SemanticsMatcher.keyNotDefined(SemanticsProperties.Error)

    private fun assertFields(matcher: SemanticsMatcher) {
        compose.onNodeWithTag("settings_email_input").assert(matcher)
        compose.onNodeWithTag("settings_password_input").assert(matcher)
    }

    /** Signs in through the real client, with [status] and [body] as Supabase's answer. */
    private fun failureFrom(status: Int, body: String, url: String = "https://test.supabase.co"): Throwable {
        val context: Context = ApplicationProvider.getApplicationContext()
        val session = SecureSessionStore(context.getSharedPreferences("sign_in", Context.MODE_PRIVATE))
        val settings = SettingsDataStore(context, session, url, "sb_publishable_test")
        val server = OkHttpClient.Builder().addInterceptor { chain ->
            Response.Builder()
                .request(chain.request())
                .protocol(Protocol.HTTP_1_1)
                .code(status)
                .message("test")
                .body(body.toResponseBody("application/json".toMediaType()))
                .build()
        }.build()
        val client = SupabaseClient(settings, Moshi.Builder().build(), server)
        return runBlocking {
            runCatching { client.signInWithPassword("a@b.c", "secret") }.exceptionOrNull()!!
        }
    }

    @Test
    fun `connection failures are network errors`() {
        assertEquals(SignInError.NETWORK, signInErrorFor(UnknownHostException("Unable to resolve host")))
        assertEquals(SignInError.NETWORK, signInErrorFor(SocketTimeoutException("timeout")))
        assertEquals(SignInError.NETWORK, signInErrorFor(IOException("reset")))
    }

    @Test
    fun `supabase answers map by code and status`() {
        fun map(status: Int, code: String? = null, message: String = "x") =
            signInErrorFor(SupabaseApiException(message, status, code))

        assertEquals(SignInError.CREDENTIALS, map(400, "invalid_credentials"))
        assertEquals(SignInError.CREDENTIALS, map(400, message = "Invalid login credentials"))
        assertEquals(SignInError.EMAIL_NOT_CONFIRMED, map(400, "email_not_confirmed"))
        assertEquals(SignInError.EMAIL_NOT_CONFIRMED, map(400, message = "Email not confirmed"))
        assertEquals(SignInError.RATE_LIMITED, map(429))
        assertEquals(SignInError.RATE_LIMITED, map(429, "over_request_rate_limit"))
        assertEquals(SignInError.UNKNOWN, map(400, "validation_failed", "Invalid login credentials"))
        assertEquals(SignInError.UNKNOWN, map(500))
        assertEquals(SignInError.UNKNOWN, map(503))
        assertEquals(SignInError.UNKNOWN, map(-1))
        assertEquals(SignInError.UNKNOWN, signInErrorFor(IllegalStateException("boom")))
    }

    @Test
    fun `real error bodies are read by the client`() {
        assertEquals(
            SignInError.CREDENTIALS,
            signInErrorFor(
                failureFrom(400, """{"code":400,"error_code":"invalid_credentials","msg":"Invalid login credentials"}""")
            )
        )
        assertEquals(
            SignInError.CREDENTIALS,
            signInErrorFor(
                failureFrom(400, """{"error":"invalid_grant","error_description":"Invalid login credentials"}""")
            )
        )
        assertEquals(
            SignInError.EMAIL_NOT_CONFIRMED,
            signInErrorFor(failureFrom(400, """{"error_code":"email_not_confirmed","msg":"Email not confirmed"}"""))
        )
    }

    @Test
    fun `a broken build is told apart from an empty answer`() {
        assertEquals(SignInError.APP_SETUP, signInErrorFor(failureFrom(200, "{}", url = "")))
        assertEquals(SignInError.APP_SETUP, signInErrorFor(failureFrom(200, "{}", url = "not a url")))
        assertEquals(SignInError.APP_SETUP, signInErrorFor(failureFrom(200, "{}", url = "http://a.example")))
        val empty = failureFrom(200, "null")
        assertTrue(empty is SupabaseApiException)
        assertEquals(SignInError.UNKNOWN, signInErrorFor(empty))
    }

    @Test
    fun `network error is shown in the card and leaves the fields alone`() {
        show(SignInError.NETWORK)
        compose.onNodeWithTag("settings_sign_in_error")
            .assertIsDisplayed()
            .assertTextEquals("Can't reach Strato. Check your connection and try again.")
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Assertive))
        compose.onNode(hasText("Unable to resolve host", substring = true)).assertDoesNotExist()
        assertFields(notInError)
    }

    @Test
    fun `wrong credentials mark both fields`() {
        show(SignInError.CREDENTIALS)
        compose.onNodeWithTag("settings_sign_in_error")
            .assertTextEquals("Email or password is incorrect.")
        assertFields(inError)
    }

    @Test
    fun `typing in either field clears the error`() {
        show(SignInError.CREDENTIALS)
        compose.onNodeWithTag("settings_email_input").performTextInput("a")
        compose.runOnIdle { assertEquals(1, clears) }
        compose.onNodeWithTag("settings_password_input").performTextInput("b")
        compose.runOnIdle { assertEquals(2, clears) }
    }

    @Test
    fun `leaving the screen clears the error`() {
        show(SignInError.NETWORK)
        compose.runOnIdle { onScreen = false }
        compose.runOnIdle { assertEquals(1, clears) }
    }

    @Test
    fun `nothing is shown without an error`() {
        show(null)
        compose.onNodeWithTag("settings_sign_in_error").assertDoesNotExist()
        assertFields(notInError)
    }

    @Test
    fun `sign in button is 48dp at normal text size`() {
        show(null)
        compose.onNodeWithTag("settings_sign_in_button").assertHeightIsEqualTo(48.dp)
    }

    @Test
    fun `sign in label is not clipped at 200 percent text`() {
        show(null, fontScale = 2f)
        val layouts = mutableListOf<TextLayoutResult>()
        val label = hasText("Sign In") and hasAnyAncestor(hasTestTag("settings_sign_in_button"))
        compose.onNode(label, useUnmergedTree = true)
            .performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
        // Height only: text widths are not real under Robolectric.
        assertFalse(layouts.single().didOverflowHeight)
    }
}
