package app.strato.service

import android.annotation.SuppressLint
import android.content.Context
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.widget.FrameLayout

/**
 * Root view of the overlay window. Taps go to the Compose content as usual; a movement past the
 * touch slop is taken over as a drag. It measures in raw screen coordinates because the window
 * itself moves and resizes under the finger.
 */
@SuppressLint("ViewConstructor")
class EdgeTabTouchLayout(context: Context, private val listener: Listener) : FrameLayout(context) {

    interface Listener {
        /** False while there is nothing to drag (the save button or the save sheet is showing). */
        fun canDrag(): Boolean
        fun onDrag(axis: DragAxis, dx: Float, dy: Float, fingerX: Float)
        fun onDragEnd(axis: DragAxis, dx: Float, dy: Float, fingerX: Float, cancelled: Boolean)
        fun onTouchStart()
        fun onTouchEnd()
        fun onOutsideTouch()

        /** Returns true if the back key was used. */
        fun onBack(): Boolean
    }

    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop.toFloat()
    private var downX = 0f
    private var downY = 0f
    private var tracking = false
    private var axis = DragAxis.UNDECIDED

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP && listener.onBack()) {
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_OUTSIDE -> {
                listener.onOutsideTouch()
                return true
            }
            MotionEvent.ACTION_DOWN -> listener.onTouchStart()
        }
        val handled = super.dispatchTouchEvent(event)
        if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
            listener.onTouchEnd()
        }
        return handled
    }

    override fun onInterceptTouchEvent(event: MotionEvent): Boolean = track(event)

    @SuppressLint("ClickableViewAccessibility") // Clicks and accessibility actions live in the Compose content.
    override fun onTouchEvent(event: MotionEvent): Boolean {
        track(event)
        return true
    }

    /** Returns true once the gesture is a drag. */
    private fun track(event: MotionEvent): Boolean {
        val dx = event.rawX - downX
        val dy = event.rawY - downY
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = event.rawX
                downY = event.rawY
                axis = DragAxis.UNDECIDED
                tracking = listener.canDrag()
            }
            MotionEvent.ACTION_MOVE -> if (tracking) {
                if (axis == DragAxis.UNDECIDED) axis = dragAxis(dx, dy, touchSlop)
                if (axis != DragAxis.UNDECIDED) listener.onDrag(axis, dx, dy, event.rawX)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                val dragged = tracking && axis != DragAxis.UNDECIDED
                if (dragged) {
                    listener.onDragEnd(axis, dx, dy, event.rawX, event.actionMasked == MotionEvent.ACTION_CANCEL)
                }
                tracking = false
                return dragged
            }
        }
        return tracking && axis != DragAxis.UNDECIDED
    }
}
