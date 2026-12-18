package app.strato.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.strato.StratoApp
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val app = applicationContext as? StratoApp ?: return Result.failure()
        val repository = app.container.vaultRepository

        val syncOutcome = repository.syncAllNow()
        return when {
            syncOutcome.isSuccess -> Result.success()
            syncOutcome.retryable && runAttemptCount + 1 < MAX_ATTEMPTS -> Result.retry()
            syncOutcome.retryable -> {
                // Out of attempts: show stuck captures as FAILED so the user can retry by hand.
                repository.markRetriesExhausted()
                Result.failure()
            }
            else -> Result.failure()
        }
    }

    companion object {
        /** Total attempts (first run + backoff retries) before giving up automatically. */
        const val MAX_ATTEMPTS = 5

        private const val UNIQUE_SYNC_WORK = "strato_supabase_sync"

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_SYNC_WORK)
        }

        fun enqueue(context: Context) {
            runCatching {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()

                val request = OneTimeWorkRequestBuilder<SyncWorker>()
                    .setConstraints(constraints)
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                    .build()

                WorkManager.getInstance(context.applicationContext)
                    .enqueueUniqueWork(
                        UNIQUE_SYNC_WORK,
                        ExistingWorkPolicy.APPEND_OR_REPLACE,
                        request
                    )
            }
        }
    }
}
