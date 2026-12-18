package com.example.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.example.ClipVaultApp
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val app = applicationContext as? ClipVaultApp ?: return Result.failure()
        val repository = app.container.vaultRepository

        val syncOutcome = repository.syncAllNow()
        return when {
            syncOutcome.isSuccess -> Result.success()
            syncOutcome.retryable -> Result.retry()
            else -> Result.failure()
        }
    }

    companion object {
        private const val UNIQUE_SYNC_WORK = "clipvault_supabase_sync"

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
