package app.strato.ui.settings

import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.strato.BuildConfig
import app.strato.R
import app.strato.data.prefs.AppSettings
import app.strato.service.ScreenshotObserver
import app.strato.ui.UpdateDialogState
import app.strato.ui.components.StratoBadge
import app.strato.ui.components.StratoSurface
import app.strato.ui.components.stratoControlBorder
import app.strato.ui.components.stratoFilterChipBorder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val tokenExpiryDateFormat = object : ThreadLocal<SimpleDateFormat>() {
    override fun initialValue(): SimpleDateFormat =
        SimpleDateFormat("MMM d, HH:mm", Locale.getDefault())
}

/** Resetting happens on the web, so the emailed link works on any device. Null when no web app is set. */
internal fun passwordResetUrl(webAppUrl: String): String? =
    webAppUrl.trim().trimEnd('/').takeIf { it.startsWith("https://") }?.let { "$it/?reset=1" }

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(
    settings: AppSettings,
    isAuthBusy: Boolean,
    updateState: UpdateDialogState,
    bottomContentPadding: Dp = 112.dp,
    onSignIn: (String, String, () -> Unit) -> Unit,
    onRefreshToken: () -> Unit,
    onSignOut: () -> Unit,
    onToggleScreenshotPrompt: (Boolean) -> Unit,
    onSelectThemeMode: (String) -> Unit,
    onSaveUpdatePrefs: (String, Boolean) -> Unit,
    onCheckUpdatesNow: (String?) -> Unit,
    modifier: Modifier = Modifier,
    passwordResetUrl: String? = passwordResetUrl(BuildConfig.WEB_APP_URL)
) {
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current
    val focusManager = LocalFocusManager.current
    val syncedColor = MaterialTheme.colorScheme.primary

    var email by remember { mutableStateOf(settings.userEmail) }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }

    var githubEndpoint by remember { mutableStateOf(settings.githubReleaseEndpoint) }
    var checkOnLaunch by remember { mutableStateOf(settings.checkUpdatesOnLaunch) }
    var showSchemaReference by remember { mutableStateOf(false) }

    LaunchedEffect(settings.githubReleaseEndpoint, settings.checkUpdatesOnLaunch) {
        if (githubEndpoint.isBlank() && settings.githubReleaseEndpoint.isNotBlank()) {
            githubEndpoint = settings.githubReleaseEndpoint
        }
        checkOnLaunch = settings.checkUpdatesOnLaunch
    }

    val mediaPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            onToggleScreenshotPrompt(true)
        }
    }

    val canSignIn = !isAuthBusy && settings.isSupabaseConfigured &&
        email.isNotBlank() && password.isNotBlank()

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 16.dp,
            end = 16.dp,
            top = 12.dp,
            bottom = bottomContentPadding
        ),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item(key = "settings_header") {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = "Setup & Settings",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onBackground
                )
                Text(
                    text = "Manage your Supabase session, appearance, and updates.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        item(key = "supabase_config_card") {
            val hostLabel = remember(settings.normalizedSupabaseUrl) {
                runCatching { Uri.parse(settings.normalizedSupabaseUrl).host }
                    .getOrNull()
                    ?.takeIf { it.isNotBlank() }
                    ?: settings.normalizedSupabaseUrl
            }

            SettingsSection(title = "Connection") {
                StratoSurface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("settings_supabase_status_card")
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        // The badge drops to its own line at large font sizes instead of squeezing the title.
                        FlowRow(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            itemVerticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Icon(
                                    painter = painterResource(
                                        if (settings.isSupabaseConfigured) {
                                            R.drawable.lucide_database
                                        } else {
                                            R.drawable.lucide_triangle_alert
                                        }
                                    ),
                                    contentDescription = null,
                                    tint = if (settings.isSupabaseConfigured) {
                                        syncedColor
                                    } else {
                                        MaterialTheme.colorScheme.tertiary
                                    }
                                )
                                Text(
                                    text = "Supabase Project",
                                    style = MaterialTheme.typography.titleMedium
                                )
                            }

                            StratoBadge(
                                containerColor = if (settings.isSupabaseConfigured) {
                                    MaterialTheme.colorScheme.primaryContainer
                                } else {
                                    MaterialTheme.colorScheme.tertiaryContainer
                                },
                                contentColor = if (settings.isSupabaseConfigured) {
                                    MaterialTheme.colorScheme.onPrimaryContainer
                                } else {
                                    MaterialTheme.colorScheme.onTertiaryContainer
                                }
                            ) {
                                Text(
                                    text = if (settings.isSupabaseConfigured) "Configured" else "Secrets Needed",
                                    style = MaterialTheme.typography.labelSmall
                                )
                            }
                        }

                        if (settings.isSupabaseConfigured) {
                            Surface(
                                shape = MaterialTheme.shapes.medium,
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Text(
                                        text = hostLabel,
                                        style = MaterialTheme.typography.labelMedium.copy(fontFamily = FontFamily.Monospace),
                                        color = MaterialTheme.colorScheme.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "Loaded from build secrets.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        } else {
                            Surface(
                                shape = MaterialTheme.shapes.medium,
                                color = MaterialTheme.colorScheme.tertiaryContainer,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = "Set SUPABASE_URL and SUPABASE_ANON_KEY in apps/android/.env, then rebuild.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onTertiaryContainer,
                                    modifier = Modifier.padding(12.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        item(key = "supabase_auth_card") {
            SettingsSection(title = "Account") {
                StratoSurface(
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                painter = painterResource(
                                    if (settings.isSignedIn) R.drawable.lucide_shield_check else R.drawable.lucide_user
                                ),
                                contentDescription = null,
                                tint = if (settings.isSignedIn) syncedColor else MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = if (settings.isSignedIn) "Account Session" else "Sign In",
                                style = MaterialTheme.typography.titleMedium
                            )
                        }

                        if (settings.isSignedIn) {
                            val expiryText = remember(settings.tokenExpiresAtMillis) {
                                if (settings.tokenExpiresAtMillis > 0L) {
                                    tokenExpiryDateFormat.get()?.format(Date(settings.tokenExpiresAtMillis)) ?: "Active"
                                } else "Active"
                            }
                            Surface(
                                shape = MaterialTheme.shapes.medium,
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Text(
                                        text = settings.userEmail.ifBlank { "Signed-in account" },
                                        style = MaterialTheme.typography.titleSmall,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "ID: ${settings.userId}",
                                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "Token renews automatically • Expires $expiryText",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                FilledTonalButton(
                                    onClick = onRefreshToken,
                                    enabled = !isAuthBusy,
                                    shape = MaterialTheme.shapes.medium,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("settings_refresh_jwt_button")
                                ) {
                                    Icon(
                                        painter = painterResource(R.drawable.lucide_refresh_cw),
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Refresh", maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                OutlinedButton(
                                    onClick = onSignOut,
                                    enabled = !isAuthBusy,
                                    border = stratoControlBorder(),
                                    shape = MaterialTheme.shapes.medium,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("settings_sign_out_button")
                                ) {
                                    Icon(
                                        painter = painterResource(R.drawable.lucide_log_out),
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Sign Out", maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        } else {
                            Text(
                                text = "Use the same email and password as on the web to sync your library.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )

                            OutlinedTextField(
                                value = email,
                                onValueChange = { email = it },
                                label = { Text("Email") },
                                singleLine = true,
                                shape = MaterialTheme.shapes.medium,
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.Email,
                                    imeAction = ImeAction.Next
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("settings_email_input")
                            )

                            @Suppress("DEPRECATION")
                            OutlinedTextField(
                                value = password,
                                onValueChange = { password = it },
                                label = { Text("Password") },
                                singleLine = true,
                                shape = MaterialTheme.shapes.medium,
                                visualTransformation = if (showPassword) {
                                    VisualTransformation.None
                                } else {
                                    PasswordVisualTransformation()
                                },
                                trailingIcon = {
                                    IconButton(onClick = { showPassword = !showPassword }) {
                                        Icon(
                                            painter = painterResource(
                                                if (showPassword) R.drawable.lucide_eye_off else R.drawable.lucide_eye
                                            ),
                                            contentDescription = if (showPassword) "Hide password" else "Show password"
                                        )
                                    }
                                },
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.Password,
                                    imeAction = ImeAction.Done
                                ),
                                keyboardActions = KeyboardActions(
                                    onDone = {
                                        focusManager.clearFocus()
                                        if (canSignIn) {
                                            onSignIn(email, password) { password = "" }
                                        }
                                    }
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("settings_password_input")
                            )

                            Button(
                                onClick = {
                                    focusManager.clearFocus()
                                    onSignIn(email, password) { password = "" }
                                },
                                enabled = canSignIn,
                                shape = MaterialTheme.shapes.medium,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .testTag("settings_sign_in_button")
                            ) {
                                if (isAuthBusy) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(18.dp),
                                        strokeWidth = 2.dp,
                                        color = MaterialTheme.colorScheme.onPrimary
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Signing in…")
                                } else {
                                    Icon(
                                        painter = painterResource(R.drawable.lucide_log_in),
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Sign In")
                                }
                            }

                            if (passwordResetUrl != null) {
                                TextButton(
                                    onClick = {
                                        runCatching { uriHandler.openUri(passwordResetUrl) }.onFailure {
                                            Toast.makeText(
                                                context,
                                                "Couldn't open a browser. Go to $passwordResetUrl",
                                                Toast.LENGTH_LONG
                                            ).show()
                                        }
                                    },
                                    shape = MaterialTheme.shapes.medium,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 48.dp)
                                        .testTag("settings_forgot_password")
                                ) {
                                    Text("Forgot password?")
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Icon(
                                        painter = painterResource(R.drawable.lucide_external_link),
                                        contentDescription = "Opens in your browser",
                                        modifier = Modifier.size(16.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        item(key = "appearance_capture_card") {
            SettingsSection(title = "Preferences") {
                StratoSurface(
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(end = 12.dp)
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.lucide_camera),
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary
                                )
                                Column {
                                    Text(
                                        text = "Screenshot Auto-Prompt",
                                        style = MaterialTheme.typography.titleSmall
                                    )
                                    Text(
                                        text = "Show a ready badge on the edge bubble after screenshots",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            Switch(
                                checked = settings.screenshotAutoPromptEnabled &&
                                    ScreenshotObserver.hasMediaReadPermission(context),
                                onCheckedChange = { want ->
                                    if (want) {
                                        if (ScreenshotObserver.hasMediaReadPermission(context)) {
                                            onToggleScreenshotPrompt(true)
                                        } else {
                                            mediaPermissionLauncher.launch(ScreenshotObserver.requiredPermission())
                                        }
                                    } else {
                                        onToggleScreenshotPrompt(false)
                                    }
                                },
                                modifier = Modifier.testTag("settings_screenshot_prompt_switch")
                            )
                        }

                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.lucide_palette),
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary
                                )
                                Text(
                                    text = "Theme",
                                    style = MaterialTheme.typography.titleSmall
                                )
                            }

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                listOf("system" to "System", "light" to "Light", "dark" to "Dark").forEach { (key, label) ->
                                    FilterChip(
                                        selected = settings.themeMode == key,
                                        onClick = { onSelectThemeMode(key) },
                                        label = { Text(label) },
                                        border = stratoFilterChipBorder(settings.themeMode == key)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        item(key = "updates_card") {
            SettingsSection(title = "Updates") {
                StratoSurface(
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.lucide_download),
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Column {
                                Text(
                                    text = "App Updates",
                                    style = MaterialTheme.typography.titleMedium
                                )
                                Text(
                                    text = "v${BuildConfig.VERSION_NAME} (code ${BuildConfig.VERSION_CODE})",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        OutlinedTextField(
                            value = githubEndpoint,
                            onValueChange = { githubEndpoint = it },
                            label = { Text("GitHub Repo or Releases URL") },
                            placeholder = { Text("owner/repo") },
                            singleLine = true,
                            shape = MaterialTheme.shapes.medium,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Uri,
                                imeAction = ImeAction.Done
                            ),
                            keyboardActions = KeyboardActions(
                                onDone = {
                                    focusManager.clearFocus()
                                    onSaveUpdatePrefs(githubEndpoint, checkOnLaunch)
                                    onCheckUpdatesNow(githubEndpoint)
                                }
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("settings_github_endpoint_input")
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = "Check on app launch",
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(end = 12.dp)
                            )
                            Switch(
                                checked = checkOnLaunch,
                                onCheckedChange = { enabled ->
                                    checkOnLaunch = enabled
                                    onSaveUpdatePrefs(githubEndpoint, enabled)
                                },
                                modifier = Modifier.testTag("settings_check_updates_launch_switch")
                            )
                        }

                        if (!updateState.lastCheckStatus.isNullOrBlank()) {
                            Text(
                                text = updateState.lastCheckStatus,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            OutlinedButton(
                                onClick = { onSaveUpdatePrefs(githubEndpoint, checkOnLaunch) },
                                border = stratoControlBorder(),
                                shape = MaterialTheme.shapes.medium,
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Save", maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Button(
                                onClick = {
                                    onSaveUpdatePrefs(githubEndpoint, checkOnLaunch)
                                    onCheckUpdatesNow(githubEndpoint)
                                },
                                enabled = !updateState.isChecking,
                                shape = MaterialTheme.shapes.medium,
                                modifier = Modifier
                                    .weight(1.4f)
                                    .testTag("settings_check_updates_button")
                            ) {
                                if (updateState.isChecking) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(16.dp),
                                        strokeWidth = 2.dp,
                                        color = MaterialTheme.colorScheme.onPrimary
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("Checking…", maxLines = 1, overflow = TextOverflow.Ellipsis)
                                } else {
                                    Text("Check Updates", maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }
            }
        }

        item(key = "schema_reference_card") {
            StratoSurface(
                onClick = { showSchemaReference = !showSchemaReference },
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.lucide_code_xml),
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = "Supabase Schema Reference",
                                style = MaterialTheme.typography.titleSmall
                            )
                        }
                        Icon(
                            painter = painterResource(
                                if (showSchemaReference) R.drawable.lucide_chevron_up else R.drawable.lucide_chevron_down
                            ),
                            contentDescription = if (showSchemaReference) "Collapse schema" else "Expand schema"
                        )
                    }

                    AnimatedVisibility(visible = showSchemaReference) {
                        Surface(
                            shape = MaterialTheme.shapes.medium,
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = """
                                    Tables:
                                    • collections (id, user_id, name, color, icon, created_at)
                                    • items (id, user_id, type, title, url, content, image_url, collection_id, tags text[], created_at)

                                    Storage bucket:
                                    • media  →  {user_id}/{timestamp}-{filename}
                                """.trimIndent(),
                                style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsSection(
    title: String,
    content: @Composable () -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = title,
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 4.dp)
        )
        content()
    }
}
