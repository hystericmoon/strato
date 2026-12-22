package app.strato.data.remote

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import app.strato.BuildConfig
import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

@JsonClass(generateAdapter = true)
data class AppUpdateInfo(
    val versionCode: Int,
    val versionName: String,
    /** "What's new" bullets as plain text. */
    val notes: List<String>,
    val apkUrl: String,
    val apkName: String,
    /** Download URL of the `<apk-name>.sha256` release asset. */
    val sha256Url: String
)

sealed class UpdateCheckResult {
    data class Available(val info: AppUpdateInfo) : UpdateCheckResult()
    data object UpToDate : UpdateCheckResult()

    /** [serverAnswered] is false when the request never got a response (offline). */
    data class Failed(val serverAnswered: Boolean) : UpdateCheckResult()
}

enum class UpdateFailure {
    NO_CONNECTION,
    INTERRUPTED,
    DAMAGED,
    WRONG_SIGNATURE,
    NO_SPACE,
    DOWNLOAD,
    INSTALLER
}

class UpdateException(val failure: UpdateFailure, cause: Throwable? = null) :
    IOException(failure.name, cause)

class AppUpdateManager(
    private val context: Context,
    moshi: Moshi,
    baseClient: OkHttpClient? = null,
    val installedVersionCode: Int = BuildConfig.VERSION_CODE,
    private val freeBytes: (File) -> Long = { it.usableSpace }
) {
    private val client = (baseClient?.newBuilder() ?: OkHttpClient.Builder())
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val releaseAdapter = moshi.adapter(GitHubReleaseDto::class.java)

    private val allowedDownloadHosts = setOf(
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    )

    private val updatesDir: File get() = File(context.cacheDir, "updates")

    suspend fun checkForUpdates(): UpdateCheckResult = withContext(Dispatchers.IO) {
        var answered = false
        try {
            client.newCall(request(LATEST_RELEASE_URL, "application/vnd.github+json")).executeCancellable { response ->
                answered = true
                if (!response.isSuccessful) return@executeCancellable UpdateCheckResult.Failed(true)
                val dto = response.body?.let { releaseAdapter.fromJson(it.source()) }
                    ?: return@executeCancellable UpdateCheckResult.Failed(true)
                parseRelease(dto)
                    ?.takeIf { it.versionCode > installedVersionCode }
                    ?.let { UpdateCheckResult.Available(it) }
                    ?: UpdateCheckResult.UpToDate
            }
        } catch (e: Exception) {
            ensureActive()
            UpdateCheckResult.Failed(answered)
        }
    }

    /** Null unless this is a complete Android release: tag, versionCode, APK and checksum. */
    fun parseRelease(release: GitHubReleaseDto): AppUpdateInfo? {
        if (release.draft || release.prerelease) return null
        val tagCode = androidTag.matchEntire(release.tagName)?.groupValues?.get(1)?.toIntOrNull()
            ?: return null
        val versionCode = versionCodeLine.findAll(release.body.orEmpty()).lastOrNull()
            ?.groupValues?.get(1)?.toIntOrNull()
        if (versionCode != tagCode) return null

        val (apk, versionName) = release.assets.firstNotNullOfOrNull { asset ->
            apkAssetName.matchEntire(asset.name)
                ?.takeIf { isTrustedDownloadUrl(asset.browserDownloadUrl) }
                ?.let { asset to it.groupValues[1] }
        } ?: return null
        val checksum = release.assets.firstOrNull {
            it.name == "${apk.name}.sha256" && isTrustedDownloadUrl(it.browserDownloadUrl)
        } ?: return null

        return AppUpdateInfo(
            versionCode = versionCode,
            versionName = versionName,
            notes = plainNotes(release.body),
            apkUrl = apk.browserDownloadUrl,
            apkName = apk.name,
            sha256Url = checksum.browserDownloadUrl
        )
    }

    /**
     * Downloads the update and refuses to hand it back unless
     *  1. it matches the published `<apk-name>.sha256`, and
     *  2. it is the same package, signed by the same certificate(s) as the installed app.
     * Nothing is left on disk on failure or cancellation. Throws [UpdateException].
     */
    suspend fun downloadVerifiedApk(
        info: AppUpdateInfo,
        onProgress: (percent: Int?) -> Unit = {},
        onVerifying: () -> Unit = {}
    ): File = withContext(Dispatchers.IO) {
        if (!isTrustedDownloadUrl(info.apkUrl) || !isTrustedDownloadUrl(info.sha256Url)) {
            throw UpdateException(UpdateFailure.DOWNLOAD)
        }
        val dir = updatesDir.apply { mkdirs() }
        clearDownloads()
        val safeName = info.apkName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .let { if (it.endsWith(".apk", ignoreCase = true)) it else "$it.apk" }
        val apk = File(dir, safeName)
        val part = File(dir, "$safeName.part")

        // Path confinement check
        if (!apk.canonicalPath.startsWith(dir.canonicalPath + File.separator)) {
            throw UpdateException(UpdateFailure.DOWNLOAD)
        }

        var verified = false
        try {
            val expected = fetchChecksum(info.sha256Url)
            val actual = download(info.apkUrl, part, onProgress)
            onVerifying()
            if (!actual.equals(expected, ignoreCase = true) || !part.renameTo(apk)) {
                throw UpdateException(UpdateFailure.DAMAGED)
            }
            verifySigningCertificate(apk)
            ensureActive()
            verified = true
            apk
        } catch (e: Exception) {
            // A cancelled call surfaces as an IOException; report it as the cancellation it is.
            ensureActive()
            throw e as? UpdateException ?: UpdateException(UpdateFailure.DOWNLOAD, e)
        } finally {
            part.delete()
            if (!verified) apk.delete()
        }
    }

    private fun request(url: String, accept: String? = null): Request = Request.Builder()
        .url(url)
        .header("User-Agent", USER_AGENT)
        .apply { if (accept != null) header("Accept", accept) }
        .get()
        .build()

    /** Runs the blocking call so that cancelling the coroutine also aborts the transfer. */
    private suspend fun <T> Call.executeCancellable(block: (Response) -> T): T = coroutineScope {
        val canceller = launch(start = CoroutineStart.UNDISPATCHED) {
            try {
                awaitCancellation()
            } finally {
                cancel()
            }
        }
        try {
            execute().use(block)
        } finally {
            canceller.cancel()
        }
    }

    private suspend fun fetchChecksum(url: String): String {
        var answered = false
        try {
            return client.newCall(request(url)).executeCancellable { response ->
                answered = true
                if (!response.isSuccessful) throw UpdateException(UpdateFailure.DOWNLOAD)
                // Checksum files are tiny; cap what we read.
                val source = response.body?.source() ?: throw UpdateException(UpdateFailure.DOWNLOAD)
                source.request(4096)
                parseSha256Token(source.buffer.readUtf8(minOf(source.buffer.size, 4096L)))
                    ?: throw UpdateException(UpdateFailure.DAMAGED)
            }
        } catch (e: UpdateException) {
            throw e
        } catch (e: IOException) {
            throw UpdateException(
                if (answered) UpdateFailure.INTERRUPTED else UpdateFailure.NO_CONNECTION, e
            )
        }
    }

    /** Writes [url] to [target] and returns the SHA-256 of what was received. */
    private suspend fun download(url: String, target: File, onProgress: (Int?) -> Unit): String {
        var answered = false
        val digest = MessageDigest.getInstance("SHA-256")
        try {
            client.newCall(request(url)).executeCancellable { response ->
                answered = true
                if (!response.isSuccessful) throw UpdateException(UpdateFailure.DOWNLOAD)
                val body = response.body ?: throw UpdateException(UpdateFailure.DOWNLOAD)
                val total = body.contentLength()
                if (total > 0L && total > freeBytes(updatesDir)) {
                    throw UpdateException(UpdateFailure.NO_SPACE)
                }

                var received = 0L
                var lastPercent: Int? = null
                onProgress(if (total > 0L) 0 else null)
                body.byteStream().use { input ->
                    writingToDisk { FileOutputStream(target) }.use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read == -1) break
                            writingToDisk { output.write(buffer, 0, read) }
                            digest.update(buffer, 0, read)
                            received += read
                            if (total > 0L) {
                                val percent = (received * 100 / total).toInt().coerceIn(0, 100)
                                if (percent != lastPercent) {
                                    lastPercent = percent
                                    onProgress(percent)
                                }
                            }
                        }
                        writingToDisk { output.flush() }
                    }
                }
                if (total > 0L && received < total) throw UpdateException(UpdateFailure.INTERRUPTED)
            }
        } catch (e: UpdateException) {
            throw e
        } catch (e: IOException) {
            throw UpdateException(
                if (answered) UpdateFailure.INTERRUPTED else UpdateFailure.NO_CONNECTION, e
            )
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private inline fun <T> writingToDisk(block: () -> T): T = try {
        block()
    } catch (e: IOException) {
        val full = e.message.orEmpty().contains("ENOSPC") || freeBytes(updatesDir) < MIN_FREE_BYTES
        throw UpdateException(if (full) UpdateFailure.NO_SPACE else UpdateFailure.DOWNLOAD, e)
    }

    /** Throws unless [apk] is this app's package signed by exactly the installed signing certificates. */
    private fun verifySigningCertificate(apk: File) {
        val pm = context.packageManager
        val candidate = readArchiveSigners(pm, apk.absolutePath)
            ?: throw UpdateException(UpdateFailure.DAMAGED)
        val installed = readInstalledSigners(pm)
        if (candidate.packageName != context.packageName ||
            installed == null ||
            !signersMatch(installed.signers, candidate.signers)
        ) {
            throw UpdateException(UpdateFailure.WRONG_SIGNATURE)
        }
    }

    private class SignerInfo(val packageName: String, val signers: Set<String>)

    @Suppress("DEPRECATION")
    private fun readArchiveSigners(pm: PackageManager, path: String): SignerInfo? {
        // Android 9 and 10 only read an archive's certificates when GET_SIGNATURES is also set.
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SIGNATURES
        } else {
            PackageManager.GET_SIGNATURES
        }
        val info = pm.getPackageArchiveInfo(path, flags) ?: return null
        return SignerInfo(info.packageName, signerDigests(info))
    }

    @Suppress("DEPRECATION")
    private fun readInstalledSigners(pm: PackageManager): SignerInfo? {
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            PackageManager.GET_SIGNATURES
        }
        val info = runCatching { pm.getPackageInfo(context.packageName, flags) }.getOrNull() ?: return null
        return SignerInfo(info.packageName, signerDigests(info))
    }

    @Suppress("DEPRECATION")
    private fun signerDigests(info: PackageInfo): Set<String> {
        val certs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            // apkContentsSigners = the current signers; rotated-away certs are history we ignore.
            info.signingInfo?.apkContentsSigners
        } else {
            info.signatures
        }
        return certs.orEmpty().map { sha256Hex(it.toByteArray()) }.toSet()
    }

    fun canInstallPackages(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun buildUnknownSourcesSettingsIntent(): Intent {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        } else {
            Intent(Settings.ACTION_SECURITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun launchApkInstaller(apkFile: File) {
        val apkUri = FileProvider.getUriForFile(
            context,
            "${BuildConfig.APPLICATION_ID}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
    }

    /** Removes partial downloads and APKs that are no newer than the installed app. */
    fun deleteStaleDownloads() {
        updatesDir.listFiles()?.forEach { file ->
            @Suppress("DEPRECATION")
            val isNewer = file.name.endsWith(".apk") && runCatching {
                val info = context.packageManager.getPackageArchiveInfo(file.absolutePath, 0)
                val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    info?.longVersionCode
                } else {
                    info?.versionCode?.toLong()
                }
                code != null && code > installedVersionCode
            }.getOrDefault(false)
            if (!isNewer) file.delete()
        }
    }

    private fun clearDownloads() {
        updatesDir.listFiles()?.forEach { if (it.isFile) it.delete() }
    }

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun isTrustedDownloadUrl(url: String): Boolean {
        val parsed = url.toHttpUrlOrNull() ?: return false
        if (parsed.scheme != "https") return false
        val host = parsed.host.lowercase()
        return allowedDownloadHosts.any { allowed ->
            host == allowed || host.endsWith(".$allowed")
        }
    }

    companion object {
        const val REPO = "hystericmoon/strato"
        const val LATEST_RELEASE_URL = "https://api.github.com/repos/$REPO/releases/latest"
        private const val USER_AGENT = "Strato-Android"
        private const val MIN_FREE_BYTES = 1024L * 1024L
        private const val MAX_NOTES = 20
        private const val MAX_NOTE_CHARS = 200

        private val androidTag = Regex("""android-v(\d{1,9})""")
        private val apkAssetName = Regex("""strato-([0-9A-Za-z][0-9A-Za-z._+-]{0,31})\.apk""")
        private val versionCodeLine = Regex("""(?m)^\s*versionCode:\s*(\d{1,9})\s*$""")
        private val bulletLine = Regex("""^\s*[-*+•]\s+(.*)$""")
        private val sha256Token = Regex("""\b([0-9a-fA-F]{64})\b""")

        /** First 64-hex token of a `sha256sum`-style file ("<hex>  name"), lowercased. */
        fun parseSha256Token(text: String): String? =
            sha256Token.find(text)?.groupValues?.get(1)?.lowercase()

        /** The body's markdown bullets as bounded plain text; everything else is dropped. */
        fun plainNotes(body: String?): List<String> = body.orEmpty().lineSequence()
            .mapNotNull { bulletLine.find(it)?.groupValues?.get(1) }
            .map(::stripMarkdown)
            .filter { it.isNotEmpty() }
            .take(MAX_NOTES)
            .map { note ->
                if (note.length <= MAX_NOTE_CHARS) {
                    note
                } else {
                    var cut = note.take(MAX_NOTE_CHARS - 1)
                    if (cut.last().isHighSurrogate()) cut = cut.dropLast(1)
                    cut.trimEnd() + "…"
                }
            }
            .toList()

        private fun stripMarkdown(line: String): String = line.take(2000)
            .replace(Regex("""<!--.*?-->|</?[A-Za-z][^<>]*>"""), "")
            .replace(Regex("""!?\[([^\[\]]*)]\([^()]*(?:\([^()]*\)[^()]*)*\)"""), "$1")
            .replace(Regex("""\*\*|__(?=\S)|(?<=\S)__|~~|`"""), "")
            .replace(Regex("""(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])"""), "$1")
            .replace(Regex("""(?<!\w)_(?=\S)(.+?)(?<=\S)_(?!\w)"""), "$1")
            .replace(Regex("""^\s*(#{1,6}|>|\[[ xX]])\s+"""), "")
            // Control and bidirectional-override characters have no place in a version note.
            .replace(Regex("""[\p{Cc}\u202A-\u202E\u2066-\u2069]"""), " ")
            .replace(Regex("""\s+"""), " ")
            .trim()

        /** Same package must carry exactly the same signing certificate set; empty never matches. */
        fun signersMatch(installed: Set<String>, candidate: Set<String>): Boolean =
            candidate.isNotEmpty() && installed == candidate
    }
}
