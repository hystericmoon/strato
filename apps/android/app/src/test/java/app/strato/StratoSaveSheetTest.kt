package app.strato

import androidx.compose.material3.ColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import app.strato.data.find.IndexedItem
import app.strato.data.find.parseSearch
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.MAX_NOTE_LENGTH
import app.strato.data.local.normalizeNote
import app.strato.data.remote.CreateItemRequest
import app.strato.data.remote.SupabaseItemDto
import app.strato.ui.theme.StratoDarkColors
import app.strato.ui.toFindItem
import app.strato.ui.theme.StratoLightColors
import com.squareup.moshi.Moshi
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StratoSaveSheetTest {

    private val moshi = Moshi.Builder().build()

    @Test
    fun `note is trimmed blank is null and capped`() {
        assertEquals("why", normalizeNote("  why \n"))
        assertNull(normalizeNote("   "))
        assertNull(normalizeNote(null))
        assertEquals(MAX_NOTE_LENGTH, normalizeNote("a".repeat(2500))!!.length)
        // Never half an emoji.
        assertEquals("a".repeat(1999), normalizeNote("a".repeat(1999) + "\uD83D\uDE00"))
    }

    @Test
    fun `note round trips through the insert payload and pulled rows`() {
        val json = moshi.adapter(CreateItemRequest::class.java)
            .toJson(CreateItemRequest(id = "i", userId = "u", type = "link", note = "for the \"hero\""))
        assertEquals("for the \"hero\"", moshi.adapter(SupabaseItemDto::class.java).fromJson(json)!!.note)

        val without = moshi.adapter(CreateItemRequest::class.java)
            .toJson(CreateItemRequest(id = "i", userId = "u", type = "link"))
        assertFalse("a null note must be omitted", without.contains("\"note\""))
        assertNull(moshi.adapter(SupabaseItemDto::class.java).fromJson("""{"id":"i","note":null}""")!!.note)
    }

    @Test
    fun `library search matches the note`() {
        val item = IndexedItem(CaptureItemEntity(title = "example.com", note = "Grid spacing idea").toFindItem())
        assertTrue(item.score(parseSearch("spacing")) > 0)
        assertTrue(item.score(parseSearch("example")) > 0)
        assertTrue(item.score(parseSearch("")) > 0)
        assertEquals(0.0, item.score(parseSearch("typography")), 0.0)
    }

    @Test
    fun `text pairs reach 4_5 and outlines reach 3 in both themes`() {
        for ((name, c) in listOf("light" to StratoLightColors, "dark" to StratoDarkColors)) {
            for ((pair, fg, bg) in textPairs(c)) {
                assertTrue("$name $pair ${ratio(fg, bg)}", ratio(fg, bg) >= 4.5f)
            }
            for (bg in listOf(c.background, c.surface, c.surfaceContainerLow, c.surfaceContainerHigh)) {
                assertTrue("$name outline ${ratio(c.outline, bg)}", ratio(c.outline, bg) >= 3f)
            }
        }
    }

    private fun textPairs(c: ColorScheme) = listOf(
        Triple("onPrimary", c.onPrimary, c.primary),
        Triple("onPrimaryContainer", c.onPrimaryContainer, c.primaryContainer),
        Triple("onSecondary", c.onSecondary, c.secondary),
        Triple("onSecondaryContainer", c.onSecondaryContainer, c.secondaryContainer),
        Triple("onTertiary", c.onTertiary, c.tertiary),
        Triple("onTertiaryContainer", c.onTertiaryContainer, c.tertiaryContainer),
        Triple("onBackground", c.onBackground, c.background),
        Triple("onSurface", c.onSurface, c.surface),
        Triple("onSurfaceVariant", c.onSurfaceVariant, c.surfaceVariant),
        Triple("onSurfaceVariant/surface", c.onSurfaceVariant, c.surface),
        Triple("onSurfaceVariant/high", c.onSurfaceVariant, c.surfaceContainerHighest),
        Triple("onSurface/high", c.onSurface, c.surfaceContainerHighest),
        Triple("primary text", c.primary, c.surface),
        Triple("tertiary text", c.tertiary, c.surface),
        Triple("error text", c.error, c.surface),
        Triple("onError", c.onError, c.error),
        Triple("onErrorContainer", c.onErrorContainer, c.errorContainer),
        Triple("inverseOnSurface", c.inverseOnSurface, c.inverseSurface),
        Triple("inversePrimary", c.inversePrimary, c.inverseSurface),
        Triple("onPrimaryFixed", c.onPrimaryFixed, c.primaryFixed),
        Triple("onPrimaryFixedVariant", c.onPrimaryFixedVariant, c.primaryFixedDim)
    )

    private fun ratio(a: Color, b: Color): Float {
        val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
        return (hi + 0.05f) / (lo + 0.05f)
    }
}
