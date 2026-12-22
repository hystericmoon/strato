package app.strato

import android.content.Intent
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.MAX_TITLE_LENGTH
import app.strato.data.repository.VaultRepository
import app.strato.share.ShareCaptureActivity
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
class StratoTitleTest {

    @get:Rule
    val compose = createEmptyComposeRule()

    private val app get() = ApplicationProvider.getApplicationContext<StratoApp>()

    private fun save(title: String?) = runBlocking {
        app.container.vaultRepository
            .enqueueCapture(rawTextOrUrl = "https://www.example.com/a", title = title)
            .getOrThrow()
    }

    @Test
    fun `typed title is kept and survives the page scrape`() {
        val item = save("  My grid reference ")
        assertEquals("My grid reference", item.title)
        assertFalse(item.titleIsAuto)
        assertEquals("My grid reference", VaultRepository.titleAfterScrape(item, "Page title"))
    }

    @Test
    fun `blank title falls back to auto and takes the page title`() {
        val item = save("   ")
        assertEquals("example.com", item.title)
        assertTrue(item.titleIsAuto)
        assertEquals("Page title", VaultRepository.titleAfterScrape(item, " Page title "))
        assertEquals("example.com", VaultRepository.titleAfterScrape(item, " "))
        assertEquals(
            MAX_TITLE_LENGTH,
            VaultRepository.titleAfterScrape(CaptureItemEntity(titleIsAuto = true), "a".repeat(900))!!.length
        )
    }

    private fun sharedTitleField(expected: String, extras: Intent.() -> Unit) {
        val intent = Intent(app, ShareCaptureActivity::class.java).apply {
            action = Intent.ACTION_SEND
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "https://example.com/post")
            extras()
        }
        ActivityScenario.launch<ShareCaptureActivity>(intent).use {
            compose.onNodeWithTag("capture_title_input").assertTextContains(expected)
        }
    }

    @Test
    fun `shared subject prefills the title`() =
        sharedTitleField("A good read") { putExtra(Intent.EXTRA_SUBJECT, " A good read ") }

    @Test
    fun `a url or repeated text does not prefill the title`() =
        sharedTitleField("") {
            putExtra(Intent.EXTRA_SUBJECT, "https://example.com/other")
            putExtra(Intent.EXTRA_TITLE, "https://example.com/post")
        }
}
