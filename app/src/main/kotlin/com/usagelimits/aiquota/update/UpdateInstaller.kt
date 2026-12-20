package com.usagelimits.aiquota.update

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import com.usagelimits.R
import java.io.File

/** What the person chose about updates; kept apart from the quota settings so it survives a reset. */
object UpdatePrefs {
    private const val FILE = "aiq_update_check"
    // 新鍵名：舊版預設為開，換名後所有人回到預設（關），不會再在解鎖時被 Google 掃描提示打斷
    private const val AUTO_INSTALL = "auto_install_v2"
    private const val AUTO_TRIED = "auto_tried_version"

    /** Off by default: the background only downloads and notifies; installing happens when the person taps. */
    fun autoInstall(context: Context): Boolean =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getBoolean(AUTO_INSTALL, false)

    fun setAutoInstall(context: Context, value: Boolean) {
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putBoolean(AUTO_INSTALL, value).apply()
    }

    /** The newest build the background installer already tried, so one build is never pushed twice. */
    fun autoTried(context: Context): Long =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getLong(AUTO_TRIED, 0L)

    fun setAutoTried(context: Context, versionCode: Long) {
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putLong(AUTO_TRIED, versionCode).apply()
    }
}

/**
 * Installs a downloaded, checksum-verified build through a system install session.
 *
 * From Android 12, an app that installed itself last may update itself without a confirmation
 * screen. The first update after a download from the browser still asks once (the browser was the
 * installer then); every later one can be silent. Where Android wants a confirmation, the result
 * receiver opens it, or posts a notification when the app is not on screen.
 */
object UpdateInstaller {

    /** True when this app is the one that installed itself, the condition for a silent update. */
    fun installedBySelf(context: Context): Boolean =
        Build.VERSION.SDK_INT >= 30 && runCatching {
            context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName == context.packageName
        }.getOrDefault(false)

    /** Streams [apk] into an install session and commits it; the outcome goes to [UpdateInstallReceiver]. */
    fun installWithSession(context: Context, apk: File) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        try {
            installer.openSession(id).use { session ->
                apk.inputStream().use { input ->
                    session.openWrite("base.apk", 0, apk.length()).use { out ->
                        input.copyTo(out)
                        session.fsync(out)
                    }
                }
                val result = PendingIntent.getBroadcast(
                    context, id,
                    Intent(context, UpdateInstallReceiver::class.java).setPackage(context.packageName),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
                )
                session.commit(result.intentSender)
            }
        } catch (e: Exception) {
            runCatching { installer.abandonSession(id) }
            throw e
        }
    }

    /** The tap-to-update path: the session first, the plain installer screen if the session cannot start. */
    fun install(context: Context, apk: File) {
        runCatching { installWithSession(context, apk) }.onFailure { Updater.install(context, apk) }
    }
}

/** Receives what the system installer decided about an update session. */
class UpdateInstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = confirmIntent(intent) ?: return
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                val onScreen = ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
                if (onScreen && runCatching { context.startActivity(confirm) }.isSuccess) return
                val open = PendingIntent.getActivity(
                    context, 4722, confirm, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                UpdateCheckWorker.post(
                    context,
                    context.getString(R.string.aiq_update_confirm_title),
                    context.getString(R.string.aiq_update_confirm_body),
                    open,
                )
            }
            PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> Unit
            else -> {
                val reason = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty()
                UpdateCheckWorker.post(
                    context,
                    context.getString(R.string.aiq_update_install_failed),
                    reason,
                    UpdateCheckWorker.openApp(context),
                )
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun confirmIntent(intent: Intent): Intent? =
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
        else intent.getParcelableExtra(Intent.EXTRA_INTENT)
}
