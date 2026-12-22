package app.strato.ui.components

import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import app.strato.R
import app.strato.data.local.CollectionEntity
import app.strato.data.local.MAX_NOTE_LENGTH
import app.strato.data.local.MAX_TITLE_LENGTH
import app.strato.data.local.capped
import app.strato.data.local.parseTags
import app.strato.data.util.ClipboardInspector
import coil.compose.AsyncImage

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun CaptureCardContent(
    textOrUrl: String,
    onTextOrUrlChange: (String) -> Unit,
    imageUri: Uri?,
    onClearImage: () -> Unit,
    title: String,
    onTitleChange: (String) -> Unit,
    collections: List<CollectionEntity>,
    selectedCollectionId: String?,
    onSelectCollection: (String?) -> Unit,
    tagsText: String,
    onTagsTextChange: (String) -> Unit,
    note: String,
    onNoteChange: (String) -> Unit,
    isSaving: Boolean,
    errorMessage: String?,
    onPasteClick: () -> Unit,
    onSaveClick: () -> Unit,
    onDismiss: () -> Unit,
    onPickPhotoClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    val isPlainTextNote = remember(textOrUrl, imageUri) {
        imageUri == null && textOrUrl.isNotBlank() && ClipboardInspector.extractFirstUrl(textOrUrl) == null
    }
    val isLink = remember(textOrUrl, imageUri) {
        imageUri == null && ClipboardInspector.extractFirstUrl(textOrUrl) != null
    }
    // A note already typed stays visible, so nothing is ever saved from a hidden field.
    val showNote = !isPlainTextNote || note.isNotBlank()
    // With an image, the preview replaces the text field unless there is text that would be saved.
    var showContentField by remember(imageUri) { mutableStateOf(imageUri == null || textOrUrl.isNotBlank()) }
    if (textOrUrl.isNotBlank()) showContentField = true
    val parsedTags = remember(tagsText) { parseTags(tagsText) }
    val canSave = !isSaving && (textOrUrl.isNotBlank() || imageUri != null)
    val fieldShape = MaterialTheme.shapes.medium

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.extraLarge,
        color = MaterialTheme.colorScheme.surface,
        contentColor = MaterialTheme.colorScheme.onSurface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = stringResource(R.string.save_sheet_heading),
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier
                        .weight(1f)
                        .semantics { heading() }
                )
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier.testTag("capture_close_button")
                ) {
                    Icon(
                        painter = painterResource(R.drawable.lucide_x),
                        contentDescription = stringResource(R.string.save_sheet_close),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (imageUri != null) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(160.dp)
                        .clip(MaterialTheme.shapes.large)
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                ) {
                    AsyncImage(
                        model = imageUri,
                        contentDescription = stringResource(R.string.save_sheet_image_preview),
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                    FilledIconButton(
                        onClick = onClearImage,
                        colors = IconButtonDefaults.filledIconButtonColors(
                            containerColor = MaterialTheme.colorScheme.inverseSurface,
                            contentColor = MaterialTheme.colorScheme.inverseOnSurface
                        ),
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(4.dp)
                            .size(48.dp)
                            .testTag("capture_clear_image_button")
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.lucide_x),
                            contentDescription = stringResource(R.string.save_sheet_remove_image),
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }

            Column {
                if (showContentField) {
                    OutlinedTextField(
                        value = textOrUrl,
                        onValueChange = onTextOrUrlChange,
                        label = { Text(stringResource(R.string.save_sheet_content)) },
                        shape = fieldShape,
                        minLines = 2,
                        maxLines = 5,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("capture_url_note_input")
                    )
                }
                // Wraps instead of clipping at large font sizes.
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    TextButton(
                        onClick = onPasteClick,
                        modifier = Modifier.testTag("capture_paste_button")
                    ) {
                        Icon(painterResource(R.drawable.lucide_clipboard_paste), contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(stringResource(R.string.save_sheet_paste))
                    }
                    if (onPickPhotoClick != null) {
                        TextButton(
                            onClick = onPickPhotoClick,
                            modifier = Modifier.testTag("capture_pick_photo_button")
                        ) {
                            Icon(painterResource(R.drawable.lucide_image), contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(stringResource(R.string.save_sheet_photo))
                        }
                    }
                    if (textOrUrl.isNotEmpty()) {
                        TextButton(
                            onClick = { onTextOrUrlChange("") },
                            modifier = Modifier.testTag("capture_clear_text_button")
                        ) {
                            Text(stringResource(R.string.save_sheet_clear))
                        }
                    }
                }
            }

            OutlinedTextField(
                value = title,
                onValueChange = { onTitleChange(it.capped(MAX_TITLE_LENGTH)) },
                label = { Text(stringResource(R.string.save_sheet_title)) },
                supportingText = if (isLink && title.isEmpty()) {
                    { Text(stringResource(R.string.save_sheet_title_auto_hint)) }
                } else null,
                shape = fieldShape,
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Sentences,
                    imeAction = ImeAction.Next
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("capture_title_input")
            )

            if (showNote) {
                OutlinedTextField(
                    value = note,
                    onValueChange = { onNoteChange(it.take(MAX_NOTE_LENGTH)) },
                    label = { Text(stringResource(R.string.save_sheet_note)) },
                    shape = fieldShape,
                    minLines = 2,
                    maxLines = 4,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("capture_note_input")
                )
            }

            var collectionMenuOpen by remember { mutableStateOf(false) }
            val inbox = stringResource(R.string.save_sheet_inbox)
            ExposedDropdownMenuBox(
                expanded = collectionMenuOpen,
                onExpandedChange = { collectionMenuOpen = it }
            ) {
                OutlinedTextField(
                    value = collections.firstOrNull { it.id == selectedCollectionId }?.name ?: inbox,
                    onValueChange = {},
                    readOnly = true,
                    singleLine = true,
                    label = { Text(stringResource(R.string.save_sheet_collection)) },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = collectionMenuOpen) },
                    shape = fieldShape,
                    modifier = Modifier
                        .menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable)
                        .fillMaxWidth()
                        .testTag("capture_collections_row")
                )
                ExposedDropdownMenu(
                    expanded = collectionMenuOpen,
                    onDismissRequest = { collectionMenuOpen = false },
                    containerColor = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    DropdownMenuItem(
                        text = { Text(inbox) },
                        onClick = {
                            onSelectCollection(null)
                            collectionMenuOpen = false
                        }
                    )
                    collections.forEach { collection ->
                        DropdownMenuItem(
                            text = { Text(collection.name) },
                            onClick = {
                                onSelectCollection(collection.id)
                                collectionMenuOpen = false
                            }
                        )
                    }
                }
            }

            OutlinedTextField(
                value = tagsText,
                onValueChange = onTagsTextChange,
                label = { Text(stringResource(R.string.save_sheet_tags)) },
                supportingText = { Text(stringResource(R.string.save_sheet_tags_hint)) },
                shape = fieldShape,
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { if (canSave) onSaveClick() }),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("capture_tags_input")
            )

            if (parsedTags.isNotEmpty()) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    parsedTags.forEach { tag ->
                        val removeLabel = stringResource(R.string.save_sheet_remove_tag, tag)
                        AssistChip(
                            onClick = { onTagsTextChange(parsedTags.filterNot { it == tag }.joinToString(", ")) },
                            label = { Text("#$tag") },
                            border = stratoAssistChipBorder(),
                            trailingIcon = {
                                Icon(
                                    painter = painterResource(R.drawable.lucide_x),
                                    contentDescription = removeLabel,
                                    modifier = Modifier.size(14.dp)
                                )
                            }
                        )
                    }
                }
            }

            Column {
                // Always composed so that a new error is a change inside a live region.
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .semantics { liveRegion = LiveRegionMode.Polite }
                ) {
                    if (!errorMessage.isNullOrBlank()) {
                        Surface(
                            shape = fieldShape,
                            color = MaterialTheme.colorScheme.errorContainer,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 8.dp)
                        ) {
                            Text(
                                text = errorMessage,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                            )
                        }
                    }
                }

                Button(
                    onClick = onSaveClick,
                    enabled = canSave,
                    // Progress text must stay readable while the button is disabled.
                    colors = if (isSaving) {
                        ButtonDefaults.buttonColors(
                            disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant,
                            disabledContentColor = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        ButtonDefaults.buttonColors()
                    },
                    shape = fieldShape,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 52.dp)
                        .testTag("capture_save_button")
                ) {
                    if (isSaving) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = LocalContentColor.current
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(stringResource(R.string.save_sheet_saving))
                    } else {
                        Text(stringResource(R.string.save_sheet_save))
                    }
                }
            }
        }
    }
}
