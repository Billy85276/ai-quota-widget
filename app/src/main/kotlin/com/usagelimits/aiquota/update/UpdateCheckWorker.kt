package com.usagelimits.aiquota.update

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.usagelimits.BuildConfig
import com.usagelimits.R
import com.usagelimits.UsageLimitsActivity
import java.util.concurrent.TimeUnit

/**
 * Finds out about a new build without the app being opened: every 6 hours it reads `update.json`.
 *
 * A new build is downloaded and checked right away, so the tap on "Update now" later has nothing
 * left to wait for. If this app installed itself last and automatic install is on, the build is
 * handed to the system installer too, which on Android 12+ needs no confirmation. Otherwise one
 * notification per build says an update is ready.
 */
class UpdateCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val context = applicationContext
        val updater = Updater(BuildConfig.UPDATE_MANIFEST_URL, BuildConfig.VERSION_CODE.toLong())
        val info = (updater.check() as? CheckResult.Available)?.info ?: return Result.success()
        val file = runCatching { updater.download(info, Updater.updateDirectory(context)) {} }.getOrNull()

        val canAutoInstall = file != null && UpdatePrefs.autoInstall(context) && Updater.canInstall(context) &&
            UpdateInstaller.installedBySelf(context) && UpdatePrefs.autoTried(context) < info.versionCode
        if (canAutoInstall && file != null) {
            UpdatePrefs.setAutoTried(context, info.versionCode)
            if (runCatching { UpdateInstaller.installWithSession(context, file) }.isSuccess) return Result.success()
        }
        notifyOnce(context, info)
        return Result.success()
    }

    companion object {
        private const val WORK_NAME = "aiq_update_check"
        private const val CHANNEL_ID = "aiq_updates"
        private const val NOTIFICATION_ID = 4721
        private const val PREFS = "aiq_update_check"
        private const val KEY_NOTIFIED = "notified_version"

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<UpdateCheckWorker>(6, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setInitialDelay(15, TimeUnit.MINUTES)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun openApp(context: Context): PendingIntent = PendingIntent.getActivity(
            context, NOTIFICATION_ID, Intent(context, UsageLimitsActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        /** One notification per build, however many times the check runs. */
        fun notifyOnce(context: Context, info: UpdateInfo) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            if (prefs.getLong(KEY_NOTIFIED, 0L) >= info.versionCode) return
            val kind = context.getString(if (info.needsApk) R.string.aiq_update_kind_apk_short else R.string.aiq_update_kind_content)
            val text = kind + "：" + info.notes.ifBlank { context.getString(R.string.aiq_update_notify_body) }
            val changes = info.changeUrl.takeIf { it.isNotBlank() }?.let { url ->
                PendingIntent.getActivity(
                    context, NOTIFICATION_ID + 1,
                    Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
            }
            if (post(context, context.getString(R.string.aiq_update_notify_title, info.versionName), text, openApp(context), changes)) {
                prefs.edit().putLong(KEY_NOTIFIED, info.versionCode).apply()
            }
        }

        /**
         * Shows one update notification; false when the person has not allowed notifications.
         * [changes], when given, adds a "see what changed" button that opens the GitHub page.
         */
        fun post(context: Context, title: String, text: String, open: PendingIntent, changes: PendingIntent? = null): Boolean {
            if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) return false
            val manager = context.getSystemService(NotificationManager::class.java) ?: return false
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, context.getString(R.string.aiq_update_channel), NotificationManager.IMPORTANCE_DEFAULT),
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .apply { if (changes != null) addAction(0, context.getString(R.string.aiq_update_view_changes), changes) }
                .build()
            manager.notify(NOTIFICATION_ID, notification)
            return true
        }
    }
}
