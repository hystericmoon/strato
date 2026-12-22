package app.strato

import androidx.compose.ui.unit.IntRect
import app.strato.service.DragAxis
import app.strato.service.clampTabY
import app.strato.service.detachedOffset
import app.strato.service.dockOnLeftAfterDrag
import app.strato.service.dragAxis
import app.strato.service.gestureExclusionRect
import app.strato.service.inwardDistance
import app.strato.service.opensSaveButton
import app.strato.service.stretchedTabWidth
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StratoEdgeTabLogicTest {

    @Test
    fun `axis stays undecided inside the touch slop and then follows the larger movement`() {
        assertEquals(DragAxis.UNDECIDED, dragAxis(5f, 5f, 8f))
        assertEquals(DragAxis.VERTICAL, dragAxis(4f, -12f, 8f))
        assertEquals(DragAxis.HORIZONTAL, dragAxis(-12f, 4f, 8f))
        assertEquals(DragAxis.HORIZONTAL, dragAxis(12f, 12f, 8f))
    }

    @Test
    fun `inward is away from the docked edge on both sides`() {
        assertEquals(30f, inwardDistance(-30f, onLeftEdge = false))
        assertEquals(30f, inwardDistance(30f, onLeftEdge = true))
        assertEquals(-30f, inwardDistance(30f, onLeftEdge = false))
        assertEquals(-30f, inwardDistance(-30f, onLeftEdge = true))
    }

    @Test
    fun `the button opens from the threshold on`() {
        assertFalse(opensSaveButton(27.9f, 28f))
        assertTrue(opensSaveButton(28f, 28f))
        assertFalse(opensSaveButton(-80f, 28f))
    }

    @Test
    fun `the tab stretches up to the cap and then detaches`() {
        assertEquals(8f, stretchedTabWidth(-40f, 8f, 60f))
        assertEquals(38f, stretchedTabWidth(30f, 8f, 60f))
        assertEquals(60f, stretchedTabWidth(200f, 8f, 60f))
        assertEquals(0f, detachedOffset(52f, 8f, 60f))
        assertEquals(148f, detachedOffset(200f, 8f, 60f))
    }

    @Test
    fun `the right tab docks left only once the finger is past the middle`() {
        assertFalse(dockOnLeftAfterDrag(540f, 1080, onLeftEdge = false))
        assertTrue(dockOnLeftAfterDrag(539f, 1080, onLeftEdge = false))
        assertFalse(dockOnLeftAfterDrag(1000f, 1080, onLeftEdge = false))
    }

    @Test
    fun `the left tab docks right only once the finger is past the middle`() {
        assertTrue(dockOnLeftAfterDrag(540f, 1080, onLeftEdge = true))
        assertFalse(dockOnLeftAfterDrag(541f, 1080, onLeftEdge = true))
        assertTrue(dockOnLeftAfterDrag(80f, 1080, onLeftEdge = true))
    }

    @Test
    fun `the tab stays between the status bar and the bottom inset`() {
        assertEquals(100, clampTabY(0, 2400, 100, 130, 216))
        assertEquals(2054, clampTabY(9999, 2400, 100, 130, 216))
        assertEquals(700, clampTabY(700, 2400, 100, 130, 216))
        // Landscape after a low position in portrait.
        assertEquals(864, clampTabY(2054, 1080, 100, 0, 216))
        // Never an empty range, however small the window.
        assertEquals(100, clampTabY(500, 200, 100, 0, 216))
    }

    @Test
    fun `gesture exclusion covers the resting touch area against the docked edge`() {
        assertEquals(IntRect(0, 0, 84, 216), gestureExclusionRect(84, 216, false, 84, 216))
        assertEquals(IntRect(102, 0, 186, 216), gestureExclusionRect(186, 216, false, 84, 216))
        assertEquals(IntRect(0, 0, 84, 216), gestureExclusionRect(186, 216, true, 84, 216))
    }
}
