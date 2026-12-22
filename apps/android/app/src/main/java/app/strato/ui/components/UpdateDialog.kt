package app.strato.ui.components

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import app.strato.BuildConfig
import app.strato.R
import app.strato.data.remote.AppUpdateInfo

@Composable
fun UpdateAvailableDialog(
    updateInfo: AppUpdateInfo,
    downloadProgress: Float?,
    downloadError: String?,
    onDownloadAndInstall: () -> Unit,
    onOpenInBrowser: () -> Unit,
    onDismiss: () -> Unit
) {
    val isDownloading = downloadProgress != null && downloadProgress < 1f

    AlertDialog(
        onDismissRequest = { if (!isDownloading) onDismiss() },
        modifier = Modifier.border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.extraLarge),
        shape = MaterialTheme.shapes.extraLarge,
        containerColor = MaterialTheme.colorScheme.surface,
        tonalElevation = 0.dp,
        icon = {
            Icon(
                painter = painterResource(R.drawable.lucide_download),
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary
            )
        },
        title = {
            Text(
                text = "Update Available (${updateInfo.tagName})",
                style = MaterialTheme.typography.headlineSmall
            )
        },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = "Installed: v${BuildConfig.VERSION_NAME} (code ${BuildConfig.VERSION_CODE}) → New: ${updateInfo.releaseName} (code ${updateInfo.remoteVersionCode})",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary
                )

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 200.dp)
                        .verticalScroll(rememberScrollState())
                ) {
                    Text(
                        text = updateInfo.releaseNotes,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                if (downloadProgress != null) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        LinearProgressIndicator(
                            progress = { downloadProgress },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Text(
                            text = if (downloadProgress < 1f) {
                                "Downloading APK… ${(downloadProgress * 100).toInt()}%"
                            } else {
                                "Download complete — launching installer…"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                if (!downloadError.isNullOrBlank()) {
                    Text(
                        text = downloadError,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        },
        confirmButton = {
            if (!updateInfo.apkDownloadUrl.isNullOrBlank()) {
                Button(
                    onClick = onDownloadAndInstall,
                    enabled = !isDownloading,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.testTag("update_install_button")
                ) {
                    Text(if (isDownloading) "Downloading…" else "Download & Install")
                }
            } else {
                Button(
                    onClick = onOpenInBrowser,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.testTag("update_open_github_button")
                ) {
                    Text("Open Release")
                }
            }
        },
        dismissButton = {
            if (!updateInfo.apkDownloadUrl.isNullOrBlank()) {
                TextButton(
                    onClick = onOpenInBrowser,
                    enabled = !isDownloading,
                    shape = MaterialTheme.shapes.medium
                ) {
                    Text("GitHub")
                }
            }
            TextButton(
                onClick = onDismiss,
                enabled = !isDownloading,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.testTag("update_later_button")
            ) {
                Text("Later")
            }
        }
    )
}
