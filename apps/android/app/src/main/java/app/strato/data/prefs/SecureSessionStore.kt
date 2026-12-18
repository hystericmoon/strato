package app.strato.data.prefs

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Supabase auth session. Tokens are secrets; the rest lives next to them so reads stay synchronous. */
data class StoredSession(
    val accessToken: String = "",
    val refreshToken: String = "",
    val userId: String = "",
    val email: String = "",
    val expiresAtMillis: Long = 0L
) {
    val isEmpty: Boolean get() = accessToken.isBlank() && refreshToken.isBlank()
}

/**
 * Keeps the auth session in EncryptedSharedPreferences (AES-256 keyset wrapped by an Android
 * Keystore master key). All operations are synchronous on purpose so OkHttp's blocking
 * Authenticator can use them without runBlocking.
 */
class SecureSessionStore(private val prefs: SharedPreferences) {

    private val state = MutableStateFlow(readFromPrefs())
    val flow: StateFlow<StoredSession> = state

    fun read(): StoredSession = state.value

    @Synchronized
    fun save(session: StoredSession) {
        prefs.edit()
            .putString(K_ACCESS, session.accessToken)
            .putString(K_REFRESH, session.refreshToken)
            .putString(K_USER_ID, session.userId)
            .putString(K_EMAIL, session.email)
            .putLong(K_EXPIRES, session.expiresAtMillis)
            .commit()
        state.value = session
    }

    @Synchronized
    fun clear() {
        prefs.edit().clear().commit()
        state.value = StoredSession()
    }

    private fun readFromPrefs() = StoredSession(
        accessToken = prefs.getString(K_ACCESS, "").orEmpty(),
        refreshToken = prefs.getString(K_REFRESH, "").orEmpty(),
        userId = prefs.getString(K_USER_ID, "").orEmpty(),
        email = prefs.getString(K_EMAIL, "").orEmpty(),
        expiresAtMillis = prefs.getLong(K_EXPIRES, 0L)
    )

    companion object {
        private const val TAG = "SecureSessionStore"
        private const val FILE_NAME = "strato_secure_session"
        private const val K_ACCESS = "access_token"
        private const val K_REFRESH = "refresh_token"
        private const val K_USER_ID = "user_id"
        private const val K_EMAIL = "user_email"
        private const val K_EXPIRES = "token_expires_at"

        fun create(context: Context): SecureSessionStore {
            val app = context.applicationContext
            return SecureSessionStore(openEncrypted(app))
        }

        private fun openEncrypted(context: Context): SharedPreferences {
            fun open(): SharedPreferences {
                val masterKey = MasterKey.Builder(context)
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build()
                return EncryptedSharedPreferences.create(
                    context,
                    FILE_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
                )
            }
            return try {
                open()
            } catch (e: Exception) {
                // Keystore keys can be invalidated (restore to a new device, lock-screen reset).
                // The file is then unreadable; drop it and make the user sign in again rather
                // than ever falling back to plaintext storage.
                Log.w(TAG, "Encrypted session store unreadable, resetting", e)
                context.deleteSharedPreferences(FILE_NAME)
                open()
            }
        }
    }
}
