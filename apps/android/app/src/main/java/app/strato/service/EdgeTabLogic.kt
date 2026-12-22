package app.strato.service

import androidx.compose.ui.unit.IntRect
import kotlin.math.abs
import kotlin.math.hypot

/*
 * The edge tab's gesture and placement rules, free of Android views so they can be unit tested.
 * Lengths are in pixels. "Left" is the physical left edge of the screen, in RTL too.
 */

enum class DragAxis { UNDECIDED, VERTICAL, HORIZONTAL }

/** The first movement past [touchSlop] decides the axis; the caller keeps it for the whole gesture. */
fun dragAxis(dx: Float, dy: Float, touchSlop: Float): DragAxis = when {
    hypot(dx, dy) <= touchSlop -> DragAxis.UNDECIDED
    abs(dy) > abs(dx) -> DragAxis.VERTICAL
    else -> DragAxis.HORIZONTAL
}

/** How far a horizontal movement leads away from the docked edge. Negative towards it. */
fun inwardDistance(dx: Float, onLeftEdge: Boolean): Float = if (onLeftEdge) dx else -dx

fun opensSaveButton(inward: Float, threshold: Float): Boolean = inward >= threshold

/** Width of the tab while it stretches with the finger. */
fun stretchedTabWidth(inward: Float, restWidth: Float, maxWidth: Float): Float =
    (restWidth + inward).coerceIn(restWidth, maxWidth)

/** Past the maximum stretch the whole tab leaves the edge and follows the finger. */
fun detachedOffset(inward: Float, restWidth: Float, maxWidth: Float): Float =
    (restWidth + inward - maxWidth).coerceAtLeast(0f)

/** The edge to dock on when a horizontal drag is released: it changes once the finger is past the middle. */
fun dockOnLeftAfterDrag(fingerX: Float, screenWidth: Int, onLeftEdge: Boolean): Boolean {
    val middle = screenWidth / 2f
    return if (onLeftEdge) fingerX <= middle else fingerX < middle
}

/** Keeps the tab's window between the status bar and the bottom of the usable screen. */
fun clampTabY(y: Int, screenHeight: Int, topInset: Int, bottomInset: Int, tabHeight: Int): Int =
    y.coerceIn(topInset, (screenHeight - bottomInset - tabHeight).coerceAtLeast(topInset))

/**
 * The part of the overlay, in its own coordinates, where the system back gesture is turned off:
 * the resting touch area only, even while the window is wider during a slide.
 */
fun gestureExclusionRect(
    viewWidth: Int,
    viewHeight: Int,
    onLeftEdge: Boolean,
    touchWidth: Int,
    touchHeight: Int
): IntRect {
    val width = touchWidth.coerceAtMost(viewWidth)
    val height = touchHeight.coerceAtMost(viewHeight)
    val left = if (onLeftEdge) 0 else viewWidth - width
    val top = (viewHeight - height) / 2
    return IntRect(left, top, left + width, top + height)
}
