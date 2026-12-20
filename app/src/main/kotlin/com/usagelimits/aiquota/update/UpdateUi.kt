package com.usagelimits.aiquota.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import com.usagelimits.BuildConfig
import com.usagelimits.R
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

sealed interface UpdateState {
    data object Idle : UpdateState
    data object Checking : UpdateState
    data object UpToDate : UpdateState
    data class CheckFailed(val reason: String) : UpdateState
    data class Available(val info: UpdateInfo) : UpdateState
    data class Downloading(val info: UpdateInfo, val percent: Int) : UpdateState
    data class NeedsPermission(val info: UpdateInfo) : UpdateState
    data class DownloadFailed(val info: UpdateInfo, val reason: String) : UpdateState
}

/** One shared update flow, so the start-up dialog and the settings card never download twice. */
object UpdateController {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val mutable = MutableStateFlow<UpdateState>(UpdateState.Idle)
    val state: StateFlow<UpdateState> = mutable

    /** Whether the start-up dialog should show; "Later" hides it until the next check. */
    private val mutablePrompt = MutableStateFlow(false)
    val prompt: StateFlow<Boolean> = mutablePrompt

    private var lastCheckAt = 0L
    private val updater by lazy { Updater(BuildConfig.UPDATE_MANIFEST_URL, BuildConfig.VERSION_CODE.toLong()) }

    val downloadPage: String get() = BuildConfig.UPDATE_MANIFEST_URL.substringBeforeLast('/') + "/"

    /** [manual] checks always run and report; automatic ones run at most every half hour. */
    fun check(manual: Boolean) {
        val current = mutable.value
        if (current is UpdateState.Checking || current is UpdateState.Downloading) return
        val now = System.currentTimeMillis()
        if (!manual && now - lastCheckAt < AUTO_INTERVAL_MS) return
        lastCheckAt = now
        mutable.value = UpdateState.Checking
        scope.launch {
            mutable.value = when (val result = updater.check()) {
                is CheckResult.Available -> UpdateState.Available(result.info).also { mutablePrompt.value = true }
                CheckResult.UpToDate -> UpdateState.UpToDate
                is CheckResult.Failed -> UpdateState.CheckFailed(result.reason)
            }
        }
    }

    fun later() {
        mutablePrompt.value = false
    }

    /** Download, verify and hand over to the system installer in one tap. */
    fun update(context: Context, info: UpdateInfo) {
        val app = context.applicationContext
        if (mutable.value is UpdateState.Downloading) return
        mutable.value = UpdateState.Downloading(info, 0)
        scope.launch {
            try {
                val file = updater.download(info, Updater.updateDirectory(app)) { percent ->
                    mutable.value = UpdateState.Downloading(info, percent)
                }
                if (!Updater.canInstall(app)) {
                    mutable.value = UpdateState.NeedsPermission(info)
                    Updater.openInstallPermission(app)
                } else {
                    mutable.value = UpdateState.Available(info)
                    UpdateInstaller.install(app, file)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                mutable.value = UpdateState.DownloadFailed(info, e.message ?: e.javaClass.simpleName)
            }
        }
    }

    fun openDownloadPage(context: Context) = context.startActivity(
        Intent(Intent.ACTION_VIEW, Uri.parse(downloadPage)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    )

    private const val AUTO_INTERVAL_MS = 30 * 60_000L
}

/** Checks when the app opens and offers a newer build. */
@Composable
fun UpdatePrompt() {
    val context = LocalContext.current
    val state by UpdateController.state.collectAsState()
    val show by UpdateController.prompt.collectAsState()
    LaunchedEffect(Unit) { UpdateController.check(manual = false) }

    val info = when (val s = state) {
        is UpdateState.Available -> s.info
        is UpdateState.Downloading -> s.info
        is UpdateState.NeedsPermission -> s.info
        is UpdateState.DownloadFailed -> s.info
        else -> null
    }
    if (!show || info == null) return
    val busy = state is UpdateState.Downloading
    AlertDialog(
        onDismissRequest = UpdateController::later,
        title = { Text(stringResource(R.string.aiq_update_title, info.versionName)) },
        text = {
            Column {
                Text(updateKindText(info), style = MaterialTheme.typography.titleSmall)
                if (info.notes.isNotBlank()) Text(info.notes)
                UpdateStatusText(state)
                if (info.changeUrl.isNotBlank()) {
                    TextButton(onClick = {
                        context.startActivity(
                            Intent(Intent.ACTION_VIEW, Uri.parse(info.changeUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                        )
                    }) { Text(stringResource(R.string.aiq_update_view_changes)) }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { UpdateController.update(context, info) }, enabled = !busy) {
                Text(stringResource(R.string.aiq_update_now))
            }
        },
        dismissButton = {
            TextButton(onClick = UpdateController::later) { Text(stringResource(R.string.aiq_update_later)) }
        },
    )
}

/** The one line that says where the update stands. */
@Composable
fun UpdateStatusText(state: UpdateState) {
    val line = when (state) {
        UpdateState.Checking -> stringResource(R.string.aiq_checking)
        UpdateState.UpToDate -> stringResource(R.string.aiq_up_to_date)
        is UpdateState.CheckFailed -> stringResource(R.string.aiq_check_failed, state.reason)
        is UpdateState.Available -> stringResource(R.string.aiq_update_title, state.info.versionName) + "（" + updateKindText(state.info) + "）"
        is UpdateState.Downloading -> stringResource(R.string.aiq_downloading, state.percent)
        is UpdateState.NeedsPermission -> stringResource(R.string.aiq_allow_install)
        is UpdateState.DownloadFailed -> stringResource(R.string.aiq_download_failed, state.reason)
        UpdateState.Idle -> null
    }
    if (line != null) Text(line, style = MaterialTheme.typography.bodyMedium)
}

/** 這次更新是完整 App（要安裝 APK）還是只有內容（不用重裝），讓使用者一眼知道會發生什麼事。 */
@Composable
fun updateKindText(info: UpdateInfo): String =
    if (info.needsApk) {
        val size = if (info.sizeBytes > 0) stringResource(R.string.aiq_update_size, info.sizeBytes / 1_048_576.0) else ""
        stringResource(R.string.aiq_update_kind_apk) + size
    } else {
        stringResource(R.string.aiq_update_kind_content)
    }
