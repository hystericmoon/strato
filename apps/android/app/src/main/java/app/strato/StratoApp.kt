package app.strato

import android.app.Application
import coil.ImageLoader
import coil.ImageLoaderFactory
import app.strato.data.local.StratoDatabase
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.remote.AppUpdateManager
import app.strato.data.remote.SupabaseClient
import app.strato.data.repository.VaultRepository
import app.strato.data.util.ImageProcessor
import com.squareup.moshi.Moshi
import kotlinx.coroutines.runBlocking
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class AppContainer(application: Application) {
    // All DTOs use compile-time @JsonClass(generateAdapter = true) KSP codegen (zero reflection overhead).
    val moshi: Moshi = Moshi.Builder().build()

    // Single shared OkHttpClient pool across Supabase sync, APK updates, and Coil image loading.
    val baseOkHttpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .build()

    val settingsDataStore: SettingsDataStore = SettingsDataStore(application)
    val database: StratoDatabase = StratoDatabase.getInstance(application)
    val imageProcessor: ImageProcessor = ImageProcessor(application)
    val supabaseClient: SupabaseClient = SupabaseClient(settingsDataStore, moshi, baseOkHttpClient)
    val appUpdateManager: AppUpdateManager = AppUpdateManager(application, moshi, baseOkHttpClient)

    val vaultRepository: VaultRepository = VaultRepository(
        context = application,
        collectionDao = database.collectionDao(),
        captureItemDao = database.captureItemDao(),
        settingsDataStore = settingsDataStore,
        supabaseClient = supabaseClient,
        imageProcessor = imageProcessor
    )
}

class StratoApp : Application(), ImageLoaderFactory {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }

    override fun newImageLoader(): ImageLoader {
        // Attach Supabase auth headers strictly when loading media from the user's configured Supabase host.
        val authImageClient = container.baseOkHttpClient.newBuilder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val original = chain.request()
                val settings = container.settingsDataStore.cachedSettings()
                    ?: runBlocking { container.settingsDataStore.currentSettings() }
                val configuredHost = settings.normalizedSupabaseUrl.toHttpUrlOrNull()?.host
                val shouldAuth = configuredHost != null &&
                    original.url.host.equals(configuredHost, ignoreCase = true) &&
                    settings.isSignedIn

                val request = if (shouldAuth) {
                    original.newBuilder()
                        .header("apikey", settings.supabaseAnonKey)
                        .header("Authorization", "Bearer ${settings.accessToken}")
                        .build()
                } else {
                    original
                }
                chain.proceed(request)
            }
            .build()

        return ImageLoader.Builder(this)
            .okHttpClient(authImageClient)
            .crossfade(true)
            .build()
    }
}
