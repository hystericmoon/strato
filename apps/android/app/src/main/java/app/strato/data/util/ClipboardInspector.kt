package app.strato.data.util

import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.util.Patterns

sealed class ClipboardPayload {
    data class Image(val uri: Uri, val mimeType: String?) : ClipboardPayload()
    data class Url(val url: String, val fullText: String) : ClipboardPayload()
    data class Text(val text: String) : ClipboardPayload()
    data object Empty : ClipboardPayload()
}

object ClipboardInspector {

    fun inspect(context: Context): ClipboardPayload {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            ?: return ClipboardPayload.Empty

        if (!clipboard.hasPrimaryClip()) return ClipboardPayload.Empty
        val clip = runCatching { clipboard.primaryClip }.getOrNull() ?: return ClipboardPayload.Empty
        if (clip.itemCount == 0) return ClipboardPayload.Empty

        val description = clip.description
        val item = clip.getItemAt(0)

        // 1. Check for image URI or image/* MIME type in clip data
        val uri = item.uri
        if (uri != null) {
            val resolvedType = runCatching { context.contentResolver.getType(uri) }.getOrNull()
            val hasImageMime = (resolvedType?.startsWith("image/") == true) ||
                hasImageMimeType(description)
            if (hasImageMime) {
                return ClipboardPayload.Image(uri = uri, mimeType = resolvedType ?: "image/*")
            }
        }

        // 2. Check for text or URL
        val text = runCatching { item.coerceToText(context)?.toString()?.trim() }.getOrNull()
            .orEmpty()
        if (text.isBlank()) return ClipboardPayload.Empty

        val extractedUrl = extractFirstUrl(text)
        return if (extractedUrl != null) {
            ClipboardPayload.Url(url = extractedUrl, fullText = text)
        } else {
            ClipboardPayload.Text(text = text)
        }
    }

    /**
     * First https URL in [text], or null. Plain http:// is deliberately not accepted (the app
     * only stores https links); a bare domain is promoted to https only if it is the whole text.
     */
    fun extractFirstUrl(text: String): String? {
        val trimmed = text.trim()
        val matcher = Patterns.WEB_URL.matcher(trimmed)
        while (matcher.find()) {
            val found = matcher.group()
            if (found.startsWith("https://", ignoreCase = true)) {
                return found
            }
            if (found.startsWith("http://", ignoreCase = true)) continue
            if (found.equals(trimmed, ignoreCase = true) && found.contains(".")) {
                return "https://$found"
            }
        }
        return null
    }

    private fun hasImageMimeType(description: ClipDescription?): Boolean {
        if (description == null) return false
        for (i in 0 until description.mimeTypeCount) {
            if (description.getMimeType(i).startsWith("image/", ignoreCase = true)) {
                return true
            }
        }
        return false
    }
}
