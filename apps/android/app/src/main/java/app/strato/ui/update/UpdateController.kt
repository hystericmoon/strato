package app.strato.ui.update

import android.content.Intent
import app.strato.data.prefs.SettingsDataStore
import app.strato.data.remote.AppUpdateInfo
import app.strato.data.remote.AppUpdateManager
import app.strato.data.remote.UpdateCheckResult
import app.strato.data.remote.UpdateException
import app.strato.data.remote.UpdateFailure
import com.squareup.moshi.Moshi
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.TimeUnit

enum class CheckStatus { IDLE, CHECKING, UP_TO_DATE, AVAILABLE, FAILED }

sealed class UpdateStep {
    data object Offer : UpdateStep()
    data object NeedsPermission : UpdateStep()
    data class Downloading(val percent: Int?) : UpdateStep()
    data object Verifying : UpdateStep()

    /** Downloaded and verified; Android's installer has been, or is about to be, opened. */
    data class Ready(val file: File) : UpdateStep()
    data class Failed(val failure: UpdateFailure) : UpdateStep()
}

data class UpdateDialog(val info: AppUpdateInfo, val step: UpdateStep)

data class UpdateState(
    val status: CheckStatus = CheckStatus.IDLE,
    val available: AppUpdateInfo? = null,
    /** An automatic check found an update and it is waiting for a calm moment to be shown. */
    val promptPending: Boolean = false,
    val dialog: UpdateDialog? = null
)

/** Everything about in-app updates: when to check, the dialog's steps and the install hand-off. */
class UpdateController(
    private val manager: AppUpdateManager,
    private val store: SettingsDataStore,
    moshi: Moshi,
    private val scope: CoroutineScope,
    private val startActivity: (Intent) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
    private val io: CoroutineDispatcher = Dispatchers.IO
) {
    private val adapter = moshi.adapter(AppUpdateInfo::class.java)

    private val _state = MutableStateFlow(UpdateState())
    val state: StateFlow<UpdateState> = _state.asStateFlow()

    private var checkJob: Job? = null
    private var downloadJob: Job? = null
    private var foreground = false
    private var installerLaunched = false
    private var promptedVersion = 0
    private var cleanedUp = false

    fun onResume() {
        foreground = true
        if (!cleanedUp) {
            cleanedUp = true
            deleteStaleDownloads()
        }
        when (val step = _state.value.dialog?.step) {
            UpdateStep.NeedsPermission -> if (manager.canInstallPackages()) update()
            is UpdateStep.Ready -> if (!installerLaunched) install()
            null -> autoCheck()
            else -> Unit
        }
    }

    fun onStop() {
        foreground = false
    }

    private fun autoCheck() {
        if (checkJob?.isActive == true) return
        checkJob = scope.launch {
            val prefs = store.updatePrefs()
            if (!prefs.autoCheck) return@launch
            val elapsed = now() - prefs.lastCheckMillis
            if (elapsed in 0 until CHECK_INTERVAL_MILLIS) {
                restore(prefs.availableUpdateJson)
            } else {
                check(manual = false)
            }
        }
    }

    /** Shows what the last check found, without asking the server again. */
    private suspend fun restore(json: String?) {
        val info = json?.let { runCatching { adapter.fromJson(it) }.getOrNull() }
            ?.takeIf { it.versionCode > manager.installedVersionCode }
            ?: return
        if (info.versionCode == promptedVersion) return
        val prompt = !isSnoozed(info.versionCode)
        _state.update { it.copy(status = CheckStatus.AVAILABLE, available = info, promptPending = prompt) }
    }

    fun checkNow() {
        if (_state.value.status == CheckStatus.CHECKING) return
        checkJob?.cancel()
        _state.update { it.copy(status = CheckStatus.CHECKING) }
        checkJob = scope.launch { check(manual = true) }
    }

    private suspend fun check(manual: Boolean) {
        when (val result = manager.checkForUpdates()) {
            is UpdateCheckResult.Available -> {
                val info = result.info
                store.saveUpdateCheck(now(), adapter.toJson(info))
                val snoozed = isSnoozed(info.versionCode)
                _state.update {
                    val busy = it.dialog != null && it.dialog.step != UpdateStep.Offer
                    it.copy(
                        status = CheckStatus.AVAILABLE,
                        available = info,
                        promptPending = !manual && !snoozed,
                        // Asked for by hand, so the snooze does not apply.
                        dialog = if (manual && !busy) UpdateDialog(info, UpdateStep.Offer) else it.dialog
                    )
                }
            }
            UpdateCheckResult.UpToDate -> {
                store.saveUpdateCheck(now(), null)
                if (_state.value.dialog == null) deleteStaleDownloads()
                _state.update { it.copy(status = CheckStatus.UP_TO_DATE, available = null, promptPending = false) }
            }
            is UpdateCheckResult.Failed -> {
                if (result.serverAnswered) store.setLastUpdateCheck(now())
                // Automatic checks fail without a word.
                if (manual) _state.update { it.copy(status = CheckStatus.FAILED) }
            }
        }
    }

    private suspend fun isSnoozed(versionCode: Int): Boolean {
        val prefs = store.updatePrefs()
        val remaining = prefs.snoozedUntilMillis - now()
        return prefs.snoozedVersion == versionCode && remaining in 1..SNOOZE_MILLIS
    }

    fun setAutoCheck(enabled: Boolean) {
        scope.launch {
            store.setAutoUpdateCheck(enabled)
            if (!enabled) _state.update { it.copy(promptPending = false) }
        }
    }

    /** Called by the UI once nothing else is in the way. */
    fun showPrompt() {
        _state.update { state ->
            val info = state.available
            if (!state.promptPending || state.dialog != null || info == null) return@update state
            promptedVersion = info.versionCode
            state.copy(promptPending = false, dialog = UpdateDialog(info, UpdateStep.Offer))
        }
    }

    fun later() {
        val info = _state.value.dialog?.info ?: return
        downloadJob?.cancel()
        promptedVersion = info.versionCode
        _state.update { it.copy(dialog = null, promptPending = false) }
        scope.launch { store.snoozeUpdate(info.versionCode, now() + SNOOZE_MILLIS) }
    }

    /** "Update", "Try again", and the continuation once installing has been allowed. */
    fun update() {
        val dialog = _state.value.dialog ?: return
        val info = dialog.info
        // Not downloadJob.isActive: a job that has just shown "Failed" may still be finishing,
        // and "Try again" would be ignored. download() waits for it instead.
        if (dialog.step is UpdateStep.Downloading || dialog.step == UpdateStep.Verifying) return
        if (!manager.canInstallPackages()) {
            setStep(UpdateStep.NeedsPermission)
        } else {
            download(info)
        }
    }

    private fun download(info: AppUpdateInfo) {
        val previous = downloadJob
        installerLaunched = false
        setStep(UpdateStep.Downloading(null))
        downloadJob = scope.launch {
            // A cancelled download may still be deleting its files.
            previous?.cancelAndJoin()
            val job = coroutineContext.job
            fun progress(step: UpdateStep) = _state.update {
                if (!job.isActive || it.dialog == null) it else it.copy(dialog = it.dialog.copy(step = step))
            }
            try {
                val file = manager.downloadVerifiedApk(
                    info = info,
                    onProgress = { progress(UpdateStep.Downloading(it)) },
                    onVerifying = { progress(UpdateStep.Verifying) }
                )
                setStep(UpdateStep.Ready(file))
                // Android blocks activity starts from the background; onResume picks it up.
                if (foreground) install()
            } catch (e: CancellationException) {
                throw e
            } catch (e: UpdateException) {
                setStep(UpdateStep.Failed(e.failure))
            } catch (e: Exception) {
                setStep(UpdateStep.Failed(UpdateFailure.DOWNLOAD))
            }
        }
    }

    fun cancel() {
        downloadJob?.cancel()
        setStep(UpdateStep.Offer)
    }

    fun install() {
        val dialog = _state.value.dialog ?: return
        val file = (dialog.step as? UpdateStep.Ready)?.file ?: return
        when {
            !file.exists() -> download(dialog.info)
            !manager.canInstallPackages() -> setStep(UpdateStep.NeedsPermission)
            else -> runCatching {
                manager.launchApkInstaller(file)
                installerLaunched = true
            }.onFailure { setStep(UpdateStep.Failed(UpdateFailure.INSTALLER)) }
        }
    }

    fun openPermissionSettings() {
        runCatching { startActivity(manager.buildUnknownSourcesSettingsIntent()) }
            .onFailure { setStep(UpdateStep.Failed(UpdateFailure.INSTALLER)) }
    }

    private fun setStep(step: UpdateStep) {
        _state.update { it.copy(dialog = it.dialog?.copy(step = step)) }
    }

    private fun deleteStaleDownloads() {
        if (downloadJob?.isActive == true) return
        scope.launch { withContext(io) { manager.deleteStaleDownloads() } }
    }

    companion object {
        val CHECK_INTERVAL_MILLIS = TimeUnit.HOURS.toMillis(12)
        val SNOOZE_MILLIS = TimeUnit.DAYS.toMillis(3)
    }
}
