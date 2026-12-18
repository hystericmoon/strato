package com.example.ui

import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.BubbleChart
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BubbleChart
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.example.data.util.ClipboardInspector
import com.example.data.util.ClipboardPayload
import com.example.ui.capture.CaptureHubScreen
import com.example.ui.components.CaptureCardContent
import com.example.ui.components.LiquidGlassBottomBar
import com.example.ui.components.LiquidGlassNavItem
import com.example.ui.components.UpdateAvailableDialog
import com.example.ui.components.liquidGlassBackdrop
import com.example.ui.settings.SettingsScreen
import com.example.ui.vault.VaultScreen

object Routes {
    const val VAULT = "vault"
    const val CAPTURE = "capture"
    const val SETTINGS = "settings"
}

private data class NavDestinationItem(
    val route: String,
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector
)

@Composable
fun ClipVaultRoot(viewModel: MainViewModel) {
    val context = LocalContext.current
    val navController = rememberNavController()
    val snackbarHostState = remember { SnackbarHostState() }

    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val collections by viewModel.collections.collectAsStateWithLifecycle()
    val filteredItems by viewModel.filteredItems.collectAsStateWithLifecycle()
    val queueItems by viewModel.queueItems.collectAsStateWithLifecycle()
    val pendingCount by viewModel.pendingCount.collectAsStateWithLifecycle()
    val filterState by viewModel.filterState.collectAsStateWithLifecycle()
    val isRefreshing by viewModel.isRefreshing.collectAsStateWithLifecycle()
    val isAuthBusy by viewModel.isAuthBusy.collectAsStateWithLifecycle()
    val isBubbleRunning by viewModel.isBubbleRunning.collectAsStateWithLifecycle()
    val updateState by viewModel.updateState.collectAsStateWithLifecycle()

    var showQuickCaptureDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        viewModel.onAppLaunched()
    }

    LaunchedEffect(Unit) {
        viewModel.snackbarMessages.collect { msg ->
            snackbarHostState.showSnackbar(msg)
        }
    }

    val destinations = remember {
        listOf(
            NavDestinationItem(Routes.VAULT, "Vault", Icons.Rounded.Bookmark, Icons.Outlined.BookmarkBorder),
            NavDestinationItem(Routes.CAPTURE, "Capture", Icons.Rounded.BubbleChart, Icons.Outlined.BubbleChart),
            NavDestinationItem(Routes.SETTINGS, "Settings", Icons.Rounded.Settings, Icons.Outlined.Settings)
        )
    }

    val navBackStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = navBackStackEntry?.destination?.route ?: Routes.VAULT
    val selectedIndex = destinations.indexOfFirst { it.route == currentRoute }.coerceAtLeast(0)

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
            .liquidGlassBackdrop()
    ) {
        val useNavigationRail = maxWidth >= 680.dp

        Scaffold(
            contentWindowInsets = WindowInsets.safeDrawing,
            containerColor = Color.Transparent,
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            floatingActionButton = {
                if (currentRoute != Routes.SETTINGS) {
                    ExtendedFloatingActionButton(
                        onClick = { showQuickCaptureDialog = true },
                        icon = { Icon(Icons.Rounded.Add, contentDescription = null) },
                        text = { Text("Capture") },
                        modifier = Modifier.testTag("main_quick_capture_fab")
                    )
                }
            },
            bottomBar = {
                if (!useNavigationRail) {
                    LiquidGlassBottomBar(
                        items = destinations.map { dest ->
                            LiquidGlassNavItem(
                                route = dest.route,
                                label = dest.label,
                                testTag = "nav_item_${dest.route}",
                                icon = { selected ->
                                    DestinationIcon(
                                        dest = dest,
                                        selected = selected,
                                        badgeCount = if (dest.route == Routes.CAPTURE) pendingCount else 0
                                    )
                                }
                            )
                        },
                        selectedIndex = selectedIndex,
                        onSelect = { index -> navigateTo(destinations[index].route) }
                    )
                }
            }
        ) { innerPadding ->
            val layoutDirection = androidx.compose.ui.platform.LocalLayoutDirection.current
            val bottomDockClearance = innerPadding.calculateBottomPadding()

            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(
                        start = innerPadding.calculateLeftPadding(layoutDirection),
                        top = innerPadding.calculateTopPadding(),
                        end = innerPadding.calculateRightPadding(layoutDirection)
                    )
            ) {
                if (useNavigationRail) {
                    NavigationRail(containerColor = Color.Transparent) {
                        destinations.forEach { dest ->
                            val selected = currentRoute == dest.route
                            NavigationRailItem(
                                selected = selected,
                                onClick = { navigateTo(dest.route) },
                                icon = {
                                    DestinationIcon(
                                        dest = dest,
                                        selected = selected,
                                        badgeCount = if (dest.route == Routes.CAPTURE) pendingCount else 0
                                    )
                                },
                                label = { Text(dest.label) },
                                modifier = Modifier.testTag("nav_rail_${dest.route}")
                            )
                        }
                    }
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
                                items = filteredItems,
                                pendingCount = pendingCount,
                                filterState = filterState,
                                isRefreshing = isRefreshing,
                                isBubbleRunning = isBubbleRunning,
                                bottomContentPadding = bottomDockClearance + 80.dp,
                                onRefresh = { viewModel.syncNow() },
                                onQueryChange = viewModel::updateSearchQuery,
                                onSelectCollection = viewModel::selectCollectionFilter,
                                onSelectType = viewModel::selectTypeFilter,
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
                                bottomContentPadding = bottomDockClearance + 80.dp,
                                onToggleBubble = viewModel::setBubbleEnabled,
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
                                updateState = updateState,
                                bottomContentPadding = bottomDockClearance + 20.dp,
                                onSignIn = viewModel::signIn,
                                onRefreshToken = viewModel::refreshSession,
                                onSignOut = viewModel::signOut,
                                onToggleScreenshotPrompt = viewModel::setScreenshotAutoPrompt,
                                onSelectThemeMode = viewModel::setThemeMode,
                                onToggleDynamicColor = viewModel::setDynamicColor,
                                onSaveUpdatePrefs = viewModel::saveUpdatePreferences,
                                onCheckUpdatesNow = { endpoint -> viewModel.checkForUpdates(endpoint) }
                            )
                        }
                    }
                }
            }
        }
    }

    if (showQuickCaptureDialog) {
        var textOrUrl by remember { mutableStateOf("") }
        var imageUri by remember { mutableStateOf<Uri?>(null) }
        var selectedCollectionId by remember { mutableStateOf(filterState.selectedCollectionId) }
        var tagsText by remember { mutableStateOf("") }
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

        LaunchedEffect(Unit) {
            when (val clip = ClipboardInspector.inspect(context)) {
                is ClipboardPayload.Image -> imageUri = clip.uri
                is ClipboardPayload.Url -> textOrUrl = clip.fullText
                is ClipboardPayload.Text -> textOrUrl = clip.text
                ClipboardPayload.Empty -> Unit
            }
        }

        Dialog(
            onDismissRequest = { if (!isSaving) showQuickCaptureDialog = false },
            properties = DialogProperties(
                usePlatformDefaultWidth = false,
                decorFitsSystemWindows = false
            )
        ) {
            Box(
                modifier = Modifier
                    .imePadding()
                    .padding(horizontal = 14.dp, vertical = 16.dp)
                    .widthIn(max = 520.dp)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
            ) {
                CaptureCardContent(
                    headerTitle = "Quick Capture",
                    textOrUrl = textOrUrl,
                    onTextOrUrlChange = {
                        textOrUrl = it
                        errorMessage = null
                    },
                    imageUri = imageUri,
                    onClearImage = { imageUri = null },
                    collections = collections,
                    selectedCollectionId = selectedCollectionId,
                    onSelectCollection = { selectedCollectionId = it },
                    tagsText = tagsText,
                    onTagsTextChange = { tagsText = it },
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
                            imageUri = imageUri,
                            collectionId = selectedCollectionId,
                            tagsInput = tagsText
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

    updateState.updateInfo?.let { info ->
        UpdateAvailableDialog(
            updateInfo = info,
            downloadProgress = updateState.downloadProgress,
            downloadError = updateState.downloadError,
            onDownloadAndInstall = viewModel::downloadAndInstallUpdate,
            onOpenInBrowser = { viewModel.openExternalUrl(info.releasePageUrl) },
            onDismiss = viewModel::dismissUpdateDialog
        )
    }
}

@Composable
private fun DestinationIcon(
    dest: NavDestinationItem,
    selected: Boolean,
    badgeCount: Int
) {
    val icon = if (selected) dest.selectedIcon else dest.unselectedIcon
    if (badgeCount > 0) {
        BadgedBox(
            badge = {
                Badge {
                    Text(badgeCount.coerceAtMost(99).toString())
                }
            }
        ) {
            Icon(imageVector = icon, contentDescription = dest.label)
        }
    } else {
        Icon(imageVector = icon, contentDescription = dest.label)
    }
}
