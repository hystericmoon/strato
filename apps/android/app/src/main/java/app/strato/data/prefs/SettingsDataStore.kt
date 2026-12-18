package app.strato.data.prefs

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import app.strato.BuildConfig
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

// The DataStore and Room file names ("clipvault_settings", "clipvault_offline.db") keep their
// pre-rename values on purpose so existing installs keep their data. Do not rename them.
private val Context.stratoDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "clipvault_settings"
)

data class AppSettings(
    val supabaseUrl: String = "",
    val supabaseAnonKey: String = "",
    val accessToken: String = "",
    val refreshToken: String = "",
    val userId: String = "",
    val userEmail: String = "",
    val tokenExpiresAtMillis: Long = 0L,
    val screenshotAutoPromptEnabled: Boolean = false,
    val bubbleEnabled: Boolean = false,
    val bubbleYOffset: Int = 320,
    val themeMode: String = "system",
    val dynamicColorEnabled: Boolean = true,
    val githubReleaseEndpoint: String = "",
    val checkUpdatesOnLaunch: Boolean = false,
    val lastSyncEpochMillis: Long = 0L
) {
    val normalizedSupabaseUrl: String
        get() = supabaseUrl.trim().trimEnd('/')

    val isSupabaseConfigured: Boolean
        get() = normalizedSupabaseUrl.startsWith("https://") &&
            normalizedSupabaseUrl.length > "https://".length &&
            supabaseAnonKey.isNotBlank()

    val isSignedIn: Boolean
        get() = isSupabaseConfigured && accessToken.isNotBlank() && userId.isNotBlank()

    companion object {
        private const val URL_PLACEHOLDER = "YOUR_SUPABASE_URL"
        private const val KEY_PLACEHOLDER = "YOUR_SUPABASE_ANON_KEY"

        fun bakedSupabaseUrl(): String {
            val raw = BuildConfig.SUPABASE_URL.trim().trimEnd('/')
            return if (raw.equals(URL_PLACEHOLDER, ignoreCase = true)) "" else raw
        }

        fun bakedSupabaseAnonKey(): String {
            val raw = BuildConfig.SUPABASE_ANON_KEY.trim()
            return if (raw.equals(KEY_PLACEHOLDER, ignoreCase = true)) "" else raw
        }
    }
}

class SettingsDataStore(private val context: Context) {

    private object Keys {
        val ACCESS_TOKEN = stringPreferencesKey("access_token")
        val REFRESH_TOKEN = stringPreferencesKey("refresh_token")
        val USER_ID = stringPreferencesKey("user_id")
        val USER_EMAIL = stringPreferencesKey("user_email")
        val TOKEN_EXPIRES_AT = longPreferencesKey("token_expires_at")
        val SCREENSHOT_AUTO_PROMPT = booleanPreferencesKey("screenshot_auto_prompt")
        val BUBBLE_ENABLED = booleanPreferencesKey("bubble_enabled")
        val BUBBLE_Y_OFFSET = intPreferencesKey("bubble_y_offset")
        val THEME_MODE = stringPreferencesKey("theme_mode")
        val DYNAMIC_COLOR = booleanPreferencesKey("dynamic_color")
        val GITHUB_RELEASE_ENDPOINT = stringPreferencesKey("github_release_endpoint")
        val CHECK_UPDATES_ON_LAUNCH = booleanPreferencesKey("check_updates_on_launch")
        val LAST_SYNC_EPOCH = longPreferencesKey("last_sync_epoch")
    }

    @Volatile
    private var latestSettings: AppSettings? = null

    val settingsFlow: Flow<AppSettings> = context.stratoDataStore.data.map { prefs ->
        AppSettings(
            supabaseUrl = AppSettings.bakedSupabaseUrl(),
            supabaseAnonKey = AppSettings.bakedSupabaseAnonKey(),
            accessToken = prefs[Keys.ACCESS_TOKEN].orEmpty(),
            refreshToken = prefs[Keys.REFRESH_TOKEN].orEmpty(),
            userId = prefs[Keys.USER_ID].orEmpty(),
            userEmail = prefs[Keys.USER_EMAIL].orEmpty(),
            tokenExpiresAtMillis = prefs[Keys.TOKEN_EXPIRES_AT] ?: 0L,
            screenshotAutoPromptEnabled = prefs[Keys.SCREENSHOT_AUTO_PROMPT] ?: false,
            bubbleEnabled = prefs[Keys.BUBBLE_ENABLED] ?: false,
            bubbleYOffset = prefs[Keys.BUBBLE_Y_OFFSET] ?: 320,
            themeMode = prefs[Keys.THEME_MODE] ?: "system",
            dynamicColorEnabled = prefs[Keys.DYNAMIC_COLOR] ?: true,
            githubReleaseEndpoint = prefs[Keys.GITHUB_RELEASE_ENDPOINT].orEmpty(),
            checkUpdatesOnLaunch = prefs[Keys.CHECK_UPDATES_ON_LAUNCH] ?: false,
            lastSyncEpochMillis = prefs[Keys.LAST_SYNC_EPOCH] ?: 0L
        ).also { latestSettings = it }
    }

    fun cachedSettings(): AppSettings? = latestSettings

    suspend fun currentSettings(): AppSettings = settingsFlow.first()

    suspend fun saveAuthSession(
        accessToken: String,
        refreshToken: String,
        userId: String,
        email: String,
        expiresAtMillis: Long
    ) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.ACCESS_TOKEN] = accessToken
            prefs[Keys.REFRESH_TOKEN] = refreshToken
            prefs[Keys.USER_ID] = userId
            prefs[Keys.USER_EMAIL] = email
            prefs[Keys.TOKEN_EXPIRES_AT] = expiresAtMillis
        }
    }

    suspend fun clearAuthSession() {
        context.stratoDataStore.edit { prefs ->
            prefs.remove(Keys.ACCESS_TOKEN)
            prefs.remove(Keys.REFRESH_TOKEN)
            prefs.remove(Keys.USER_ID)
            prefs.remove(Keys.USER_EMAIL)
            prefs.remove(Keys.TOKEN_EXPIRES_AT)
        }
        latestSettings = latestSettings?.copy(
            accessToken = "",
            refreshToken = "",
            userId = "",
            userEmail = "",
            tokenExpiresAtMillis = 0L
        )
    }

    suspend fun setScreenshotAutoPrompt(enabled: Boolean) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.SCREENSHOT_AUTO_PROMPT] = enabled
        }
    }

    suspend fun setBubbleEnabled(enabled: Boolean) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.BUBBLE_ENABLED] = enabled
        }
    }

    suspend fun setBubbleYOffset(yOffset: Int) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.BUBBLE_Y_OFFSET] = yOffset
        }
    }

    suspend fun setThemeMode(mode: String) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.THEME_MODE] = mode
        }
    }

    suspend fun setDynamicColor(enabled: Boolean) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.DYNAMIC_COLOR] = enabled
        }
    }

    suspend fun saveUpdateSettings(endpoint: String, checkOnLaunch: Boolean) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.GITHUB_RELEASE_ENDPOINT] = endpoint.trim()
            prefs[Keys.CHECK_UPDATES_ON_LAUNCH] = checkOnLaunch
        }
    }

    suspend fun setLastSyncEpochMillis(epochMillis: Long) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.LAST_SYNC_EPOCH] = epochMillis
        }
    }
}
