package app.strato.ui.vault

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import app.strato.R
import app.strato.StratoApp
import app.strato.data.find.FindCriteria
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.CaptureType
import app.strato.data.local.CollectionEntity
import app.strato.data.local.SyncStatus
import app.strato.data.prefs.AppSettings
import app.strato.ui.LibraryResults
import app.strato.ui.VaultFilterState
import app.strato.ui.components.StratoBadge
import app.strato.ui.components.StratoIconTile
import app.strato.ui.components.StratoSurface
import app.strato.ui.components.stratoAssistChipBorder
import app.strato.ui.components.stratoControlBorder
import app.strato.ui.components.stratoFilterChipBorder
import coil.compose.AsyncImage
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val vaultItemDateFormat = object : ThreadLocal<SimpleDateFormat>() {
    override fun initialValue(): SimpleDateFormat =
        SimpleDateFormat("MMM d · HH:mm", Locale.getDefault())
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VaultScreen(
    settings: AppSettings,
    collections: List<CollectionEntity>,
    library: LibraryResults,
    pendingCount: Int,
    filterState: VaultFilterState,
    isRefreshing: Boolean,
    isBubbleRunning: Boolean,
    bottomContentPadding: Dp = 112.dp,
    onRefresh: () -> Unit,
    onQueryChange: (String) -> Unit,
    onSelectCollection: (String?) -> Unit,
    onSelectType: (String?) -> Unit,
    onFindChange: (FindCriteria) -> Unit,
    onClearFilters: () -> Unit,
    onCreateCollection: (String, (Boolean) -> Unit) -> Unit,
    onOpenUrl: (String) -> Unit,
    onRetryItem: (String) -> Unit,
    onDeleteItem: (CaptureItemEntity) -> Unit,
    onOpenQuickCapture: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenCaptureHub: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    val collectionMap = remember(collections) { collections.associateBy { it.id } }
    var showCreateCollectionDialog by remember { mutableStateOf(false) }
    var previewImageModel by remember { mutableStateOf<Any?>(null) }
    var showFilters by rememberSaveable { mutableStateOf(false) }
    val filtersFocus = remember { FocusRequester() }
    var filtersWereShown by remember { mutableStateOf(false) }
    LaunchedEffect(showFilters) {
        if (showFilters) {
            filtersWereShown = true
        } else if (filtersWereShown) {
            // The button can be scrolled out of the list, and then there is nothing to focus.
            runCatching { filtersFocus.requestFocus() }
        }
    }
    val find = filterState.find
    val canFilter = library.facets.patterns.isNotEmpty() || library.facets.platforms.isNotEmpty() ||
        library.facets.colors.isNotEmpty() || find.activeCount > 0
    val hasActiveFilters = filterState.query.isNotBlank() || filterState.selectedType != null ||
        find.activeCount > 0

    PullToRefreshBox(
        isRefreshing = isRefreshing,
        onRefresh = onRefresh,
        modifier = modifier.fillMaxSize()
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .testTag("vault_list"),
            contentPadding = PaddingValues(
                start = 16.dp,
                end = 16.dp,
                top = 12.dp,
                bottom = bottomContentPadding
            ),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "vault_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Text(
                            text = "Strato",
                            style = MaterialTheme.typography.headlineMedium,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Text(
                            text = when {
                                !settings.isSignedIn -> "On this device • Sign in to sync"
                                pendingCount > 0 -> "$pendingCount queued for sync"
                                else -> settings.userEmail.ifBlank { "Synced with Supabase" }
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        StatusChipPill(
                            isSignedIn = settings.isSignedIn,
                            pendingCount = pendingCount,
                            onClick = if (settings.isSignedIn) onRefresh else onOpenSettings
                        )
                        IconButton(
                            onClick = onRefresh,
                            modifier = Modifier.testTag("vault_sync_button")
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.lucide_refresh_cw),
                                contentDescription = "Sync now",
                                tint = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
            }

            item(key = "bubble_banner") {
                StratoSurface(
                    onClick = onOpenCaptureHub,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("vault_bubble_status_card")
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        StratoIconTile(
                            icon = R.drawable.lucide_panel_right,
                            size = 36.dp,
                            iconSize = 18.dp,
                            containerColor = if (isBubbleRunning) {
                                MaterialTheme.colorScheme.primaryContainer
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant
                            },
                            contentColor = if (isBubbleRunning) {
                                MaterialTheme.colorScheme.onPrimaryContainer
                            } else {
                                MaterialTheme.colorScheme.onSurface
                            }
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (isBubbleRunning) "Edge tab is on" else "Edge tab",
                                style = MaterialTheme.typography.titleSmall
                            )
                            Text(
                                text = if (isBubbleRunning) {
                                    "Ready to save from clipboard and screenshots"
                                } else {
                                    "Save links or screenshots from any app"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Text(
                            text = if (isBubbleRunning) "Manage" else "Set up",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }

            item(key = "search_bar") {
                OutlinedTextField(
                    value = filterState.query,
                    onValueChange = onQueryChange,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("vault_search_input"),
                    shape = MaterialTheme.shapes.medium,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = MaterialTheme.colorScheme.surface,
                        unfocusedContainerColor = MaterialTheme.colorScheme.surface
                    ),
                    placeholder = { Text("Describe what you remember") },
                    leadingIcon = {
                        Icon(
                            painter = painterResource(R.drawable.lucide_search),
                            contentDescription = null
                        )
                    },
                    trailingIcon = {
                        if (filterState.query.isNotEmpty()) {
                            IconButton(onClick = { onQueryChange("") }) {
                                Icon(
                                    painter = painterResource(R.drawable.lucide_x),
                                    contentDescription = "Clear search"
                                )
                            }
                        }
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { focusManager.clearFocus() })
                )
            }

            item(key = "filters_section") {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.testTag("vault_collections_filter_row")
                    ) {
                        item(key = "col_all") {
                            FilterChip(
                                selected = filterState.selectedCollectionId == null,
                                onClick = { onSelectCollection(null) },
                                label = { Text("All Collections") },
                                border = stratoFilterChipBorder(filterState.selectedCollectionId == null),
                                leadingIcon = if (filterState.selectedCollectionId == null) {
                                    {
                                        Icon(
                                            painter = painterResource(R.drawable.lucide_check),
                                            contentDescription = null,
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
                                } else null
                            )
                        }
                        items(collections, key = { it.id }) { collection ->
                            val selected = filterState.selectedCollectionId == collection.id
                            FilterChip(
                                selected = selected,
                                onClick = { onSelectCollection(if (selected) null else collection.id) },
                                label = { Text(collection.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                border = stratoFilterChipBorder(selected),
                                leadingIcon = if (selected) {
                                    {
                                        Icon(
                                            painter = painterResource(R.drawable.lucide_check),
                                            contentDescription = null,
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
                                } else null
                            )
                        }
                        if (settings.isSignedIn) {
                            item(key = "col_add") {
                                AssistChip(
                                    onClick = { showCreateCollectionDialog = true },
                                    label = { Text("New") },
                                    border = stratoAssistChipBorder(),
                                    leadingIcon = {
                                        Icon(
                                            painter = painterResource(R.drawable.lucide_plus),
                                            contentDescription = "Create collection",
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
                                )
                            }
                        }
                    }

                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val types = listOf(
                            null to "All",
                            CaptureType.LINK to "Links",
                            CaptureType.IMAGE to "Images",
                            CaptureType.NOTE to "Notes"
                        )
                        items(types, key = { it.first ?: "all" }) { (typeKey, label) ->
                            val selected = filterState.selectedType == typeKey
                            FilterChip(
                                selected = selected,
                                onClick = { onSelectType(if (selected && typeKey != null) null else typeKey) },
                                label = { Text(label) },
                                border = stratoFilterChipBorder(selected)
                            )
                        }
                    }
                }
            }

            if (canFilter || hasActiveFilters) {
                item(key = "find_section") {
                    FindBar(
                        find = find,
                        canFilter = canFilter,
                        canReset = hasActiveFilters,
                        onOpen = { showFilters = true },
                        onChange = onFindChange,
                        onReset = onClearFilters,
                        buttonModifier = Modifier.focusRequester(filtersFocus)
                    )
                }
            }

            if (library.scopeCount > 0) {
                item(key = "result_count") {
                    ResultCount(library)
                }
            }

            if (library.loaded && library.items.isEmpty()) {
                item(key = "vault_empty") {
                    VaultEmptyStateCard(
                        isSignedIn = settings.isSignedIn,
                        hasFilters = hasActiveFilters,
                        advice = noMatchAdvice(library.filter),
                        onOpenQuickCapture = onOpenQuickCapture,
                        onOpenSettings = onOpenSettings,
                        onClearFilters = onClearFilters
                    )
                }
            } else {
                items(library.items, key = { it.localId }) { item ->
                    VaultCaptureCard(
                        item = item,
                        collectionName = item.collectionId?.let { collectionMap[it]?.name },
                        onOpenUrl = onOpenUrl,
                        onCopyText = { text ->
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                            cm?.setPrimaryClip(ClipData.newPlainText("Strato", text))
                            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                                Toast.makeText(context, "Copied to clipboard", Toast.LENGTH_SHORT).show()
                            }
                        },
                        onPreviewImage = { model -> previewImageModel = model },
                        onRetry = { onRetryItem(item.localId) },
                        onDelete = { onDeleteItem(item) }
                    )
                }
            }
        }
    }

    if (showFilters) {
        FilterSheet(
            find = find,
            available = library.facets,
            resultCount = library.items.size,
            onChange = onFindChange,
            onDismiss = { showFilters = false }
        )
    }

    if (showCreateCollectionDialog) {
        CreateCollectionDialog(
            onDismiss = { showCreateCollectionDialog = false },
            onCreate = { name ->
                onCreateCollection(name) { ok ->
                    if (ok) showCreateCollectionDialog = false
                }
            }
        )
    }

    previewImageModel?.let { model ->
        Dialog(onDismissRequest = { previewImageModel = null }) {
            StratoSurface(shape = MaterialTheme.shapes.extraLarge) {
                Column(modifier = Modifier.padding(14.dp)) {
                    AsyncImage(
                        model = model,
                        contentDescription = "Full image preview",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(420.dp)
                            .clip(MaterialTheme.shapes.large)
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        TextButton(
                            onClick = { previewImageModel = null },
                            shape = MaterialTheme.shapes.medium
                        ) {
                            Text("Close")
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VaultCaptureCard(
    item: CaptureItemEntity,
    collectionName: String?,
    onOpenUrl: (String) -> Unit,
    onCopyText: (String) -> Unit,
    onPreviewImage: (Any) -> Unit,
    onRetry: () -> Unit,
    onDelete: () -> Unit
) {
    val appContext = LocalContext.current.applicationContext
    // Local file first (offline), then a short-lived signed URL for the private bucket, then the
    // external og:image. Signed URLs are cached in memory by the repository.
    val imageModelState = produceState<Any?>(
        initialValue = item.localImagePath?.let { File(it) }?.takeIf { it.exists() },
        item.localImagePath, item.mediaPath, item.imageUrl
    ) {
        val localFile = item.localImagePath?.let { File(it) }?.takeIf { it.exists() }
        value = when {
            localFile != null -> localFile
            !item.mediaPath.isNullOrBlank() -> {
                val repo = (appContext as StratoApp).container.vaultRepository
                repo.signedMediaUrl(item.mediaPath) ?: item.imageUrl?.takeIf { it.startsWith("https://") }
            }
            else -> item.imageUrl?.takeIf { it.startsWith("https://") }
        }
    }
    val formattedDate = remember(item.createdAt) {
        vaultItemDateFormat.get()?.format(Date(item.createdAt)).orEmpty()
    }

    StratoSurface(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("vault_item_card_${item.localId}")
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        painter = painterResource(
                            when (item.type) {
                                CaptureType.LINK -> R.drawable.lucide_globe
                                CaptureType.IMAGE -> R.drawable.lucide_image
                                else -> R.drawable.lucide_file_text
                            }
                        ),
                        contentDescription = item.type,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp)
                    )
                    if (!collectionName.isNullOrBlank()) {
                        StratoBadge(modifier = Modifier.weight(1f, fill = false)) {
                            Text(
                                text = collectionName,
                                style = MaterialTheme.typography.labelMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    Text(
                        text = formattedDate,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1
                    )
                }

                ItemSyncBadge(status = item.syncStatus)
            }

            val imageModel = imageModelState.value
            if (imageModel != null) {
                AsyncImage(
                    model = imageModel,
                    contentDescription = item.title ?: "Saved image",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 10f)
                        .clip(MaterialTheme.shapes.large)
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .clickable { onPreviewImage(imageModel) }
                )
            }

            if (!item.title.isNullOrBlank()) {
                Text(
                    text = item.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            if (!item.url.isNullOrBlank()) {
                Surface(
                    onClick = { onOpenUrl(item.url) },
                    shape = MaterialTheme.shapes.medium,
                    color = MaterialTheme.colorScheme.surfaceVariant
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = item.url,
                            style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                            color = MaterialTheme.colorScheme.primary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Icon(
                            painter = painterResource(R.drawable.lucide_external_link),
                            contentDescription = "Open link",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                }
            }

            val snippet = item.note?.takeIf { it.isNotBlank() }
                ?: item.description?.takeIf { it.isNotBlank() && it != item.title }
            if (snippet != null) {
                Text(
                    text = snippet,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 4,
                    overflow = TextOverflow.Ellipsis
                )
            }

            val tags = remember(item.tagsCsv) { item.tagList() }
            if (tags.isNotEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    tags.forEach { tag ->
                        StratoBadge {
                            Text(text = "#$tag", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }

            AnimatedVisibility(visible = item.syncStatus == SyncStatus.FAILED && !item.lastError.isNullOrBlank()) {
                Surface(
                    shape = MaterialTheme.shapes.medium,
                    color = MaterialTheme.colorScheme.errorContainer
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = item.lastError.orEmpty(),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.weight(1f),
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        TextButton(
                            onClick = onRetry,
                            shape = MaterialTheme.shapes.medium
                        ) {
                            Text("Retry")
                        }
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically
            ) {
                val copyTarget = item.url ?: item.description ?: item.imageUrl
                if (!copyTarget.isNullOrBlank()) {
                    IconButton(onClick = { onCopyText(copyTarget) }) {
                        Icon(
                            painter = painterResource(R.drawable.lucide_copy),
                            contentDescription = "Copy to clipboard",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                if (item.syncStatus == SyncStatus.FAILED) {
                    IconButton(onClick = onRetry) {
                        Icon(
                            painter = painterResource(R.drawable.lucide_refresh_cw),
                            contentDescription = "Retry upload",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                IconButton(onClick = onDelete) {
                    Icon(
                        painter = painterResource(R.drawable.lucide_trash_2),
                            contentDescription = "Delete reference",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun ItemSyncBadge(status: String) {
    val icon = when (status) {
        SyncStatus.SYNCED -> R.drawable.lucide_cloud_check
        SyncStatus.SYNCING -> R.drawable.lucide_cloud_upload
        SyncStatus.FAILED -> R.drawable.lucide_circle_alert
        else -> R.drawable.lucide_clock
    }
    val label = when (status) {
        SyncStatus.SYNCED -> "Synced"
        SyncStatus.SYNCING -> "Syncing"
        SyncStatus.FAILED -> "Failed"
        else -> "Pending"
    }
    val containerColor = when (status) {
        SyncStatus.SYNCED -> MaterialTheme.colorScheme.primaryContainer
        SyncStatus.SYNCING -> MaterialTheme.colorScheme.secondaryContainer
        SyncStatus.FAILED -> MaterialTheme.colorScheme.errorContainer
        else -> MaterialTheme.colorScheme.tertiaryContainer
    }
    val contentColor = when (status) {
        SyncStatus.SYNCED -> MaterialTheme.colorScheme.onPrimaryContainer
        SyncStatus.SYNCING -> MaterialTheme.colorScheme.onSecondaryContainer
        SyncStatus.FAILED -> MaterialTheme.colorScheme.onErrorContainer
        else -> MaterialTheme.colorScheme.onTertiaryContainer
    }

    StratoBadge(
        containerColor = containerColor,
        contentColor = contentColor
    ) {
        Icon(
            painter = painterResource(icon),
            contentDescription = label,
            tint = contentColor,
            modifier = Modifier.size(13.dp)
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = contentColor
        )
    }
}

@Composable
private fun StatusChipPill(
    isSignedIn: Boolean,
    pendingCount: Int,
    onClick: () -> Unit
) {
    val container = when {
        !isSignedIn -> MaterialTheme.colorScheme.surfaceVariant
        pendingCount > 0 -> MaterialTheme.colorScheme.tertiaryContainer
        else -> MaterialTheme.colorScheme.primaryContainer
    }
    val content = when {
        !isSignedIn -> MaterialTheme.colorScheme.onSurfaceVariant
        pendingCount > 0 -> MaterialTheme.colorScheme.onTertiaryContainer
        else -> MaterialTheme.colorScheme.onPrimaryContainer
    }

    StratoBadge(
        containerColor = container,
        contentColor = content,
        onClick = onClick
    ) {
        Icon(
            painter = painterResource(
                when {
                    !isSignedIn -> R.drawable.lucide_cloud_off
                    pendingCount > 0 -> R.drawable.lucide_cloud_upload
                    else -> R.drawable.lucide_cloud_check
                }
            ),
            contentDescription = null,
            tint = content,
            modifier = Modifier.size(15.dp)
        )
        Text(
            text = when {
                !isSignedIn -> "Setup"
                pendingCount > 0 -> "$pendingCount pending"
                else -> "Live"
            },
            style = MaterialTheme.typography.labelMedium,
            color = content
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VaultEmptyStateCard(
    isSignedIn: Boolean,
    hasFilters: Boolean,
    advice: String,
    onOpenQuickCapture: () -> Unit,
    onOpenSettings: () -> Unit,
    onClearFilters: () -> Unit
) {
    StratoSurface(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp, vertical = 30.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            StratoIconTile(icon = R.drawable.lucide_bookmark, size = 44.dp)

            Text(
                text = if (hasFilters) "No matching references" else "Nothing saved here yet",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onSurface,
                textAlign = TextAlign.Center
            )
            Text(
                text = when {
                    hasFilters -> advice
                    !isSignedIn -> "Save links, notes, and screenshots on this device now, or sign in via Settings to sync."
                    else -> "Tap Save below, share from any app, or turn on the edge tab."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.padding(top = 6.dp)
            ) {
                if (hasFilters) {
                    FilledTonalButton(
                        onClick = onClearFilters,
                        shape = MaterialTheme.shapes.medium
                    ) {
                        Text("Clear filters")
                    }
                } else {
                    Button(
                        onClick = onOpenQuickCapture,
                        shape = MaterialTheme.shapes.medium,
                        modifier = Modifier.testTag("empty_quick_capture_button")
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.lucide_plus),
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(stringResource(R.string.save_sheet_save))
                    }
                    if (!isSignedIn) {
                        OutlinedButton(
                            onClick = onOpenSettings,
                            shape = MaterialTheme.shapes.medium,
                            border = stratoControlBorder(),
                            modifier = Modifier.testTag("empty_connect_supabase_button")
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.lucide_settings),
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Settings")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CreateCollectionDialog(
    onDismiss: () -> Unit,
    onCreate: (String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.extraLarge),
        shape = MaterialTheme.shapes.extraLarge,
        containerColor = MaterialTheme.colorScheme.surface,
        tonalElevation = 0.dp,
        title = { Text("New Collection") },
        text = {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Collection name") },
                placeholder = { Text("Design, Recipes, Research…") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        },
        confirmButton = {
            Button(
                onClick = { onCreate(name.trim()) },
                enabled = name.trim().isNotEmpty(),
                shape = MaterialTheme.shapes.medium
            ) {
                Text("Create")
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                shape = MaterialTheme.shapes.medium
            ) {
                Text("Cancel")
            }
        }
    )
}
