package app.strato

import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import androidx.test.core.app.ApplicationProvider
import app.strato.service.FloatingBubbleService
import java.time.Duration
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSettings
import org.robolectric.shadows.ShadowWindowManagerImpl
import org.robolectric.shadow.api.Shadow

/** Drives the real overlay window with touch events. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = TestStratoApp::class, qualifiers = "w412dp-h915dp-xxhdpi")
class StratoEdgeTabServiceTest {

    private val app = ApplicationProvider.getApplicationContext<TestStratoApp>()
    private lateinit var service: ServiceController<FloatingBubbleService>
    private lateinit var root: View

    @Before
    fun start() {
        ShadowSettings.setCanDrawOverlays(true)
        service = Robolectric.buildService(FloatingBubbleService::class.java).create()
        idle()
        val windows = Shadow.extract<ShadowWindowManagerImpl>(app.getSystemService(WindowManager::class.java))
        root = windows.views.single()
    }

    @After
    fun stop() {
        service.destroy()
        runBlocking {
            app.container.settingsDataStore.setBubbleOnLeftEdge(false)
            app.container.settingsDataStore.setBubbleYOffset(320)
        }
    }

    private fun idle() {
        repeat(5) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(60))
            Thread.sleep(20)
        }
    }

    private val params get() = root.layoutParams as WindowManager.LayoutParams

    /** A touch in screen coordinates; the window is docked, so its left edge follows from its width. */
    private fun touch(vararg points: Pair<Float, Float>) {
        val downTime = SystemClock.uptimeMillis()
        fun send(action: Int, point: Pair<Float, Float>, windowLeft: Float, windowTop: Float) {
            val event = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), action, point.first, point.second, 0)
            event.offsetLocation(-windowLeft, -windowTop)
            root.dispatchTouchEvent(event)
            event.recycle()
        }
        val left = if (params.gravity and Gravity.HORIZONTAL_GRAVITY_MASK == Gravity.LEFT) 0f
        else root.resources.displayMetrics.widthPixels - root.width.toFloat()
        val top = params.y.toFloat()
        send(MotionEvent.ACTION_DOWN, points.first(), left, top)
        points.drop(1).forEach { send(MotionEvent.ACTION_MOVE, it, left, top) }
        send(MotionEvent.ACTION_UP, points.last(), left, top)
        idle()
    }

    private val screenWidth get() = app.resources.displayMetrics.widthPixels.toFloat()
    private val density get() = app.resources.displayMetrics.density
    private fun dp(value: Int) = (value * density).toInt()
    private val isTab get() = root.width == dp(28)

    private fun restingPoint(x: Float = screenWidth - 5f) = x to params.y + root.height / 2f

    @Test
    fun `resting window is the small touch area with gesture exclusion`() {
        assertEquals(dp(28), root.width)
        assertEquals(dp(72), root.height)
        assertEquals(Gravity.RIGHT, params.gravity and Gravity.HORIZONTAL_GRAVITY_MASK)
        assertEquals(listOf(android.graphics.Rect(0, 0, dp(28), dp(72))), root.systemGestureExclusionRects)
    }

    @Test
    fun `tap opens the button, which watches outside touches and times out`() {
        touch(restingPoint())
        assertTrue(root.width > dp(56))
        assertTrue(params.flags and WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH != 0)
        assertTrue(params.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE != 0)
        assertTrue(root.systemGestureExclusionRects.isEmpty())

        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(6))
        idle()
        assertTrue(isTab)
    }

    @Test
    fun `a touch outside closes the button`() {
        touch(restingPoint())
        val outside = MotionEvent.obtain(0, 0, MotionEvent.ACTION_OUTSIDE, 0f, 0f, 0)
        root.dispatchTouchEvent(outside)
        idle()
        assertTrue(isTab)
    }

    @Test
    fun `with touch exploration on the button stays open`() {
        shadowOf(app.getSystemService(AccessibilityManager::class.java)).setTouchExplorationEnabled(true)
        touch(restingPoint())
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(30))
        idle()
        assertTrue(!isTab)
    }

    @Test
    fun `a slide inward opens the button and a short one springs back`() {
        val start = restingPoint()
        touch(start, start.first - dp(20) to start.second)
        assertTrue(isTab)

        touch(start, start.first - dp(20) to start.second, start.first - dp(40) to start.second)
        assertTrue(!isTab)
    }

    @Test
    fun `a slide past the middle docks on the other edge and back`() {
        val start = restingPoint()
        touch(start, screenWidth / 3 to start.second)
        assertEquals(Gravity.LEFT, params.gravity and Gravity.HORIZONTAL_GRAVITY_MASK)
        assertEquals(0, params.x)
        assertTrue(isTab)
        assertTrue(runBlocking { app.container.settingsDataStore.currentSettings().bubbleOnLeftEdge })

        val left = restingPoint(5f)
        touch(left, screenWidth * 2 / 3 to left.second)
        assertEquals(Gravity.RIGHT, params.gravity and Gravity.HORIZONTAL_GRAVITY_MASK)
    }

    @Test
    fun `a vertical drag moves the tab, is saved and stops at the screen edges`() {
        val y = params.y
        val start = restingPoint()
        touch(start, start.first to start.second + 100f, start.first to start.second + 200f)
        assertEquals(y + 200, params.y)
        assertTrue(isTab)
        assertEquals(y + 200, runBlocking { app.container.settingsDataStore.currentSettings().bubbleYOffset })

        val again = restingPoint()
        touch(again, again.first to 99_999f)
        val screenHeight = app.resources.displayMetrics.heightPixels
        assertTrue(params.y + dp(72) <= screenHeight)
    }

    @Test
    fun `changing the side in settings moves the running tab`() {
        runBlocking { app.container.settingsDataStore.setBubbleOnLeftEdge(true) }
        idle()
        assertEquals(Gravity.LEFT, params.gravity and Gravity.HORIZONTAL_GRAVITY_MASK)
    }
}
