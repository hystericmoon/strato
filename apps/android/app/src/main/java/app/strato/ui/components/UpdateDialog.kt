package app.strato.ui.components

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import app.strato.R
import app.strato.data.remote.UpdateFailure
import app.strato.ui.update.UpdateDialog
import app.strato.ui.update.UpdateStep

private val MIN_TOUCH_TARGET = 48.dp

/** Screen readers hear progress in quarters, not at every percent. */
private const val ANNOUNCE_EVERY_PERCENT = 25

@Composable
fun UpdateDialogView(
    dialog: UpdateDialog,
    onUpdate: () -> Unit,
    onLater: () -> Unit,
    onCancel: () -> Unit,
    onOpenSettings: () -> Unit,
    onInstall: () -> Unit
) {
    val step = dialog.step
    val inProgress = step is UpdateStep.Downloading || step == UpdateStep.Verifying

    AlertDialog(
        // Back means Later, or Cancel while something is running.
        onDismissRequest = { if (inProgress) onCancel() else onLater() },
        // A stray tap outside must not snooze or abort.
        properties = DialogProperties(dismissOnClickOutside = false),
        modifier = Modifier
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.extraLarge)
            .testTag("update_dialog"),
        shape = MaterialTheme.shapes.extraLarge,
        containerColor = MaterialTheme.colorScheme.surface,
        tonalElevation = 0.dp,
        title = {
            Text(
                text = stringResource(if (inProgress) R.string.update_title_progress else R.string.update_title),
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.semantics { heading() }
            )
        },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
            ) {
                when (step) {
                    UpdateStep.Offer -> Offer(dialog)
                    UpdateStep.NeedsPermission -> Message(stringResource(R.string.update_permission))
                    is UpdateStep.Downloading -> Downloading(step.percent)
                    UpdateStep.Verifying -> {
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                        Message(stringResource(R.string.update_verifying))
                    }
                    is UpdateStep.Ready -> Message(stringResource(R.string.update_ready))
                    is UpdateStep.Failed -> Text(
                        text = stringResource(step.failure.message()),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
                    )
                }
            }
        },
        confirmButton = {
            val primary: Pair<Int, () -> Unit>? = when (step) {
                UpdateStep.Offer -> R.string.update_action to onUpdate
                UpdateStep.NeedsPermission -> R.string.update_open_settings to onOpenSettings
                is UpdateStep.Ready -> R.string.update_install to onInstall
                is UpdateStep.Failed -> R.string.update_try_again to onUpdate
                is UpdateStep.Downloading, UpdateStep.Verifying -> null
            }
            if (primary != null) {
                Button(
                    onClick = primary.second,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier
                        .heightIn(min = MIN_TOUCH_TARGET)
                        .testTag("update_primary_button")
                ) {
                    Text(stringResource(primary.first))
                }
            }
        },
        dismissButton = {
            TextButton(
                onClick = if (inProgress) onCancel else onLater,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier
                    .heightIn(min = MIN_TOUCH_TARGET)
                    .testTag(if (inProgress) "update_cancel_button" else "update_later_button")
            ) {
                Text(stringResource(if (inProgress) R.string.update_cancel else R.string.update_later))
            }
        }
    )
}

@Composable
private fun Offer(dialog: UpdateDialog) {
    Text(
        text = stringResource(R.string.update_version, dialog.info.versionName),
        style = MaterialTheme.typography.bodyLarge
    )
    if (dialog.info.notes.isEmpty()) return
    Text(
        text = stringResource(R.string.update_whats_new),
        style = MaterialTheme.typography.titleSmall,
        modifier = Modifier.semantics { heading() }
    )
    dialog.info.notes.forEach { note ->
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.semantics(mergeDescendants = true) {}
        ) {
            Text(
                text = "•",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.clearAndSetSemantics {}
            )
            Text(
                text = note,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun Downloading(percent: Int?) {
    if (percent == null) {
        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
    } else {
        LinearProgressIndicator(progress = { percent / 100f }, modifier = Modifier.fillMaxWidth())
    }
    val visible = if (percent == null) {
        stringResource(R.string.update_downloading)
    } else {
        stringResource(R.string.update_downloading_percent, percent)
    }
    val announced = if (percent == null) {
        visible
    } else {
        stringResource(R.string.update_downloading_percent, percent - percent % ANNOUNCE_EVERY_PERCENT)
    }
    Text(
        text = visible,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.clearAndSetSemantics {
            contentDescription = announced
            liveRegion = LiveRegionMode.Polite
        }
    )
}

@Composable
private fun Message(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
    )
}

private fun UpdateFailure.message(): Int = when (this) {
    UpdateFailure.NO_CONNECTION -> R.string.update_error_connection
    UpdateFailure.INTERRUPTED -> R.string.update_error_interrupted
    UpdateFailure.DAMAGED -> R.string.update_error_damaged
    UpdateFailure.WRONG_SIGNATURE -> R.string.update_error_signature
    UpdateFailure.NO_SPACE -> R.string.update_error_space
    UpdateFailure.DOWNLOAD -> R.string.update_error_download
    UpdateFailure.INSTALLER -> R.string.update_error_installer
}
