package app.strato

import android.app.Application
import coil.ImageLoader
import coil.ImageLoaderFactory
import app.strato.data.local.StratoDatabase
import app.strato.data.prefs.SecureSessionStore
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.remote.AppUpdateManager
import app.strato.data.remote.SupabaseClient
import app.strato.data.repository.VaultRepository
import app.strato.data.util.ImageProcessor
import com.squareup.moshi.Moshi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class AppContainer(
    application: Application,
    sessionStore: SecureSessionStore,
    updateClient: (OkHttpClient) -> OkHttpClient = { it }
) {
    // All DTOs use compile-time @JsonClass(generateAdapter = true) KSP codegen (zero reflection overhead).
    val moshi: Moshi = Moshi.Builder().build()

    // Single shared OkHttpClient pool across Supabase sync, APK updates, and Coil image loading.
    val baseOkHttpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .build()

    val settingsDataStore: SettingsDataStore = SettingsDataStore(application, sessionStore)
    init {
        // Move any plaintext tokens from the old DataStore into encrypted storage, once.
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch { settingsDataStore.migrateLegacyTokens() }
    }

    val database: StratoDatabase = StratoDatabase.getInstance(application)
    val imageProcessor: ImageProcessor = ImageProcessor(application)
    val supabaseClient: SupabaseClient = SupabaseClient(settingsDataStore, moshi, baseOkHttpClient)
    val appUpdateManager: AppUpdateManager = AppUpdateManager(application, moshi, updateClient(baseOkHttpClient))

    val vaultRepository: VaultRepository = VaultRepository(
        context = application,
        collectionDao = database.collectionDao(),
        captureItemDao = database.captureItemDao(),
        settingsDataStore = settingsDataStore,
        supabaseClient = supabaseClient,
        imageProcessor = imageProcessor
    )
}

open class StratoApp : Application(), ImageLoaderFactory {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this, createSessionStore(), ::createUpdateClient)
    }

    /** Overridable so Robolectric tests can avoid the Android Keystore. */
    protected open fun createSessionStore(): SecureSessionStore = SecureSessionStore.create(this)

    /** Overridable so tests never reach the real update server. */
    protected open fun createUpdateClient(base: OkHttpClient): OkHttpClient = base

    override fun newImageLoader(): ImageLoader {
        // Media comes from signed URLs (the token is in the URL), so Coil needs no auth headers.
        return ImageLoader.Builder(this)
            .okHttpClient(container.baseOkHttpClient)
            .crossfade(true)
            .build()
    }
}
