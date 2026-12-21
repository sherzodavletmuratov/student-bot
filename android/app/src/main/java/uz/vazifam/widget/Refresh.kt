package uz.vazifam.widget

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class RefreshWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val ctx = applicationContext
        val key = Prefs.key(ctx)
        if (key != null) {
            try {
                val txt = Api.fetch(key)
                Today.parse(txt) // validate
                Prefs.setCache(ctx, txt)
                Prefs.setError(ctx, null)
            } catch (e: BadKeyException) {
                Prefs.setError(ctx, "Kalit noto'g'ri")
            } catch (e: Exception) {
                Prefs.setError(ctx, "Internet yo'q")
            }
        }
        TodayWidget.updateAll(ctx)
        return Result.success()
    }
}

object Sched {
    fun periodic(ctx: Context) {
        val req = PeriodicWorkRequestBuilder<RefreshWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(ctx.applicationContext)
            .enqueueUniquePeriodicWork("vazifam-periodic", ExistingPeriodicWorkPolicy.KEEP, req)
    }

    fun now(ctx: Context) {
        WorkManager.getInstance(ctx.applicationContext).enqueue(OneTimeWorkRequestBuilder<RefreshWorker>().build())
    }

    fun cancel(ctx: Context) {
        WorkManager.getInstance(ctx.applicationContext).cancelUniqueWork("vazifam-periodic")
    }
}
