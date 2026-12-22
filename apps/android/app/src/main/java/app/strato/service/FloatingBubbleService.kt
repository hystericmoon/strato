package app.strato.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.res.painterResource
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
import kotlinx.coroutines.launch

/**
 * Foreground Service hosting a draggable right-edge bubble pill via WindowManager
* (TYPE_APPLICATION_OVERLAY). Tapping expands the shared save sheet with an explicit Paste button, image preview, a collection menu,
 * tag input, and optional Screenshot Auto-Prompt badge.
 */
class FloatingBubbleService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var windowManager: WindowManager
    private lateinit var overlayLifecycleOwner: OverlayLifecycleOwner
    private lateinit var layoutParams: WindowManager.LayoutParams
    private var overlayView: View? = null
    private var overlayComposeView: ComposeView? = null
    private var screenshotObserver: ScreenshotObserver? = null
    private var collapsedBubbleY: Int = 320

    private var isExpanded by mutableStateOf(false)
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

        setupOverlayWindow()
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
        ).apply {
            gravity = Gravity.TOP or Gravity.END
            x = 0
            y = collapsedBubbleY
        }

        serviceScope.launch {
            val savedY = appContainer.settingsDataStore.currentSettings().bubbleYOffset
            collapsedBubbleY = savedY.coerceIn(80, 1400)
            if (!isExpanded) {
                layoutParams.y = collapsedBubbleY
                overlayView?.let { runCatching { windowManager.updateViewLayout(it, layoutParams) } }
            }
        }

        val containerView = object : FrameLayout(this) {
            override fun dispatchKeyEvent(event: KeyEvent): Boolean {
                if (isExpanded &&
                    event.keyCode == KeyEvent.KEYCODE_BACK &&
                    event.action == KeyEvent.ACTION_UP
                ) {
                    collapseCaptureCard()
                    return true
                }
                return super.dispatchKeyEvent(event)
            }
        }.apply {
            setViewTreeLifecycleOwner(overlayLifecycleOwner)
            setViewTreeViewModelStoreOwner(overlayLifecycleOwner)
            setViewTreeSavedStateRegistryOwner(overlayLifecycleOwner)
        }

        val composeView = ComposeView(this).apply {
            setViewTreeLifecycleOwner(overlayLifecycleOwner)
            setViewTreeViewModelStoreOwner(overlayLifecycleOwner)
            setViewTreeSavedStateRegistryOwner(overlayLifecycleOwner)
            setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnDetachedFromWindow)
            setOnTouchListener { _, event ->
                if (isExpanded && event.action == MotionEvent.ACTION_OUTSIDE) {
                    collapseCaptureCard()
                    true
                } else {
                    false
                }
            }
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
                    if (!isExpanded) {
                        CollapsedEdgeBubble(
                            pendingSyncCount = pendingCount,
                            hasReadyScreenshot = pendingScreenshotUri != null,
                            onTapBubble = { openCaptureCard(usePendingScreenshot = pendingScreenshotUri != null) },
                            onDismissScreenshotBadge = { pendingScreenshotUri = null },
                            onDragVertically = { deltaY ->
                                val maxY = (resources.displayMetrics.heightPixels - 220).coerceAtLeast(200)
                                val params = this@FloatingBubbleService.layoutParams
                                val nextY = (params.y + deltaY.roundToInt()).coerceIn(80, maxY)
                                collapsedBubbleY = nextY
                                params.y = nextY
                                overlayView?.let { v ->
                                    runCatching { windowManager.updateViewLayout(v, params) }
                                }
                            },
                            onDragEnd = {
                                val finalY = collapsedBubbleY
                                serviceScope.launch {
                                    appContainer.settingsDataStore.setBubbleYOffset(finalY)
                                }
                            }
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
        windowManager.addView(containerView, layoutParams)
    }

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

        isExpanded = true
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
        overlayView?.let { runCatching { windowManager.updateViewLayout(it, layoutParams) } }
    }

    private fun collapseCaptureCard() {
        isExpanded = false
        saveError = null
        overlayComposeView?.layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT
        )
        layoutParams.flags = collapsedFlags()
        layoutParams.width = WindowManager.LayoutParams.WRAP_CONTENT
        layoutParams.height = WindowManager.LayoutParams.WRAP_CONTENT
        layoutParams.gravity = Gravity.TOP or Gravity.END
        layoutParams.x = 0
        layoutParams.y = collapsedBubbleY
        overlayView?.let { runCatching { windowManager.updateViewLayout(it, layoutParams) } }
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

@Composable
internal fun CollapsedEdgeBubble(
    pendingSyncCount: Int,
    hasReadyScreenshot: Boolean,
    onTapBubble: () -> Unit,
    onDismissScreenshotBadge: () -> Unit,
    onDragVertically: (Float) -> Unit,
    onDragEnd: () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    // Over other apps the pill needs a strong edge and a shadow to stand out from any content.
    val border = BorderStroke(1.dp, colors.outline)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        // Room for the shadow inside the wrap-content overlay window.
        modifier = Modifier.padding(start = 8.dp, top = 8.dp, bottom = 8.dp)
    ) {
        AnimatedVisibility(
            visible = hasReadyScreenshot,
            enter = fadeIn() + slideInHorizontally(initialOffsetX = { it / 2 }),
            exit = fadeOut() + slideOutHorizontally(targetOffsetX = { it / 2 })
        ) {
            Surface(
                onClick = onTapBubble,
                shape = MaterialTheme.shapes.extraLarge,
                color = colors.surface,
                contentColor = colors.onSurface,
                border = border,
                shadowElevation = 4.dp
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp)
                ) {
                    Icon(
                        painter = painterResource(R.drawable.lucide_camera),
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = "Screenshot ready",
                        style = MaterialTheme.typography.labelMedium
                    )
                    IconButton(
                        onClick = onDismissScreenshotBadge,
                        modifier = Modifier.size(40.dp)
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.lucide_x),
                            contentDescription = "Dismiss screenshot badge",
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
            }
        }

        Surface(
            onClick = onTapBubble,
            // Rounded on the free side only: it sits against the screen edge.
            shape = RoundedCornerShape(topStart = 26.dp, bottomStart = 26.dp, topEnd = 4.dp, bottomEnd = 4.dp),
            color = colors.surface,
            contentColor = colors.onSurface,
            border = border,
            shadowElevation = 4.dp,
            modifier = Modifier.pointerInput(Unit) {
                detectDragGestures(
                    onDragEnd = { onDragEnd() },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        onDragVertically(dragAmount.y)
                    }
                )
            }
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.padding(start = 14.dp, end = 12.dp, top = 12.dp, bottom = 12.dp)
            ) {
                Icon(
                    painter = painterResource(R.drawable.lucide_bookmark_plus),
                    contentDescription = "Save to Strato",
                    modifier = Modifier.size(24.dp)
                )
                if (pendingSyncCount > 0) {
                    Surface(
                        shape = CircleShape,
                        color = colors.tertiary,
                        contentColor = colors.onTertiary,
                        modifier = Modifier.defaultMinSize(minWidth = 18.dp, minHeight = 18.dp)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = pendingSyncCount.coerceAtMost(9).toString(),
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 4.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
