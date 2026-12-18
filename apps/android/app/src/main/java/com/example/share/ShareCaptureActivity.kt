package com.example.share

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.IntentCompat
import com.example.ClipVaultApp
import com.example.data.prefs.AppSettings
import com.example.data.util.ClipboardInspector
import com.example.data.util.ClipboardPayload
import com.example.ui.components.CaptureCardContent
import com.example.ui.theme.ClipVaultTheme
import kotlinx.coroutines.launch

/**
 * Handles Android Share Sheet (ACTION_SEND) intents for text/plain (URLs/notes) and image MIME
 * types (screenshots/photos) in a compact translucent Material 3 capture dialog.
 */
class ShareCaptureActivity : ComponentActivity() {

    private var sharedTextState by mutableStateOf("")
    private var sharedSubjectState by mutableStateOf<String?>(null)
    private var sharedImageState by mutableStateOf<Uri?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val container = (application as ClipVaultApp).container
        applyIncomingIntent(intent)

        setContent {
            val settings by container.settingsDataStore.settingsFlow.collectAsState(initial = AppSettings())
            val collections by container.vaultRepository.collectionsFlow.collectAsState(initial = emptyList())
            val scope = rememberCoroutineScope()

            var selectedCollectionId by remember { mutableStateOf<String?>(null) }
            var tagsText by remember { mutableStateOf("") }
            var isSaving by remember { mutableStateOf(false) }
            var errorMessage by remember { mutableStateOf<String?>(null) }

            ClipVaultTheme(
                themeMode = settings.themeMode,
                dynamicColor = settings.dynamicColorEnabled
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .clickable(
                            indication = null,
                            interactionSource = remember { MutableInteractionSource() }
                        ) { finish() }
                        .statusBarsPadding()
                        .imePadding()
                        .navigationBarsPadding()
                        .padding(horizontal = 12.dp, vertical = 12.dp),
                    contentAlignment = Alignment.BottomCenter
                ) {
                    Box(
                        modifier = Modifier
                            .widthIn(max = 520.dp)
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .clickable(
                                indication = null,
                                interactionSource = remember { MutableInteractionSource() }
                            ) { /* consume clicks inside card */ }
                    ) {
                        CaptureCardContent(
                            headerTitle = "Save to Strato",
                            headerSubtitle = if (sharedImageState != null) {
                                "Shared image"
                            } else {
                                "Shared item"
                            },
                            textOrUrl = sharedTextState,
                            onTextOrUrlChange = {
                                sharedTextState = it
                                errorMessage = null
                            },
                            imageUri = sharedImageState,
                            onClearImage = { sharedImageState = null },
                            collections = collections,
                            selectedCollectionId = selectedCollectionId,
                            onSelectCollection = { selectedCollectionId = it },
                            tagsText = tagsText,
                            onTagsTextChange = { tagsText = it },
                            isSaving = isSaving,
                            errorMessage = errorMessage,
                            onPasteClick = {
                                when (val clip = ClipboardInspector.inspect(this@ShareCaptureActivity)) {
                                    is ClipboardPayload.Image -> sharedImageState = clip.uri
                                    is ClipboardPayload.Url -> sharedTextState = clip.fullText
                                    is ClipboardPayload.Text -> sharedTextState = clip.text
                                    ClipboardPayload.Empty -> Toast.makeText(
                                        this@ShareCaptureActivity,
                                        "Clipboard is empty",
                                        Toast.LENGTH_SHORT
                                    ).show()
                                }
                            },
                            onSaveClick = {
                                if (isSaving) return@CaptureCardContent
                                isSaving = true
                                errorMessage = null
                                scope.launch {
                                    val res = container.vaultRepository.enqueueCapture(
                                        rawTextOrUrl = sharedTextState,
                                        title = sharedSubjectState,
                                        imageUri = sharedImageState,
                                        collectionId = selectedCollectionId,
                                        tagsInput = tagsText
                                    )
                                    isSaving = false
                                    res.onSuccess {
                                        Toast.makeText(
                                            this@ShareCaptureActivity,
                                            "Saved to Strato",
                                            Toast.LENGTH_SHORT
                                        ).show()
                                        finish()
                                    }.onFailure { err ->
                                        errorMessage = err.message ?: "Failed to save capture"
                                    }
                                }
                            },
                            onDismiss = { finish() }
                        )
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        applyIncomingIntent(intent)
    }

    private fun applyIncomingIntent(intent: Intent?) {
        sharedTextState = extractSharedText(intent)
        sharedSubjectState = intent?.getStringExtra(Intent.EXTRA_SUBJECT)?.trim()
        sharedImageState = extractSharedImageUri(intent)
    }

    private fun extractSharedText(intent: Intent?): String {
        if (intent?.action != Intent.ACTION_SEND) return ""
        return intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
    }

    private fun extractSharedImageUri(intent: Intent?): Uri? {
        if (intent?.action != Intent.ACTION_SEND) return null
        val type = intent.type.orEmpty()
        if (!type.startsWith("image/")) return null
        return IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
    }
}
