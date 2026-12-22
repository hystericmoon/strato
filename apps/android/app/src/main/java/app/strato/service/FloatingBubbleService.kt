package app.strato.service

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.graphics.Point
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.setViewTreeOnBackPressedDispatcherOwner
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import app.strato.MainActivity
import app.strato.R
import app.strato.StratoApp
import app.strato.data.util.ClipboardInspector
import app.strato.data.util.ClipboardPayload
import app.strato.ui.components.CaptureCardContent
import app.strato.ui.theme.StratoTheme
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * Foreground Service hosting the edge tab via WindowManager (TYPE_APPLICATION_OVERLAY). The tab
 * opens into a Save button, which opens the shared save sheet with an explicit Paste button, image
 * preview, a collection menu and tag input. It can also offer a freshly taken screenshot.
 */
class FloatingBubbleService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var windowManager: WindowManager
    private lateinit var overlayLifecycleOwner: OverlayLifecycleOwner
    private lateinit var layoutParams: WindowManager.LayoutParams
    private var overlayView: EdgeTabTouchLayout? = null
    private var overlayComposeView: ComposeView? = null
    private var screenshotObserver: ScreenshotObserver? = null

    /** The user's chosen height. The window shows it clamped to the current screen. */
    private var preferredY: Int = 320
    private var dragStartY = 0
    private var dragging = false
    private var onLeftEdge by mutableStateOf(false)
    private var isButtonOpen by mutableStateOf(false)
    private var stretchWidth by mutableStateOf<Dp?>(null)
    private var defaultFitInsetsSides = 0
    private val closeButtonRunnable = Runnable { closeSaveButton() }

    private var isExpanded by mutableStateOf(false)

    /** Closes the save sheet. Anything open inside the sheet registers later, so it closes first. */
    private val sheetBackCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = collapseCaptureCard()
    }
    private var draftTextOrUrl by mutableStateOf("")
    private var draftImageUri by mutableStateOf<Uri?>(null)
    private var draftCollectionId by mutableStateOf<String?>(null)
    private var draftTitle by mutableStateOf("")
    private var draftTags by mutableStateOf("")
    private var draftNote by mutableStateOf("")
    private var isSaving by mutableStateOf(false)
    private var saveError by mutableStateOf<String?>(null)
    private var pendingScreenshotUri by mutableStateOf<Uri?>(null)

    private val appContainer
        get() = (application as StratoApp).container

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        // startForegroundService() obliges us to call startForeground() within ~5s on every
        // path, including the ones that immediately stop the service. Do it first.
        createNotificationChannel()
        try {
            startForegroundSafely()
        } catch (e: Exception) {
            // e.g. ForegroundServiceStartNotAllowedException when started from the background.
            stopSelf()
            return
        }

        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return
        }

        isRunningFlow.value = true
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        overlayLifecycleOwner = OverlayLifecycleOwner().apply { performCreate() }
        overlayLifecycleOwner.onBackPressedDispatcher.addCallback(sheetBackCallback)

        setupOverlayWindow()
        observeTabPosition()
        observeSettingsForScreenshots()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            // onCreate() already called startForeground(), so stopping here is safe.
            serviceScope.launch {
                appContainer.settingsDataStore.setBubbleEnabled(false)
                stopSelf()
            }
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onDestroy() {
        isRunningFlow.value = false
        screenshotObserver?.stop()
        overlayView?.let { view ->
            view.removeCallbacks(closeButtonRunnable)
            runCatching { windowManager.removeView(view) }
        }
        overlayView = null
        overlayComposeView = null
        if (::overlayLifecycleOwner.isInitialized) {
            overlayLifecycleOwner.performDestroy()
        }
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // Rotation changes the screen height, so the tab is clamped again.
        if (overlayView != null && !isExpanded) placeCollapsedWindow()
    }

    private fun startForegroundSafely() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun observeSettingsForScreenshots() {
        screenshotObserver = ScreenshotObserver(this) { uri ->
            pendingScreenshotUri = uri
        }
        serviceScope.launch {
            appContainer.settingsDataStore.settingsFlow.collectLatest { settings ->
                if (settings.screenshotAutoPromptEnabled &&
                    ScreenshotObserver.hasMediaReadPermission(this@FloatingBubbleService)
                ) {
                    screenshotObserver?.start()
                } else {
                    screenshotObserver?.stop()
                    pendingScreenshotUri = null
                }
            }
        }
    }

    private fun setupOverlayWindow() {
        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        layoutParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            collapsedFlags(),
            PixelFormat.TRANSLUCENT
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            defaultFitInsetsSides = layoutParams.fitInsetsSides
        }

        val containerView = EdgeTabTouchLayout(this, touchListener).apply {
            setViewTreeLifecycleOwner(overlayLifecycleOwner)
            setViewTreeViewModelStoreOwner(overlayLifecycleOwner)
            setViewTreeSavedStateRegistryOwner(overlayLifecycleOwner)
            setViewTreeOnBackPressedDispatcherOwner(overlayLifecycleOwner)
            addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> updateGestureExclusion() }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                // Android 16 no longer sends the back key to apps that target it.
                addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
                    override fun onViewAttachedToWindow(v: View) {
                        v.findOnBackInvokedDispatcher()?.let {
                            overlayLifecycleOwner.onBackPressedDispatcher.setOnBackInvokedDispatcher(it)
                        }
                    }

                    override fun onViewDetachedFromWindow(v: View) = Unit
                })
            }
        }

        val composeView = ComposeView(this).apply {
            setViewTreeLifecycleOwner(overlayLifecycleOwner)
            setViewTreeViewModelStoreOwner(overlayLifecycleOwner)
            setViewTreeSavedStateRegistryOwner(overlayLifecycleOwner)
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnDetachedFromWindow)
            setContent {
                val settings by appContainer.settingsDataStore.settingsFlow.collectAsState(
                    initial = app.strato.data.prefs.AppSettings()
                )
                val collections by appContainer.vaultRepository.collectionsFlow.collectAsState(
                    initial = emptyList()
                )
                val pendingCount by appContainer.vaultRepository.pendingCountFlow.collectAsState(
                    initial = 0
                )

                StratoTheme(
                    themeMode = settings.themeMode
                ) {
                    if (!isExpanded && !isButtonOpen) {
                        EdgeTab(
                            pendingSyncCount = pendingCount,
                            hasReadyScreenshot = pendingScreenshotUri != null,
                            onLeftEdge = onLeftEdge,
                            stretchWidth = stretchWidth,
                            onOpen = { openSaveButton() },
                            onMoveUp = { moveTabBy(-EdgeTabSize.moveStep.toPx()) },
                            onMoveDown = { moveTabBy(EdgeTabSize.moveStep.toPx()) },
                            onMoveToOtherEdge = { dockOn(left = !onLeftEdge) }
                        )
                    } else if (!isExpanded) {
                        EdgeSaveButton(
                            pendingSyncCount = pendingCount,
                            hasReadyScreenshot = pendingScreenshotUri != null,
                            onLeftEdge = onLeftEdge,
                            onSave = { openCaptureCard(usePendingScreenshot = pendingScreenshotUri != null) },
                            onDismissScreenshot = { pendingScreenshotUri = null }
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.44f))
                                .clickable(
                                    indication = null,
                                    interactionSource = remember { MutableInteractionSource() }
                                ) { collapseCaptureCard() }
                                .statusBarsPadding()
                                .navigationBarsPadding()
                                .imePadding()
                                .padding(horizontal = 12.dp, vertical = 12.dp),
                            contentAlignment = Alignment.BottomCenter
                        ) {
                            Box(
                                modifier = Modifier
                                    .widthIn(max = 500.dp)
                                    .fillMaxWidth()
                                    .verticalScroll(rememberScrollState())
                                    .clickable(
                                        indication = null,
                                        interactionSource = remember { MutableInteractionSource() }
                                    ) { /* consume taps inside card */ }
                            ) {
                                CaptureCardContent(
                                    title = draftTitle,
                                    onTitleChange = { draftTitle = it },
                                    note = draftNote,
                                    onNoteChange = { draftNote = it },
                                    textOrUrl = draftTextOrUrl,
                                    onTextOrUrlChange = {
                                        draftTextOrUrl = it
                                        saveError = null
                                    },
                                    imageUri = draftImageUri,
                                    onClearImage = {
                                        draftImageUri = null
                                        pendingScreenshotUri = null
                                    },
                                    collections = collections,
                                    selectedCollectionId = draftCollectionId,
                                    onSelectCollection = { draftCollectionId = it },
                                    tagsText = draftTags,
                                    onTagsTextChange = { draftTags = it },
                                    isSaving = isSaving,
                                    errorMessage = saveError,
                                    onPasteClick = { applyClipboardToDraft(explicitPaste = true) },
                                    onSaveClick = { submitCapture() },
                                    onDismiss = { collapseCaptureCard() }
                                )
                            }
                        }
                    }
                }
            }
        }

        containerView.addView(
            composeView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            )
        )
        overlayComposeView = composeView
        overlayView = containerView
        placeCollapsedWindow(update = false)
        windowManager.addView(containerView, layoutParams)
    }

    private val touchListener = object : EdgeTabTouchLayout.Listener {
        override fun canDrag(): Boolean = !isExpanded && !isButtonOpen

        override fun onDrag(axis: DragAxis, dx: Float, dy: Float, fingerX: Float) {
            if (!dragging) {
                dragging = true
                dragStartY = layoutParams.y
            }
            if (axis == DragAxis.VERTICAL) {
                layoutParams.y = clampY(dragStartY + dy.roundToInt())
            } else {
                val inward = inwardDistance(dx, onLeftEdge)
                val rest = restWidth().toPx()
                val max = EdgeTabSize.maxStretch.toPx()
                stretchWidth = (stretchedTabWidth(inward, rest, max) / resources.displayMetrics.density).dp
                layoutParams.x = detachedOffset(inward, rest, max).roundToInt()
            }
            updateWindow()
        }

        override fun onDragEnd(axis: DragAxis, dx: Float, dy: Float, fingerX: Float, cancelled: Boolean) {
            dragging = false
            if (axis == DragAxis.VERTICAL) {
                saveTabY(layoutParams.y)
                return
            }
            stretchWidth = null
            layoutParams.x = 0
            if (!cancelled) {
                val left = dockOnLeftAfterDrag(fingerX, screenBounds().width, onLeftEdge)
                if (left != onLeftEdge) {
                    dockOn(left)
                } else if (opensSaveButton(inwardDistance(dx, onLeftEdge), EdgeTabSize.openThreshold.toPx())) {
                    openSaveButton()
                }
            }
            updateWindow()
        }

        override fun onTouchStart() {
            overlayView?.removeCallbacks(closeButtonRunnable)
        }

        override fun onTouchEnd() = scheduleButtonClose()

        override fun onOutsideTouch() {
            if (isExpanded) collapseCaptureCard() else if (isButtonOpen) closeSaveButton()
        }

        override fun onBack(): Boolean {
            val dispatcher = overlayLifecycleOwner.onBackPressedDispatcher
            if (!dispatcher.hasEnabledCallbacks()) return false
            dispatcher.onBackPressed()
            return true
        }
    }

    private fun observeTabPosition() {
        serviceScope.launch {
            appContainer.settingsDataStore.settingsFlow
                .map { it.bubbleOnLeftEdge to it.bubbleYOffset }
                .distinctUntilChanged()
                .collect { (left, y) ->
                    onLeftEdge = left
                    preferredY = y
                    if (!isExpanded && !dragging) placeCollapsedWindow()
                }
        }
    }

    private fun openSaveButton() {
        stretchWidth = null
        isButtonOpen = true
        placeCollapsedWindow()
        scheduleButtonClose()
    }

    private fun closeSaveButton() {
        overlayView?.removeCallbacks(closeButtonRunnable)
        isButtonOpen = false
        placeCollapsedWindow()
    }

    /** The open button tucks itself away, except for screen reader users, who need their time. */
    private fun scheduleButtonClose() {
        val view = overlayView ?: return
        view.removeCallbacks(closeButtonRunnable)
        val accessibility = getSystemService(AccessibilityManager::class.java)
        if (!isButtonOpen || accessibility.isTouchExplorationEnabled) return
        // Longer for people who set "Time to take action" in Android's accessibility settings.
        val timeout = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            accessibility.getRecommendedTimeoutMillis(BUTTON_TIMEOUT_MILLIS, AccessibilityManager.FLAG_CONTENT_CONTROLS)
        } else {
            BUTTON_TIMEOUT_MILLIS
        }
        view.postDelayed(closeButtonRunnable, timeout.toLong())
    }

    private fun moveTabBy(delta: Float) {
        layoutParams.y = clampY(layoutParams.y + delta.roundToInt())
        updateWindow()
        saveTabY(layoutParams.y)
    }

    private fun saveTabY(y: Int) {
        preferredY = y
        serviceScope.launch { appContainer.settingsDataStore.setBubbleYOffset(y) }
    }

    private fun dockOn(left: Boolean) {
        onLeftEdge = left
        placeCollapsedWindow()
        serviceScope.launch { appContainer.settingsDataStore.setBubbleOnLeftEdge(left) }
    }

    /** Puts the window, as the tab or the save button, against its edge. */
    @SuppressLint("RtlHardcoded") // The side is physical: it does not flip in right-to-left layouts.
    private fun placeCollapsedWindow(update: Boolean = true) {
        layoutParams.flags = if (isButtonOpen) buttonFlags() else collapsedFlags()
        layoutParams.width = WindowManager.LayoutParams.WRAP_CONTENT
        layoutParams.height = WindowManager.LayoutParams.WRAP_CONTENT
        layoutParams.gravity = Gravity.TOP or if (onLeftEdge) Gravity.LEFT else Gravity.RIGHT
        layoutParams.x = 0
        layoutParams.y = clampY(preferredY)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // Fit the side bars only, so that y counts from the top of the screen.
            layoutParams.fitInsetsSides = WindowInsets.Side.LEFT or WindowInsets.Side.RIGHT
        }
        if (update) updateWindow()
    }

    private fun updateWindow() {
        overlayView?.let { runCatching { windowManager.updateViewLayout(it, layoutParams) } }
        updateGestureExclusion()
    }

    /** Stops the system back gesture from taking a slide that starts on the resting tab. */
    private fun updateGestureExclusion() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        val view = overlayView ?: return
        view.systemGestureExclusionRects = if (isExpanded || isButtonOpen || view.width == 0) {
            emptyList()
        } else {
            val rect = gestureExclusionRect(
                viewWidth = view.width,
                viewHeight = view.height,
                onLeftEdge = onLeftEdge,
                touchWidth = EdgeTabSize.touchWidth.toPx().roundToInt(),
                touchHeight = EdgeTabSize.height.toPx().roundToInt()
            )
            listOf(Rect(rect.left, rect.top, rect.right, rect.bottom))
        }
    }

    private fun clampY(y: Int): Int {
        val screen = screenBounds()
        return clampTabY(y, screen.height, screen.topInset, screen.bottomInset, EdgeTabSize.height.toPx().roundToInt())
    }

    private class ScreenBounds(val width: Int, val height: Int, val topInset: Int, val bottomInset: Int)

    private fun screenBounds(): ScreenBounds {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val metrics = windowManager.maximumWindowMetrics
            val insets = metrics.windowInsets.getInsetsIgnoringVisibility(
                WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
            )
            return ScreenBounds(metrics.bounds.width(), metrics.bounds.height(), insets.top, insets.bottom)
        }
        @Suppress("DEPRECATION")
        val display = windowManager.defaultDisplay
        val real = Point()
        val usable = Point()
        @Suppress("DEPRECATION")
        display.getRealSize(real)
        @Suppress("DEPRECATION")
        display.getSize(usable)
        @SuppressLint("DiscouragedApi", "InternalInsetResource") // No public inset API before Android 11.
        val statusBarId = resources.getIdentifier("status_bar_height", "dimen", "android")
        val statusBar = if (statusBarId != 0) resources.getDimensionPixelSize(statusBarId) else 0
        return ScreenBounds(real.x, real.y, statusBar, (real.y - usable.y).coerceAtLeast(0))
    }

    private fun restWidth(): Dp =
        if (pendingScreenshotUri != null) EdgeTabSize.screenshotWidth else EdgeTabSize.restWidth

    private fun Dp.toPx(): Float = value * resources.displayMetrics.density

    private fun openCaptureCard(usePendingScreenshot: Boolean) {
        saveError = null
        draftTextOrUrl = ""
        draftTitle = ""
        draftTags = ""
        draftNote = ""
        draftImageUri = null

        val readyShot = pendingScreenshotUri
        if (usePendingScreenshot && readyShot != null) {
            draftImageUri = readyShot
            pendingScreenshotUri = null
        }
        // The clipboard is only read when the user taps "Paste" (Android 12+ toasts on every read).

        overlayView?.removeCallbacks(closeButtonRunnable)
        isButtonOpen = false
        isExpanded = true
        sheetBackCallback.isEnabled = true
        overlayComposeView?.layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        )
        layoutParams.flags = expandedFlags()
        @Suppress("DEPRECATION")
        layoutParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        layoutParams.width = WindowManager.LayoutParams.MATCH_PARENT
        layoutParams.height = WindowManager.LayoutParams.MATCH_PARENT
        layoutParams.gravity = Gravity.FILL
        layoutParams.x = 0
        layoutParams.y = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            layoutParams.fitInsetsSides = defaultFitInsetsSides
        }
        updateWindow()
    }

    private fun collapseCaptureCard() {
        isExpanded = false
        sheetBackCallback.isEnabled = false
        saveError = null
        overlayComposeView?.layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT
        )
        placeCollapsedWindow()
    }

    private fun applyClipboardToDraft(explicitPaste: Boolean) {
        when (val payload = ClipboardInspector.inspect(this)) {
            is ClipboardPayload.Image -> {
                draftImageUri = payload.uri
                saveError = null
            }
            is ClipboardPayload.Url -> {
                draftTextOrUrl = payload.fullText
                saveError = null
            }
            is ClipboardPayload.Text -> {
                draftTextOrUrl = payload.text
                saveError = null
            }
            ClipboardPayload.Empty -> {
                if (explicitPaste) {
                    Toast.makeText(this, "Clipboard is empty", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    private fun submitCapture() {
        if (isSaving) return
        isSaving = true
        saveError = null
        serviceScope.launch {
            val result = appContainer.vaultRepository.enqueueCapture(
                rawTextOrUrl = draftTextOrUrl,
                title = draftTitle,
                imageUri = draftImageUri,
                collectionId = draftCollectionId,
                tagsInput = draftTags,
                note = draftNote
            )
            isSaving = false
            result.onSuccess {
                Toast.makeText(
                    this@FloatingBubbleService,
                    getString(R.string.save_sheet_saved),
                    Toast.LENGTH_SHORT
                ).show()
                draftTextOrUrl = ""
                draftTitle = ""
                draftImageUri = null
                draftTags = ""
                draftNote = ""
                collapseCaptureCard()
            }.onFailure { err ->
                saveError = err.message ?: "Unable to save"
            }
        }
    }

    private fun collapsedFlags(): Int =
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN

    /** Reports touches elsewhere (to close the button) while they still reach the app underneath. */
    private fun buttonFlags(): Int =
        collapsedFlags() or
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH

    private fun expandedFlags(): Int =
        WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.notification_channel_bubble_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.notification_channel_bubble_desc)
                setShowBadge(false)
            }
            manager.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPending = PendingIntent.getActivity(
            this,
            10,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, FloatingBubbleService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this,
            11,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_strato)
            .setContentTitle(getString(R.string.notification_bubble_title))
            .setContentText(getString(R.string.notification_bubble_text))
            .setOngoing(true)
            .setContentIntent(openPending)
            .addAction(0, getString(R.string.notification_action_open), openPending)
            .addAction(0, getString(R.string.notification_action_stop), stopPending)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "strato_floating_bubble"
        private const val NOTIFICATION_ID = 4102
        private const val ACTION_STOP = "app.strato.action.STOP_BUBBLE"
        private const val BUTTON_TIMEOUT_MILLIS = 5_000

        val isRunningFlow = MutableStateFlow(false)

        fun start(context: Context) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, FloatingBubbleService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, FloatingBubbleService::class.java))
        }
    }
}
