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
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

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
    val bubbleOnLeftEdge: Boolean = false,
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

class SettingsDataStore(
    private val context: Context,
    val sessionStore: SecureSessionStore = SecureSessionStore.create(context),
    private val supabaseUrl: String = AppSettings.bakedSupabaseUrl(),
    private val supabaseAnonKey: String = AppSettings.bakedSupabaseAnonKey()
) {

    private object Keys {
        val ACCESS_TOKEN = stringPreferencesKey("access_token")
        val REFRESH_TOKEN = stringPreferencesKey("refresh_token")
        val USER_ID = stringPreferencesKey("user_id")
        val USER_EMAIL = stringPreferencesKey("user_email")
        val TOKEN_EXPIRES_AT = longPreferencesKey("token_expires_at")
        val SCREENSHOT_AUTO_PROMPT = booleanPreferencesKey("screenshot_auto_prompt")
        val BUBBLE_ENABLED = booleanPreferencesKey("bubble_enabled")
        val BUBBLE_Y_OFFSET = intPreferencesKey("bubble_y_offset")
        val BUBBLE_ON_LEFT_EDGE = booleanPreferencesKey("bubble_on_left_edge")
        val THEME_MODE = stringPreferencesKey("theme_mode")
        val DYNAMIC_COLOR = booleanPreferencesKey("dynamic_color")
        val GITHUB_RELEASE_ENDPOINT = stringPreferencesKey("github_release_endpoint")
        val CHECK_UPDATES_ON_LAUNCH = booleanPreferencesKey("check_updates_on_launch")
        val LAST_SYNC_EPOCH = longPreferencesKey("last_sync_epoch")

        fun cursor(table: String, userId: String) = longPreferencesKey("sync_cursor_${table}_$userId")
    }

    private val migrationMutex = Mutex()
    @Volatile
    private var legacyMigrated = false

    /**
     * One-time move of the auth session from plaintext DataStore into [sessionStore].
     * Idempotent: once the legacy keys are gone there is nothing to do.
     */
    suspend fun migrateLegacyTokens() {
        if (legacyMigrated) return
        migrationMutex.withLock {
            if (legacyMigrated) return
            val prefs = context.stratoDataStore.data.first()
            val legacyAccess = prefs[Keys.ACCESS_TOKEN].orEmpty()
            val legacyRefresh = prefs[Keys.REFRESH_TOKEN].orEmpty()
            if (legacyAccess.isNotBlank() || legacyRefresh.isNotBlank()) {
                if (sessionStore.read().isEmpty) {
                    sessionStore.save(
                        StoredSession(
                            accessToken = legacyAccess,
                            refreshToken = legacyRefresh,
                            userId = prefs[Keys.USER_ID].orEmpty(),
                            email = prefs[Keys.USER_EMAIL].orEmpty(),
                            expiresAtMillis = prefs[Keys.TOKEN_EXPIRES_AT] ?: 0L
                        )
                    )
                }
                context.stratoDataStore.edit { p ->
                    p.remove(Keys.ACCESS_TOKEN)
                    p.remove(Keys.REFRESH_TOKEN)
                    p.remove(Keys.USER_ID)
                    p.remove(Keys.USER_EMAIL)
                    p.remove(Keys.TOKEN_EXPIRES_AT)
                }
            }
            legacyMigrated = true
        }
    }

    @Volatile
    private var latestSettings: AppSettings? = null

    val settingsFlow: Flow<AppSettings> = flow {
        migrateLegacyTokens()
        emitAll(
            combine(context.stratoDataStore.data, sessionStore.flow) { prefs, session ->
                AppSettings(
                    supabaseUrl = supabaseUrl,
                    supabaseAnonKey = supabaseAnonKey,
                    accessToken = session.accessToken,
                    refreshToken = session.refreshToken,
                    userId = session.userId,
                    userEmail = session.email,
                    tokenExpiresAtMillis = session.expiresAtMillis,
                    screenshotAutoPromptEnabled = prefs[Keys.SCREENSHOT_AUTO_PROMPT] ?: false,
                    bubbleEnabled = prefs[Keys.BUBBLE_ENABLED] ?: false,
                    bubbleYOffset = prefs[Keys.BUBBLE_Y_OFFSET] ?: 320,
                    bubbleOnLeftEdge = prefs[Keys.BUBBLE_ON_LEFT_EDGE] ?: false,
                    themeMode = prefs[Keys.THEME_MODE] ?: "system",
                    dynamicColorEnabled = prefs[Keys.DYNAMIC_COLOR] ?: true,
                    githubReleaseEndpoint = prefs[Keys.GITHUB_RELEASE_ENDPOINT].orEmpty(),
                    checkUpdatesOnLaunch = prefs[Keys.CHECK_UPDATES_ON_LAUNCH] ?: false,
                    lastSyncEpochMillis = prefs[Keys.LAST_SYNC_EPOCH] ?: 0L
                ).also { latestSettings = it }
            }
        )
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
        migrateLegacyTokens()
        sessionStore.save(StoredSession(accessToken, refreshToken, userId, email, expiresAtMillis))
    }

    suspend fun clearAuthSession() {
        migrateLegacyTokens()
        sessionStore.clear()
        latestSettings = latestSettings?.copy(
            accessToken = "",
            refreshToken = "",
            userId = "",
            userEmail = "",
            tokenExpiresAtMillis = 0L
        )
    }

    /** Per-user `rev` cursor for [table] ("collections" or "items"); 0 means "pull everything". */
    suspend fun getSyncCursor(table: String, userId: String): Long =
        context.stratoDataStore.data.first()[Keys.cursor(table, userId)] ?: 0L

    suspend fun setSyncCursor(table: String, userId: String, rev: Long) {
        context.stratoDataStore.edit { it[Keys.cursor(table, userId)] = rev }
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

    suspend fun setBubbleOnLeftEdge(onLeft: Boolean) {
        context.stratoDataStore.edit { prefs ->
            prefs[Keys.BUBBLE_ON_LEFT_EDGE] = onLeft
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
