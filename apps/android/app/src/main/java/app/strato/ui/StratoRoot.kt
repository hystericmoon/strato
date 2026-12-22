package app.strato.ui

import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import app.strato.R
import app.strato.data.util.ClipboardInspector
import app.strato.data.util.ClipboardPayload
import app.strato.ui.capture.CaptureHubScreen
import app.strato.ui.components.CaptureCardContent
import app.strato.ui.components.StratoBottomBar
import app.strato.ui.components.StratoNavIcon
import app.strato.ui.components.StratoNavItem
import app.strato.ui.components.UpdateDialogView
import app.strato.ui.settings.SettingsScreen
import app.strato.ui.vault.VaultScreen

/** Room under scrolling content so the last row can move clear of the Save button. */
private val FAB_CLEARANCE = 88.dp

object Routes {
    const val VAULT = "vault"
    const val CAPTURE = "capture"
    const val SETTINGS = "settings"
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StratoRoot(viewModel: MainViewModel) {
    val context = LocalContext.current
    val navController = rememberNavController()
    val snackbarHostState = remember { SnackbarHostState() }

    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val collections by viewModel.collections.collectAsStateWithLifecycle()
    val library by viewModel.library.collectAsStateWithLifecycle()
    val queueItems by viewModel.queueItems.collectAsStateWithLifecycle()
    val pendingCount by viewModel.pendingCount.collectAsStateWithLifecycle()
    val filterState by viewModel.filterState.collectAsStateWithLifecycle()
    val isRefreshing by viewModel.isRefreshing.collectAsStateWithLifecycle()
    val isAuthBusy by viewModel.isAuthBusy.collectAsStateWithLifecycle()
    val signInError by viewModel.signInError.collectAsStateWithLifecycle()
    val isBubbleRunning by viewModel.isBubbleRunning.collectAsStateWithLifecycle()
    val updateState by viewModel.updates.state.collectAsStateWithLifecycle()

    var showQuickCaptureDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        viewModel.onAppLaunched()
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.updates.onResume() }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { viewModel.updates.onStop() }

    // An update is only offered over a main screen nobody is busy with: not over another dialog
    // (which takes window focus), the save sheet, or the keyboard.
    val canOfferUpdate = LocalWindowInfo.current.isWindowFocused &&
        !WindowInsets.isImeVisible &&
        !showQuickCaptureDialog
    LaunchedEffect(updateState.promptPending, canOfferUpdate) {
        if (updateState.promptPending && canOfferUpdate) viewModel.updates.showPrompt()
    }

    LaunchedEffect(Unit) {
        viewModel.snackbarMessages.collect { msg ->
            snackbarHostState.showSnackbar(msg)
        }
    }

    val destinations = listOf(
        StratoNavItem(Routes.VAULT, "Library", R.drawable.lucide_layers),
        StratoNavItem(Routes.CAPTURE, "Save", R.drawable.lucide_bookmark_plus, badgeCount = pendingCount),
        StratoNavItem(Routes.SETTINGS, "Settings", R.drawable.lucide_settings)
    )

    val navBackStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = navBackStackEntry?.destination?.route ?: Routes.VAULT

    fun navigateTo(route: String) {
        navController.navigate(route) {
            popUpTo(navController.graph.findStartDestination().id) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        val useNavigationRail = maxWidth >= 680.dp

        Scaffold(
            contentWindowInsets = WindowInsets.safeDrawing,
            containerColor = MaterialTheme.colorScheme.background,
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            floatingActionButton = {
                if (currentRoute != Routes.SETTINGS) {
                    ExtendedFloatingActionButton(
                        onClick = { showQuickCaptureDialog = true },
                        icon = { Icon(painterResource(R.drawable.lucide_plus), contentDescription = null) },
                        text = { Text(stringResource(R.string.save_sheet_save)) },
                        shape = MaterialTheme.shapes.large,
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                        elevation = FloatingActionButtonDefaults.elevation(0.dp, 0.dp, 0.dp, 0.dp),
                        modifier = Modifier.testTag("main_quick_capture_fab")
                    )
                }
            },
            bottomBar = {
                if (!useNavigationRail) {
                    StratoBottomBar(items = destinations, selectedRoute = currentRoute, onSelect = ::navigateTo)
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .consumeWindowInsets(innerPadding)
            ) {
                if (useNavigationRail) {
                    NavigationRail(containerColor = MaterialTheme.colorScheme.surface) {
                        destinations.forEach { dest ->
                            NavigationRailItem(
                                selected = currentRoute == dest.route,
                                onClick = { navigateTo(dest.route) },
                                icon = { StratoNavIcon(dest) },
                                label = { Text(dest.label) },
                                colors = NavigationRailItemDefaults.colors(
                                    indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                                    selectedIconColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                    selectedTextColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant
                                ),
                                modifier = Modifier.testTag("nav_rail_${dest.route}")
                            )
                        }
                    }
                    VerticalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                }

                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.TopCenter
                ) {
                    NavHost(
                        navController = navController,
                        startDestination = Routes.VAULT,
                        modifier = Modifier
                            .fillMaxSize()
                            .widthIn(max = 840.dp)
                    ) {
                        composable(Routes.VAULT) {
                            VaultScreen(
                                settings = settings,
                                collections = collections,
                                library = library,
                                pendingCount = pendingCount,
                                filterState = filterState,
                                isRefreshing = isRefreshing,
                                isBubbleRunning = isBubbleRunning,
                                bottomContentPadding = FAB_CLEARANCE,
                                onRefresh = { viewModel.syncNow() },
                                onQueryChange = viewModel::updateSearchQuery,
                                onSelectCollection = viewModel::selectCollectionFilter,
                                onSelectType = viewModel::selectTypeFilter,
                                onFindChange = viewModel::setFindCriteria,
                                onClearFilters = viewModel::clearFilters,
                                onCreateCollection = viewModel::createCollection,
                                onOpenUrl = viewModel::openExternalUrl,
                                onRetryItem = viewModel::retryItem,
                                onDeleteItem = viewModel::deleteItem,
                                onOpenQuickCapture = { showQuickCaptureDialog = true },
                                onOpenSettings = { navigateTo(Routes.SETTINGS) },
                                onOpenCaptureHub = { navigateTo(Routes.CAPTURE) }
                            )
                        }

                        composable(Routes.CAPTURE) {
                            CaptureHubScreen(
                                settings = settings,
                                queueItems = queueItems,
                                isBubbleRunning = isBubbleRunning,
                                isRefreshing = isRefreshing,
                                bottomContentPadding = FAB_CLEARANCE,
                                onToggleBubble = viewModel::setBubbleEnabled,
                                onSelectTabEdge = viewModel::setBubbleOnLeftEdge,
                                onToggleScreenshotPrompt = viewModel::setScreenshotAutoPrompt,
                                onSyncNow = { viewModel.syncNow() },
                                onRetryFailed = viewModel::retryFailedQueue,
                                onRetryItem = viewModel::retryItem,
                                onDeleteItem = viewModel::deleteItem
                            )
                        }

                        composable(Routes.SETTINGS) {
                            SettingsScreen(
                                settings = settings,
                                isAuthBusy = isAuthBusy,
                                signInError = signInError,
                                onClearSignInError = viewModel::clearSignInError,
                                updateState = updateState,
                                bottomContentPadding = 16.dp,
                                onSignIn = viewModel::signIn,
                                onRefreshToken = viewModel::refreshSession,
                                onSignOut = viewModel::signOut,
                                onToggleScreenshotPrompt = viewModel::setScreenshotAutoPrompt,
                                onSelectThemeMode = viewModel::setThemeMode,
                                onToggleAutoUpdateCheck = viewModel.updates::setAutoCheck,
                                onCheckUpdatesNow = viewModel.updates::checkNow
                            )
                        }
                    }
                }
            }
        }
    }

    if (showQuickCaptureDialog) {
        var textOrUrl by remember { mutableStateOf("") }
        var title by remember { mutableStateOf("") }
        var imageUri by remember { mutableStateOf<Uri?>(null) }
        var selectedCollectionId by remember { mutableStateOf(filterState.selectedCollectionId) }
        var tagsText by remember { mutableStateOf("") }
        var note by remember { mutableStateOf("") }
        var isSaving by remember { mutableStateOf(false) }
        var errorMessage by remember { mutableStateOf<String?>(null) }

        val photoPickerLauncher = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.PickVisualMedia()
        ) { uri ->
            if (uri != null) {
                imageUri = uri
                errorMessage = null
            }
        }

        // No automatic clipboard read: Android 12+ toasts on every read. The user taps "Paste".

        Dialog(
            onDismissRequest = { if (!isSaving) showQuickCaptureDialog = false },
            properties = DialogProperties(
                usePlatformDefaultWidth = false,
                decorFitsSystemWindows = false
            )
        ) {
            Box(
                modifier = Modifier
                    .safeDrawingPadding()
                    .padding(horizontal = 14.dp, vertical = 16.dp)
                    .widthIn(max = 520.dp)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
            ) {
                CaptureCardContent(
                    textOrUrl = textOrUrl,
                    onTextOrUrlChange = {
                        textOrUrl = it
                        errorMessage = null
                    },
                    imageUri = imageUri,
                    onClearImage = { imageUri = null },
                    title = title,
                    onTitleChange = { title = it },
                    collections = collections,
                    selectedCollectionId = selectedCollectionId,
                    onSelectCollection = { selectedCollectionId = it },
                    tagsText = tagsText,
                    onTagsTextChange = { tagsText = it },
                    note = note,
                    onNoteChange = { note = it },
                    isSaving = isSaving,
                    errorMessage = errorMessage,
                    onPasteClick = {
                        when (val clip = ClipboardInspector.inspect(context)) {
                            is ClipboardPayload.Image -> imageUri = clip.uri
                            is ClipboardPayload.Url -> textOrUrl = clip.fullText
                            is ClipboardPayload.Text -> textOrUrl = clip.text
                            ClipboardPayload.Empty -> Toast.makeText(
                                context,
                                "Clipboard is empty",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    },
                    onPickPhotoClick = {
                        photoPickerLauncher.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                        )
                    },
                    onSaveClick = {
                        if (isSaving) return@CaptureCardContent
                        isSaving = true
                        errorMessage = null
                        viewModel.saveCapture(
                            textOrUrl = textOrUrl,
                            title = title,
                            imageUri = imageUri,
                            collectionId = selectedCollectionId,
                            tagsInput = tagsText,
                            note = note
                        ) { res ->
                            isSaving = false
                            res.onSuccess {
                                showQuickCaptureDialog = false
                            }.onFailure { err ->
                                errorMessage = err.message ?: "Unable to save"
                            }
                        }
                    },
                    onDismiss = { showQuickCaptureDialog = false }
                )
            }
        }
    }

    updateState.dialog?.let { dialog ->
        UpdateDialogView(
            dialog = dialog,
            onUpdate = viewModel.updates::update,
            onLater = viewModel.updates::later,
            onCancel = viewModel.updates::cancel,
            onOpenSettings = viewModel.updates::openPermissionSettings,
            onInstall = viewModel.updates::install
        )
    }
}
