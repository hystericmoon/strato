package app.strato

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.Signature
import android.content.pm.SigningInfo
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.toResponseBody
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowSigningInfo
import java.io.File
import java.io.IOException
import java.security.MessageDigest

/** A fake GitHub that serves one release in the shape the release workflow publishes. */
class FakeReleaseServer : (Interceptor.Chain) -> Response {
    var versionCode = 9
    var tag: String? = null
    var body: String? = null
    var apkBytes = ByteArray(100_000) { (it % 251).toByte() }
    var checksum: String? = null
    var latestStatus = 200
    var offline = false
    var includeApk = true
    var includeChecksum = true

    /** Replaces the APK response body, to stall or cut off the download. */
    var apkBody: ((Interceptor.Chain) -> ResponseBody)? = null

    val requests = mutableListOf<Request>()

    @Synchronized
    fun checks(): Int = requests.count { it.url.encodedPath.endsWith("/releases/latest") }

    val versionName get() = "1.0.$versionCode"
    val apkName get() = "strato-$versionName.apk"

    private fun releaseJson(): String {
        val tagName = tag ?: "android-v$versionCode"
        val notes = body ?: "## What's new\n\n- Faster **sync**\n- Fixes a [crash](https://example.com/1)\n\nversionCode: $versionCode\n"
        val base = "https://github.com/hystericmoon/strato/releases/download/$tagName"
        val assets = listOfNotNull(
            apkName.takeIf { includeApk },
            "$apkName.sha256".takeIf { includeChecksum }
        ).joinToString(",") { """{"name":"$it","browser_download_url":"$base/$it","size":1}""" }
        val escaped = notes.replace("\\", "\\\\").replace("\"", "\\\"").replace("\r", "\\r").replace("\n", "\\n")
        return """{"tag_name":"$tagName","name":"Strato $versionName","body":"$escaped",
            "html_url":"https://github.com/hystericmoon/strato/releases/tag/$tagName",
            "draft":false,"prerelease":false,"assets":[$assets]}"""
    }

    override fun invoke(chain: Interceptor.Chain): Response {
        val request = chain.request()
        synchronized(this) { requests.add(request) }
        if (offline) throw IOException("offline")
        val path = request.url.encodedPath
        val octets = "application/octet-stream".toMediaType()
        val (code, responseBody) = when {
            path.endsWith("/releases/latest") -> latestStatus to releaseJson().toResponseBody("application/json".toMediaType())
            path.endsWith(".sha256") -> 200 to "${checksum ?: sha256(apkBytes)}  $apkName\n".toResponseBody(octets)
            else -> 200 to (apkBody?.invoke(chain) ?: apkBytes.toResponseBody(octets))
        }
        return Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
            .code(code).message("").body(responseBody).build()
    }
}

fun sha256(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

private fun signedPackage(name: String, certificate: Byte): PackageInfo {
    val signing = SigningInfo()
    Shadow.extract<ShadowSigningInfo>(signing).setSignatures(arrayOf(Signature(byteArrayOf(certificate, 2, 3))))
    return PackageInfo().apply {
        packageName = name
        signingInfo = signing
    }
}

/** What Android would report for the installed app and for the file the update is downloaded to. */
fun fakeSigning(
    context: Context,
    apkName: String,
    archiveCertificate: Byte = 1,
    archivePackage: String = context.packageName
) {
    val packages = shadowOf(context.packageManager)
    val installed = signedPackage(context.packageName, 1)
    packages.getInternalMutablePackageInfo(context.packageName).signingInfo = installed.signingInfo
    packages.setPackageArchiveInfo(
        File(context.cacheDir, "updates/$apkName").absolutePath,
        signedPackage(archivePackage, archiveCertificate)
    )
}

fun updateFiles(context: Context): List<String> =
    File(context.cacheDir, "updates").list()?.toList().orEmpty()

/** FileProvider caches its roots per process, but each Robolectric test has its own cache directory. */
fun resetFileProvider() {
    val field = androidx.core.content.FileProvider::class.java.getDeclaredField("sCache")
    field.isAccessible = true
    (field.get(null) as MutableMap<*, *>).clear()
}

/** The app's DataStore is a per-process singleton, so tests clear it rather than rely on a fresh one. */
@Suppress("UNCHECKED_CAST")
fun settingsPreferences(context: Context): DataStore<Preferences> =
    Class.forName("app.strato.data.prefs.SettingsDataStoreKt")
        .getDeclaredMethod("getStratoDataStore", Context::class.java)
        .apply { isAccessible = true }
        .invoke(null, context) as DataStore<Preferences>

suspend fun clearSettings(context: Context) {
    settingsPreferences(context).edit { it.clear() }
}
