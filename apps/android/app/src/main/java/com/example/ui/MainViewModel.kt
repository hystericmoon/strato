package com.example.ui

import android.app.Application
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.ClipVaultApp
import com.example.data.local.CaptureItemEntity
import com.example.data.local.CollectionEntity
import com.example.data.prefs.AppSettings
import com.example.data.remote.AppUpdateInfo
import com.example.data.remote.UpdateCheckResult
import com.example.service.FloatingBubbleService
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class VaultFilterState(
    val query: String = "",
    val selectedCollectionId: String? = null,
    val selectedType: String? = null
)

data class UpdateDialogState(
    val updateInfo: AppUpdateInfo? = null,
    val downloadProgress: Float? = null,
    val downloadError: String? = null,
    val isChecking: Boolean = false,
    val lastCheckStatus: String? = null
)

class MainViewModel(application: Application) : AndroidViewModel(application) {

    private val app = application as ClipVaultApp
    private val container = app.container
    private val repository = container.vaultRepository
    private val settingsDataStore = container.settingsDataStore
    private val updateManager = container.appUpdateManager

    val settings: StateFlow<AppSettings> = repository.settingsFlow.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = AppSettings()
    )

    val collections: StateFlow<List<CollectionEntity>> = repository.collectionsFlow.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = emptyList()
    )

    val allItems: StateFlow<List<CaptureItemEntity>> = repository.itemsFlow.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = emptyList()
    )

    val queueItems: StateFlow<List<CaptureItemEntity>> = repository.queueFlow.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = emptyList()
    )

    val pendingCount: StateFlow<Int> = repository.pendingCountFlow.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = 0
    )

    val isBubbleRunning: StateFlow<Boolean> = FloatingBubbleService.isRunningFlow.asStateFlow()

    private val _filterState = MutableStateFlow(VaultFilterState())
    val filterState: StateFlow<VaultFilterState> = _filterState.asStateFlow()

    val filteredItems: StateFlow<List<CaptureItemEntity>> = combine(
        allItems,
        _filterState
    ) { items, filter ->
        val q = filter.query.trim().lowercase()
        items.filter { item ->
            val matchesCollection = filter.selectedCollectionId == null ||
                item.collectionId == filter.selectedCollectionId
            val matchesType = filter.selectedType == null || item.type == filter.selectedType
            val matchesQuery = q.isEmpty() ||
                item.title.orEmpty().lowercase().contains(q) ||
                item.url.orEmpty().lowercase().contains(q) ||
                item.content.orEmpty().lowercase().contains(q) ||
                item.tagsCsv.lowercase().contains(q)
            matchesCollection && matchesType && matchesQuery
        }
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = emptyList()
    )

    private val _isRefreshing = MutableStateFlow(false)
    val isRefreshing: StateFlow<Boolean> = _isRefreshing.asStateFlow()

    private val _isAuthBusy = MutableStateFlow(false)
    val isAuthBusy: StateFlow<Boolean> = _isAuthBusy.asStateFlow()

    private val _updateState = MutableStateFlow(UpdateDialogState())
    val updateState: StateFlow<UpdateDialogState> = _updateState.asStateFlow()

    private val _snackbarMessages = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val snackbarMessages = _snackbarMessages.asSharedFlow()

    private var didInitialLaunchWork = false

    fun onAppLaunched() {
        if (didInitialLaunchWork) return
        didInitialLaunchWork = true

        viewModelScope.launch {
            val current = settingsDataStore.currentSettings()
            if (current.bubbleEnabled && Settings.canDrawOverlays(app)) {
                FloatingBubbleService.start(app)
            }
            if (current.isSignedIn) {
                syncNow(silentIfNotSignedIn = true)
            }
            if (current.checkUpdatesOnLaunch && current.githubReleaseEndpoint.isNotBlank()) {
                checkForUpdates(silentIfUpToDate = true)
            }
        }
    }

    fun updateSearchQuery(query: String) {
        _filterState.value = _filterState.value.copy(query = query)
    }

    fun selectCollectionFilter(collectionId: String?) {
        _filterState.value = _filterState.value.copy(selectedCollectionId = collectionId)
    }

    fun selectTypeFilter(type: String?) {
        _filterState.value = _filterState.value.copy(selectedType = type)
    }

    fun syncNow(silentIfNotSignedIn: Boolean = false) {
        viewModelScope.launch {
            if (_isRefreshing.value) return@launch
            val current = settingsDataStore.currentSettings()
            if (!current.isSignedIn) {
                if (!silentIfNotSignedIn) {
                    _snackbarMessages.tryEmit("Sign in to Supabase in Settings to sync.")
                }
                return@launch
            }
            _isRefreshing.value = true
            val outcome = repository.syncAllNow()
            _isRefreshing.value = false
            if (outcome.isSuccess) {
                if (!silentIfNotSignedIn) {
                    val summary = buildString {
                        append("Synced ${outcome.pulledCollectionsCount} collections, ${outcome.pulledItemsCount} items")
                        if (outcome.uploadedCount > 0) {
                            append(" (${outcome.uploadedCount} uploaded)")
                        }
                    }
                    _snackbarMessages.tryEmit(summary)
                }
            } else if (!outcome.errorMessage.isNullOrBlank()) {
                _snackbarMessages.tryEmit(outcome.errorMessage)
            }
        }
    }

    fun saveCapture(
        textOrUrl: String,
        imageUri: Uri?,
        collectionId: String?,
        tagsInput: String,
        onComplete: (Result<CaptureItemEntity>) -> Unit
    ) {
        viewModelScope.launch {
            val result = repository.enqueueCapture(
                rawTextOrUrl = textOrUrl,
                imageUri = imageUri,
                collectionId = collectionId,
                tagsInput = tagsInput
            )
            result.onSuccess {
                _snackbarMessages.tryEmit("Saved to Vault — syncing in background")
            }.onFailure { err ->
                _snackbarMessages.tryEmit(err.message ?: "Unable to save item")
            }
            onComplete(result)
        }
    }

    fun createCollection(name: String, onDone: (Boolean) -> Unit) {
        viewModelScope.launch {
            val res = repository.createCollection(name)
            res.onSuccess { created ->
                _snackbarMessages.tryEmit("Created collection \"${created.name}\"")
                onDone(true)
            }.onFailure { err ->
                _snackbarMessages.tryEmit(err.message ?: "Failed to create collection")
                onDone(false)
            }
        }
    }

    fun deleteItem(item: CaptureItemEntity) {
        viewModelScope.launch {
            repository.deleteItem(item).onSuccess {
                _snackbarMessages.tryEmit("Deleted item")
            }.onFailure { err ->
                _snackbarMessages.tryEmit(err.message ?: "Delete failed")
            }
        }
    }

    fun retryFailedQueue() {
        viewModelScope.launch {
            repository.retryFailedItems()
            _snackbarMessages.tryEmit("Retrying queued items…")
        }
    }

    fun retryItem(localId: String) {
        viewModelScope.launch {
            repository.retrySingleItem(localId)
            _snackbarMessages.tryEmit("Scheduled retry")
        }
    }

    fun signIn(email: String, password: String, onSuccess: () -> Unit = {}) {
        viewModelScope.launch {
            _isAuthBusy.value = true
            val res = repository.signIn(email, password)
            _isAuthBusy.value = false
            res.onSuccess {
                _snackbarMessages.tryEmit("Signed in to Supabase — syncing Vault…")
                onSuccess()
                syncNow(silentIfNotSignedIn = true)
            }.onFailure { err ->
                _snackbarMessages.tryEmit(err.message ?: "Sign-in failed")
            }
        }
    }

    fun refreshSession() {
        viewModelScope.launch {
            _isAuthBusy.value = true
            val res = repository.refreshToken()
            _isAuthBusy.value = false
            res.onSuccess {
                _snackbarMessages.tryEmit("JWT session refreshed")
            }.onFailure { err ->
                _snackbarMessages.tryEmit(err.message ?: "Unable to refresh JWT")
            }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            _isAuthBusy.value = true
            repository.signOut()
            _isAuthBusy.value = false
            _snackbarMessages.tryEmit("Signed out")
        }
    }

    fun setBubbleEnabled(enabled: Boolean) {
        viewModelScope.launch {
            if (enabled) {
                if (!Settings.canDrawOverlays(app)) {
                    _snackbarMessages.tryEmit("Grant Display Over Other Apps permission first.")
                    return@launch
                }
                settingsDataStore.setBubbleEnabled(true)
                FloatingBubbleService.start(app)
                _snackbarMessages.tryEmit("Floating right-edge bubble started")
            } else {
                settingsDataStore.setBubbleEnabled(false)
                FloatingBubbleService.stop(app)
                _snackbarMessages.tryEmit("Floating bubble stopped")
            }
        }
    }

    fun setScreenshotAutoPrompt(enabled: Boolean) {
        viewModelScope.launch {
            settingsDataStore.setScreenshotAutoPrompt(enabled)
            _snackbarMessages.tryEmit(
                if (enabled) "Screenshot Auto-Prompt enabled" else "Screenshot Auto-Prompt disabled"
            )
        }
    }

    fun setThemeMode(mode: String) {
        viewModelScope.launch {
            settingsDataStore.setThemeMode(mode)
        }
    }

    fun setDynamicColor(enabled: Boolean) {
        viewModelScope.launch {
            settingsDataStore.setDynamicColor(enabled)
        }
    }

    fun saveUpdatePreferences(endpoint: String, checkOnLaunch: Boolean) {
        viewModelScope.launch {
            settingsDataStore.saveUpdateSettings(endpoint, checkOnLaunch)
            _snackbarMessages.tryEmit("Update preferences saved")
        }
    }

    fun checkForUpdates(
        overrideEndpoint: String? = null,
        silentIfUpToDate: Boolean = false
    ) {
        viewModelScope.launch {
            val endpoint = overrideEndpoint?.trim()
                ?.takeIf { it.isNotBlank() }
                ?: settingsDataStore.currentSettings().githubReleaseEndpoint

            if (endpoint.isBlank()) {
                if (!silentIfUpToDate) {
                    _snackbarMessages.tryEmit("Configure a GitHub Releases repo or endpoint first.")
                }
                return@launch
            }

            _updateState.value = _updateState.value.copy(
                isChecking = true,
                downloadError = null
            )

            when (val result = updateManager.checkForUpdates(endpoint)) {
                is UpdateCheckResult.UpdateAvailable -> {
                    _updateState.value = UpdateDialogState(
                        updateInfo = result.info,
                        isChecking = false,
                        lastCheckStatus = "Update ${result.info.tagName} available"
                    )
                }
                is UpdateCheckResult.UpToDate -> {
                    _updateState.value = _updateState.value.copy(
                        isChecking = false,
                        lastCheckStatus = "Up to date (${result.currentVersion})"
                    )
                    if (!silentIfUpToDate) {
                        _snackbarMessages.tryEmit("ClipVault is up to date (${result.latestTag})")
                    }
                }
                is UpdateCheckResult.Error -> {
                    _updateState.value = _updateState.value.copy(
                        isChecking = false,
                        lastCheckStatus = result.message
                    )
                    if (!silentIfUpToDate) {
                        _snackbarMessages.tryEmit(result.message)
                    }
                }
            }
        }
    }

    fun downloadAndInstallUpdate() {
        val info = _updateState.value.updateInfo ?: return
        val downloadUrl = info.apkDownloadUrl ?: return
        val filename = info.apkFilename ?: "clipvault-${info.tagName}.apk"

        if (!updateManager.canInstallPackages()) {
            _updateState.value = _updateState.value.copy(
                downloadError = "Allow \"Install unknown apps\" for ClipVault, then tap Download & Install again."
            )
            runCatching { app.startActivity(updateManager.buildUnknownSourcesSettingsIntent()) }
            return
        }

        viewModelScope.launch {
            _updateState.value = _updateState.value.copy(
                downloadProgress = 0.02f,
                downloadError = null
            )
            try {
                val apkFile = updateManager.downloadApk(
                    downloadUrl = downloadUrl,
                    filename = filename,
                    onProgress = { progress ->
                        _updateState.value = _updateState.value.copy(downloadProgress = progress)
                    }
                )
                updateManager.launchApkInstaller(apkFile)
                dismissUpdateDialog()
            } catch (e: Exception) {
                _updateState.value = _updateState.value.copy(
                    downloadProgress = null,
                    downloadError = e.message ?: "APK download failed"
                )
            }
        }
    }

    fun openExternalUrl(rawUrl: String) {
        val uri = runCatching { Uri.parse(rawUrl.trim()) }.getOrNull() ?: return
        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") {
            _snackbarMessages.tryEmit("Blocked unsupported URL scheme.")
            return
        }
        runCatching {
            val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            app.startActivity(intent)
        }.onFailure {
            _snackbarMessages.tryEmit("No browser available to open link.")
        }
    }

    fun dismissUpdateDialog() {
        _updateState.value = _updateState.value.copy(
            updateInfo = null,
            downloadProgress = null,
            downloadError = null
        )
    }
}
