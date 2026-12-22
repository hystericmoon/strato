package app.strato.ui.vault

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.BubbleChart
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Clear
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.CloudSync
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.NoteAlt
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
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
import androidx.compose.runtime.getValue
import app.strato.R
import app.strato.StratoApp
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import coil.compose.AsyncImage
import app.strato.data.local.CaptureItemEntity
import app.strato.data.local.CaptureType
import app.strato.data.local.CollectionEntity
import app.strato.data.local.SyncStatus
import app.strato.data.prefs.AppSettings
import app.strato.ui.VaultFilterState
import app.strato.ui.components.LiquidGlassBadge
import app.strato.ui.components.LiquidGlassSurface
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val vaultItemDateFormat = object : ThreadLocal<SimpleDateFormat>() {
    override fun initialValue(): SimpleDateFormat =
        SimpleDateFormat("MMM d · HH:mm", Locale.getDefault())
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun VaultScreen(
    settings: AppSettings,
    collections: List<CollectionEntity>,
    items: List<CaptureItemEntity>,
    pendingCount: Int,
    filterState: VaultFilterState,
    isRefreshing: Boolean,
    isBubbleRunning: Boolean,
    bottomContentPadding: Dp = 112.dp,
    onRefresh: () -> Unit,
    onQueryChange: (String) -> Unit,
    onSelectCollection: (String?) -> Unit,
    onSelectType: (String?) -> Unit,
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

    PullToRefreshBox(
        isRefreshing = isRefreshing,
        onRefresh = onRefresh,
        modifier = modifier.fillMaxSize()
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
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
                                !settings.isSignedIn -> "Local vault • Sign in to sync"
                                pendingCount > 0 -> "$pendingCount queued for sync"
                                else -> settings.userEmail.ifBlank { "Synced with Supabase" }
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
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
                                imageVector = Icons.Rounded.Sync,
                                contentDescription = "Sync now",
                                tint = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
            }

            item(key = "bubble_banner") {
                val bannerTitleColor = if (isBubbleRunning) {
                    MaterialTheme.colorScheme.onPrimaryContainer
                } else {
                    MaterialTheme.colorScheme.onSurface
                }
                val bannerSubtitleColor = if (isBubbleRunning) {
                    MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f)
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                }
                val bannerActionColor = if (isBubbleRunning) {
                    MaterialTheme.colorScheme.onPrimaryContainer
                } else {
                    MaterialTheme.colorScheme.primary
                }

                LiquidGlassSurface(
                    onClick = onOpenCaptureHub,
                    shape = MaterialTheme.shapes.large,
                    tint = if (isBubbleRunning) {
                        MaterialTheme.colorScheme.primaryContainer
                    } else {
                        MaterialTheme.colorScheme.surfaceContainerHigh
                    },
                    glassAlpha = 0.84f,
                    shadowElevation = 0.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("vault_bubble_status_card")
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = if (isBubbleRunning) {
                                    MaterialTheme.colorScheme.primary
                                } else {
                                    MaterialTheme.colorScheme.secondaryContainer
                                },
                                modifier = Modifier.size(36.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Rounded.BubbleChart,
                                        contentDescription = null,
                                        tint = if (isBubbleRunning) {
                                            MaterialTheme.colorScheme.onPrimary
                                        } else {
                                            MaterialTheme.colorScheme.onSecondaryContainer
                                        },
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                            Column {
                                Text(
                                    text = if (isBubbleRunning) {
                                        "Edge Bubble Active"
                                    } else {
                                        "Floating Save Bubble"
                                    },
                                    style = MaterialTheme.typography.titleSmall,
                                    color = bannerTitleColor
                                )
                                Text(
                                    text = if (isBubbleRunning) {
                                        "Ready to save from clipboard and screenshots"
                                    } else {
                                        "Save links or screenshots from any app"
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = bannerSubtitleColor,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (isBubbleRunning) "Manage" else "Set up",
                            style = MaterialTheme.typography.labelLarge,
                            color = bannerActionColor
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
                    shape = CircleShape,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = 0.88f),
                        unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = 0.74f),
                        unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f)
                    ),
                    placeholder = { Text("Search links, notes, or #tags…") },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Rounded.Search,
                            contentDescription = "Search"
                        )
                    },
                    trailingIcon = {
                        if (filterState.query.isNotEmpty()) {
                            IconButton(onClick = { onQueryChange("") }) {
                                Icon(
                                    imageVector = Icons.Rounded.Clear,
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
                                leadingIcon = if (filterState.selectedCollectionId == null) {
                                    {
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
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
                                leadingIcon = if (selected) {
                                    {
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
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
                                    leadingIcon = {
                                        Icon(
                                            imageVector = Icons.Rounded.Add,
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
                                label = { Text(label) }
                            )
                        }
                    }
                }
            }

            if (items.isEmpty()) {
                item(key = "vault_empty") {
                    VaultEmptyStateCard(
                        isSignedIn = settings.isSignedIn,
                        hasFilters = filterState.query.isNotBlank() ||
                            filterState.selectedCollectionId != null ||
                            filterState.selectedType != null,
                        onOpenQuickCapture = onOpenQuickCapture,
                        onOpenSettings = onOpenSettings,
                        onClearFilters = {
                            onQueryChange("")
                            onSelectCollection(null)
                            onSelectType(null)
                        }
                    )
                }
            } else {
                items(items, key = { it.localId }) { item ->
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
            LiquidGlassSurface(
                shape = MaterialTheme.shapes.extraLarge,
                glassAlpha = 0.94f,
                shadowElevation = 0.dp
            ) {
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
                            shapes = ButtonDefaults.shapes()
                        ) {
                            Text("Close")
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3ExpressiveApi::class)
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

    LiquidGlassSurface(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("vault_item_card_${item.localId}"),
        shape = MaterialTheme.shapes.extraLarge,
        tint = MaterialTheme.colorScheme.surfaceContainerLow,
        glassAlpha = 0.84f,
        shadowElevation = 0.dp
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
                    Surface(
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.primaryContainer,
                        modifier = Modifier.size(30.dp)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = when (item.type) {
                                    CaptureType.LINK -> Icons.Rounded.Link
                                    CaptureType.IMAGE -> Icons.Rounded.Image
                                    else -> Icons.Rounded.NoteAlt
                                },
                                contentDescription = item.type,
                                tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                    if (!collectionName.isNullOrBlank()) {
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.secondaryContainer,
                            modifier = Modifier.weight(1f, fill = false)
                        ) {
                            Text(
                                text = collectionName,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSecondaryContainer,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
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
                        .background(MaterialTheme.colorScheme.surfaceContainerHighest)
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
                    color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.85f)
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
                            imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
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
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.75f)
                        ) {
                            Text(
                                text = "#$tag",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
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
                            shapes = ButtonDefaults.shapes()
                        ) {
                            Text("Retry")
                        }
                    }
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically
            ) {
                val copyTarget = item.url ?: item.description ?: item.imageUrl
                if (!copyTarget.isNullOrBlank()) {
                    IconButton(onClick = { onCopyText(copyTarget) }) {
                        Icon(
                            imageVector = Icons.Rounded.ContentCopy,
                            contentDescription = "Copy to clipboard",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                if (item.syncStatus == SyncStatus.FAILED) {
                    IconButton(onClick = onRetry) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Retry upload",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                IconButton(onClick = onDelete) {
                    Icon(
                        imageVector = Icons.Rounded.DeleteOutline,
                        contentDescription = "Delete item",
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
        SyncStatus.SYNCED -> Icons.Rounded.CloudDone
        SyncStatus.SYNCING -> Icons.Rounded.CloudSync
        SyncStatus.FAILED -> Icons.Rounded.ErrorOutline
        else -> Icons.Rounded.Schedule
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

    LiquidGlassBadge(
        tint = containerColor,
        contentColor = contentColor
    ) {
        Icon(
            imageVector = icon,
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
        !isSignedIn -> MaterialTheme.colorScheme.surfaceContainerHigh
        pendingCount > 0 -> MaterialTheme.colorScheme.tertiaryContainer
        else -> MaterialTheme.colorScheme.primaryContainer
    }
    val content = when {
        !isSignedIn -> MaterialTheme.colorScheme.onSurfaceVariant
        pendingCount > 0 -> MaterialTheme.colorScheme.onTertiaryContainer
        else -> MaterialTheme.colorScheme.onPrimaryContainer
    }

    LiquidGlassBadge(
        tint = container,
        onClick = onClick
    ) {
        Icon(
            imageVector = when {
                !isSignedIn -> Icons.Rounded.CloudOff
                pendingCount > 0 -> Icons.Rounded.CloudSync
                else -> Icons.Rounded.CloudDone
            },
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

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun VaultEmptyStateCard(
    isSignedIn: Boolean,
    hasFilters: Boolean,
    onOpenQuickCapture: () -> Unit,
    onOpenSettings: () -> Unit,
    onClearFilters: () -> Unit
) {
    LiquidGlassSurface(
        shape = RoundedCornerShape(28.dp),
        tint = MaterialTheme.colorScheme.surfaceContainerLow,
        glassAlpha = 0.84f,
        shadowElevation = 0.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp, vertical = 30.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primaryContainer,
                modifier = Modifier.size(64.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.BookmarkBorder,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.size(30.dp)
                    )
                }
            }

            Text(
                text = if (hasFilters) "No matching items" else "Your Strato vault is ready",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onSurface,
                textAlign = TextAlign.Center
            )
            Text(
                text = when {
                    hasFilters -> "Clear your search or switch filters to view saved items."
                    !isSignedIn -> "Save links, notes, and screenshots locally now, or sign in via Settings to sync."
                    else -> "Tap Save below, share from any app, or turn on the edge bubble."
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
                        shapes = ButtonDefaults.shapes()
                    ) {
                        Text("Clear Filters")
                    }
                } else {
                    Button(
                        onClick = onOpenQuickCapture,
                        shapes = ButtonDefaults.shapes(),
                        modifier = Modifier.testTag("empty_quick_capture_button")
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(stringResource(R.string.save_sheet_save))
                    }
                    if (!isSignedIn) {
                        OutlinedButton(
                            onClick = onOpenSettings,
                            shapes = ButtonDefaults.shapes(),
                            modifier = Modifier.testTag("empty_connect_supabase_button")
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Settings,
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

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun CreateCollectionDialog(
    onDismiss: () -> Unit,
    onCreate: (String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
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
                shapes = ButtonDefaults.shapes()
            ) {
                Text("Create")
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                shapes = ButtonDefaults.shapes()
            ) {
                Text("Cancel")
            }
        }
    )
}
