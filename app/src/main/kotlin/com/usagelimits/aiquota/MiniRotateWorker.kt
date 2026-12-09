package com.usagelimits.aiquota

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.flow.first
import java.util.concurrent.TimeUnit

/**
 * Repaints the one-row widget when its rotation should move to the next service.
 * Reads only local settings; WorkManager may defer it, and the index is computed from the clock
 * on every repaint, so a late run still lands on the right service.
 */
class MiniRotateWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val store = AiQuotaPrefs(applicationContext)
        val prefs = store.prefs.first()
        if (!rotating(prefs)) return Result.success()
        store.tick(System.currentTimeMillis())
        TQuotaWidget().updateAll(applicationContext)
        enqueue(applicationContext, prefs, ExistingWorkPolicy.APPEND_OR_REPLACE)
        return Result.success()
    }

    companion object {
        private const val NAME = "aiq_mini_rotate"

        internal fun rotating(prefs: WidgetPrefs) =
            prefs.layout == LayoutMode.TILES && prefs.miniScope == MiniScope.ROTATE && !prefs.miniPaused

        /** Starts, moves or stops the timer to match the settings. */
        suspend fun schedule(context: Context, replace: Boolean = true) {
            val app = context.applicationContext
            val prefs = AiQuotaPrefs(app).prefs.first()
            if (!rotating(prefs)) {
                WorkManager.getInstance(app).cancelUniqueWork(NAME)
                return
            }
            enqueue(app, prefs, if (replace) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.KEEP)
        }

        private fun enqueue(context: Context, prefs: WidgetPrefs, policy: ExistingWorkPolicy) {
            val period = prefs.rotateMs
            val now = System.currentTimeMillis()
            val into = if (prefs.miniAnchorAt in 1 until now) (now - prefs.miniAnchorAt) % period else 0L
            val delay = (period - into).coerceAtLeast(5_000L)
            WorkManager.getInstance(context).enqueueUniqueWork(
                NAME, policy,
                OneTimeWorkRequestBuilder<MiniRotateWorker>().setInitialDelay(delay, TimeUnit.MILLISECONDS).build(),
            )
        }
    }
}
