package app.strato

import android.content.Context
import app.strato.data.prefs.SecureSessionStore
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import java.io.IOException

/** Robolectric has no AndroidKeyStore, so tests keep the session in plain SharedPreferences. */
class TestStratoApp : StratoApp() {
    override fun createSessionStore(): SecureSessionStore =
        SecureSessionStore(getSharedPreferences("test_session", Context.MODE_PRIVATE))

    /** Update requests never leave the machine: they get [updateServer]'s answer, or fail as offline. */
    override fun createUpdateClient(base: OkHttpClient): OkHttpClient = base.newBuilder()
        .addInterceptor(Interceptor { chain -> updateServer?.invoke(chain) ?: throw IOException("offline") })
        .build()

    companion object {
        @Volatile
        var updateServer: ((Interceptor.Chain) -> Response)? = null
    }
}
