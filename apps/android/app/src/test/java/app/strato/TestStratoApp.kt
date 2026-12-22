package app.strato

import android.content.Context
import app.strato.data.prefs.SecureSessionStore

/** Robolectric has no AndroidKeyStore, so tests keep the session in plain SharedPreferences. */
class TestStratoApp : StratoApp() {
    override fun createSessionStore(): SecureSessionStore =
        SecureSessionStore(getSharedPreferences("test_session", Context.MODE_PRIVATE))
}
