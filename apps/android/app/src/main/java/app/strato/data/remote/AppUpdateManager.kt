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
import com.squareup.moshi.Moshi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

data class AppUpdateInfo(
    val tagName: String,
    val releaseName: String,
    val releaseNotes: String,
    val remoteVersionCode: Int,
    val apkDownloadUrl: String?,
    val apkFilename: String?,
    /** Download URL of the `<apk-name>.sha256` release asset, if the release has one. */
    val sha256AssetUrl: String? = null,
    /** SHA-256 from a `sha256: <hex>` line in the release notes, if present. */
    val sha256FromNotes: String? = null,
    val releasePageUrl: String
)

sealed class UpdateCheckResult {
    data class UpdateAvailable(val info: AppUpdateInfo) : UpdateCheckResult()
    data class UpToDate(val currentVersion: String, val latestTag: String) : UpdateCheckResult()
    data class Error(val message: String) : UpdateCheckResult()
}

class AppUpdateManager(
    private val context: Context,
    moshi: Moshi,
    baseClient: OkHttpClient? = null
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

    fun normalizeReleaseEndpoint(rawInput: String): String? {
        val trimmed = rawInput.trim().trimEnd('/')
        if (trimmed.isBlank()) return null

        val candidate = when {
            !trimmed.contains("://") && Regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$").matches(trimmed) ->
                "https://api.github.com/repos/$trimmed/releases/latest"
            trimmed.startsWith("https://github.com/") -> {
                val parsed = trimmed.toHttpUrlOrNull() ?: return null
                val segments = parsed.pathSegments.filter { it.isNotBlank() }
                if (segments.size >= 2) {
                    val owner = segments[0]
                    val repo = segments[1].removeSuffix(".git")
                    "https://api.github.com/repos/$owner/$repo/releases/latest"
                } else return null
            }
            trimmed.startsWith("https://") -> trimmed
            else -> return null
        }

        val httpUrl = candidate.toHttpUrlOrNull() ?: return null
        if (httpUrl.scheme != "https") return null
        if (httpUrl.host != "api.github.com") return null
        return httpUrl.toString()
    }

    suspend fun checkForUpdates(rawEndpoint: String): UpdateCheckResult = withContext(Dispatchers.IO) {
        val endpoint = normalizeReleaseEndpoint(rawEndpoint)
            ?: return@withContext UpdateCheckResult.Error(
                "Enter a valid GitHub repo (owner/repo) or https://api.github.com/repos/.../releases/latest URL."
            )

        try {
            val request = Request.Builder()
                .url(endpoint)
                .addHeader("Accept", "application/vnd.github+json")
                .addHeader("User-Agent", "Strato-Android/${BuildConfig.VERSION_NAME}")
                .get()
                .build()

            client.newCall(request).execute().use { response ->
                val bodyStr = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    return@withContext UpdateCheckResult.Error(
                        "GitHub Releases returned HTTP ${response.code}."
                    )
                }
                val dto = releaseAdapter.fromJson(bodyStr)
                    ?: return@withContext UpdateCheckResult.Error("Unable to parse GitHub release response.")

                val apkAsset = dto.assets.firstOrNull { asset ->
                    asset.name.endsWith(".apk", ignoreCase = true) &&
                        isTrustedDownloadUrl(asset.browserDownloadUrl)
                }

                val shaAsset = apkAsset?.let { apk ->
                    dto.assets.firstOrNull { asset ->
                        asset.name.equals("${apk.name}.sha256", ignoreCase = true) &&
                            isTrustedDownloadUrl(asset.browserDownloadUrl)
                    }
                }

                val remoteVersionCode = parseVersionCode(
                    tagName = dto.tagName,
                    body = dto.body,
                    apkName = apkAsset?.name
                )
                val isNewer = remoteVersionCode > BuildConfig.VERSION_CODE ||
                    isSemverNewer(dto.tagName, BuildConfig.VERSION_NAME)

                if (isNewer) {
                    UpdateCheckResult.UpdateAvailable(
                        AppUpdateInfo(
                            tagName = dto.tagName,
                            releaseName = dto.name?.takeIf { it.isNotBlank() } ?: dto.tagName,
                            releaseNotes = dto.body?.takeIf { it.isNotBlank() }
                                ?: "A newer release of Strato is ready to install.",
                            remoteVersionCode = maxOf(remoteVersionCode, BuildConfig.VERSION_CODE + 1),
                            apkDownloadUrl = apkAsset?.browserDownloadUrl,
                            apkFilename = apkAsset?.name,
                            sha256AssetUrl = shaAsset?.browserDownloadUrl,
                            sha256FromNotes = parseSha256FromNotes(dto.body),
                            releasePageUrl = dto.htmlUrl
                        )
                    )
                } else {
                    clearDownloadedUpdates()
                    UpdateCheckResult.UpToDate(
                        currentVersion = "${BuildConfig.VERSION_NAME} (code ${BuildConfig.VERSION_CODE})",
                        latestTag = dto.tagName
                    )
                }
            }
        } catch (e: Exception) {
            UpdateCheckResult.Error(e.message ?: "Unable to check for updates.")
        }
    }

    /**
     * Downloads the release APK and refuses to hand it back unless
     *  1. a SHA-256 was published for it (asset `<apk-name>.sha256` or a `sha256: <hex>` line in
     *     the release notes) and the download matches, and
     *  2. it is the same package, signed by the same certificate(s) as the installed app.
     * The file is deleted on any failure. Throws [IOException] with a user-readable message.
     */
    suspend fun downloadVerifiedApk(
        info: AppUpdateInfo,
        onProgress: (Float) -> Unit
    ): File = withContext(Dispatchers.IO) {
        val downloadUrl = info.apkDownloadUrl ?: throw IOException("This release has no APK to install.")
        val expectedSha = resolveExpectedSha256(info)
            ?: throw IOException(
                "Update refused: the release publishes no SHA-256 for the APK. " +
                    "Add a ${info.apkFilename ?: "<apk-name>.apk"}.sha256 asset or a \"sha256: <hex>\" line to the release notes."
            )
        val apk = downloadApk(
            downloadUrl = downloadUrl,
            filename = info.apkFilename ?: "strato-${info.tagName}.apk",
            expectedSha256 = expectedSha,
            onProgress = onProgress
        )
        try {
            verifySigningCertificate(apk)
        } catch (e: Exception) {
            apk.delete()
            throw e
        }
        apk
    }

    private fun resolveExpectedSha256(info: AppUpdateInfo): String? {
        info.sha256FromNotes?.let { return it }
        val assetUrl = info.sha256AssetUrl ?: return null
        if (!isTrustedDownloadUrl(assetUrl)) return null
        val request = Request.Builder()
            .url(assetUrl)
            .addHeader("User-Agent", "Strato-Android/${BuildConfig.VERSION_NAME}")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) return null
            // Checksum files are tiny; cap what we read.
            val text = response.body?.source()?.let { src ->
                src.request(4096)
                src.buffer.readUtf8(minOf(src.buffer.size, 4096L))
            }.orEmpty()
            return parseSha256Token(text)
        }
    }

    private fun downloadApk(
        downloadUrl: String,
        filename: String,
        expectedSha256: String,
        onProgress: (Float) -> Unit
    ): File {
        if (!isTrustedDownloadUrl(downloadUrl)) {
            throw IOException("Blocked untrusted APK download host.")
        }

        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        clearDownloadedUpdates()
        val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .let { if (it.endsWith(".apk", ignoreCase = true)) it else "$it.apk" }
        val targetFile = File(updatesDir, safeName)

        // Path confinement check
        val canonicalBase = updatesDir.canonicalPath + File.separator
        if (!targetFile.canonicalPath.startsWith(canonicalBase)) {
            throw IOException("Invalid APK target path.")
        }

        val request = Request.Builder()
            .url(downloadUrl)
            .addHeader("User-Agent", "Strato-Android/${BuildConfig.VERSION_NAME}")
            .get()
            .build()

        val digest = MessageDigest.getInstance("SHA-256")
        try {
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    throw IOException("APK download failed with HTTP ${response.code}.")
                }
                val body = response.body ?: throw IOException("Empty APK response body.")
                val totalBytes = body.contentLength()

                body.byteStream().use { input ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(8192)
                        var downloaded = 0L
                        while (true) {
                            val read = input.read(buffer)
                            if (read == -1) break
                            output.write(buffer, 0, read)
                            digest.update(buffer, 0, read)
                            downloaded += read
                            if (totalBytes > 0L) {
                                onProgress((downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                            }
                        }
                        output.flush()
                    }
                }
            }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            if (!actual.equals(expectedSha256, ignoreCase = true)) {
                throw IOException("Update refused: the downloaded APK does not match its published SHA-256.")
            }
        } catch (e: Exception) {
            targetFile.delete()
            throw e
        }
        onProgress(1f)
        return targetFile
    }

    /** Throws unless [apk] is this app's package signed by exactly the installed signing certificates. */
    private fun verifySigningCertificate(apk: File) {
        val pm = context.packageManager
        val candidate = readArchiveSigners(pm, apk.absolutePath)
            ?: throw IOException("Update refused: could not read the APK's signing certificate.")
        if (candidate.packageName != context.packageName) {
            throw IOException("Update refused: the APK is for a different app (${candidate.packageName}).")
        }
        val installed = readInstalledSigners(pm)
            ?: throw IOException("Update refused: could not read the installed app's signing certificate.")
        if (!signersMatch(installed.signers, candidate.signers)) {
            throw IOException("Update refused: the APK is signed with a different key than the installed app.")
        }
    }

    private class SignerInfo(val packageName: String, val signers: Set<String>)

    @Suppress("DEPRECATION")
    private fun readArchiveSigners(pm: PackageManager, path: String): SignerInfo? {
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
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

    private fun parseVersionCode(tagName: String, body: String?, apkName: String?): Int {
        // 1. Explicit versionCode in release notes (e.g. "versionCode: 4" or "version_code=4")
        body?.let { text ->
            Regex("""version[_\s-]?code\s*[:=]\s*(\d+)""", RegexOption.IGNORE_CASE)
                .find(text)?.groupValues?.getOrNull(1)?.toIntOrNull()?.let { return it }
        }
        // 2. Explicit -vc4 or _vc4 suffix in APK filename
        apkName?.let { name ->
            Regex("""(?:vc|code)[_-]?(\d+)""", RegexOption.IGNORE_CASE)
                .find(name)?.groupValues?.getOrNull(1)?.toIntOrNull()?.let { return it }
        }
        // 3. Explicit build metadata in tag (e.g. v1.2.0+4)
        Regex("""\+(\d+)$""").find(tagName)?.groupValues?.getOrNull(1)?.toIntOrNull()?.let {
            return it
        }
        // 4. Pure integer tag (e.g. "2" or "v2")
        Regex("""^v?(\d+)$""", RegexOption.IGNORE_CASE)
            .find(tagName.trim())?.groupValues?.getOrNull(1)?.toIntOrNull()?.let { return it }

        return BuildConfig.VERSION_CODE
    }

    private fun isSemverNewer(remoteTag: String, currentVersionName: String): Boolean {
        val remoteParts = remoteTag.trim().removePrefix("v").removePrefix("V")
            .substringBefore("-").substringBefore("+")
            .split(".").mapNotNull { it.toIntOrNull() }
        val localParts = currentVersionName.trim().removePrefix("v").removePrefix("V")
            .substringBefore("-").substringBefore("+")
            .split(".").mapNotNull { it.toIntOrNull() }

        if (remoteParts.isEmpty() || localParts.isEmpty()) return false
        val maxLen = maxOf(remoteParts.size, localParts.size)
        for (i in 0 until maxLen) {
            val r = remoteParts.getOrElse(i) { 0 }
            val l = localParts.getOrElse(i) { 0 }
            if (r != l) return r > l
        }
        return false
    }

    private fun clearDownloadedUpdates() {
        runCatching {
            val updatesDir = File(context.cacheDir, "updates")
            updatesDir.listFiles()?.forEach { file ->
                if (file.isFile) file.delete()
            }
        }
    }

    companion object {
        private val sha256Token = Regex("""\b([0-9a-fA-F]{64})\b""")
        private val sha256NotesLine = Regex("""(?im)^\W*sha-?256\W*[:=]\s*([0-9a-f]{64})\b""")

        /** First 64-hex token of a `sha256sum`-style file ("<hex>  name"), lowercased. */
        fun parseSha256Token(text: String): String? =
            sha256Token.find(text)?.groupValues?.get(1)?.lowercase()

        /** `sha256: <hex>` (or `SHA-256 = <hex>`) on its own line in the release notes. */
        fun parseSha256FromNotes(body: String?): String? =
            body?.let { sha256NotesLine.find(it)?.groupValues?.get(1)?.lowercase() }

        /** Same package must carry exactly the same signing certificate set; empty never matches. */
        fun signersMatch(installed: Set<String>, candidate: Set<String>): Boolean =
            candidate.isNotEmpty() && installed == candidate
    }
}
