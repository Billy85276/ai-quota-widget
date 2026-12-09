package com.usagelimits.aiquota

import android.widget.FrameLayout
import android.widget.RemoteViews
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.glance.appwidget.ExperimentalGlanceRemoteViewsApi
import androidx.glance.appwidget.GlanceRemoteViews
import com.usagelimits.core.database.AccountUsage
import com.usagelimits.core.model.PercentDisplay
import com.usagelimits.core.model.ProviderAccount
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.model.SnapshotStatus
import com.usagelimits.core.model.UsageScope
import com.usagelimits.core.model.UsageSnapshot
import com.usagelimits.core.model.UsageWindow
import com.usagelimits.core.model.WindowCategory

/**
 * Figures for the preview when nothing is signed in yet, so the settings screen is never empty.
 * They are shaped like real accounts, so the preview goes through the same code as the widget.
 */
internal fun samplePreviewUsage(now: Long): List<AccountUsage> {
    fun account(id: String, provider: ProviderId, name: String, plan: String?) = ProviderAccount(
        localId = id, provider = provider, externalAccountId = id, email = null, displayName = name,
        plan = plan, credentialReference = id, createdAt = 0, lastSuccessfulSync = now,
    )

    fun window(category: WindowCategory, used: Double, hours: Long, group: String? = null, scope: UsageScope = UsageScope.GLOBAL) =
        UsageWindow(
            id = "$category-$group", label = category.name, category = category, usedPercent = used,
            periodSeconds = null, resetAt = now + hours * 3_600_000, exhausted = false, group = group, scope = scope,
        )

    fun usage(account: ProviderAccount, vararg windows: UsageWindow) =
        AccountUsage(account, UsageSnapshot(account.localId, now, SnapshotStatus.OK, windows.toList()))

    return listOf(
        usage(
            account("preview-claude", ProviderId.CLAUDE, "claude", "Max"),
            window(WindowCategory.FIVE_HOUR, 7.0, 3), window(WindowCategory.WEEKLY, 52.0, 22),
        ),
        usage(
            account("preview-codex", ProviderId.CODEX, "codex", "Plus"),
            window(WindowCategory.FIVE_HOUR, 37.0, 2), window(WindowCategory.WEEKLY, 76.0, 5),
        ),
        usage(
            account("preview-antigravity", ProviderId.ANTIGRAVITY, "gemini", null),
            window(WindowCategory.WEEKLY, 23.0, 160, "Gemini Models", UsageScope.MODEL),
        ),
    )
}

/** What the preview draws: the same frame the widget itself is given. */
internal fun previewFrame(usage: List<AccountUsage>, prefs: WidgetPrefs, now: Long): TQuotaFrame {
    val data = usage.ifEmpty { samplePreviewUsage(now) }
    return TQuotaFrame(
        board = QuotaBoardBuilder.build(data, prefs.primaryByProvider, now, Long.MAX_VALUE),
        prefs = prefs,
        mode = PercentDisplay.USED,
        nowMs = now,
    )
}

/**
 * The widget itself, drawn by the same Glance code at the size a launcher would give it, so the
 * preview can never differ from what lands on the home screen (and cannot cut text the widget
 * does not cut). It is redrawn the moment [frame] changes.
 */
@OptIn(ExperimentalGlanceRemoteViewsApi::class)
@Composable
internal fun LiveWidgetPreview(frame: TQuotaFrame, size: DpSize, caption: String) {
    val context = LocalContext.current
    var views by remember { mutableStateOf<RemoteViews?>(null) }
    LaunchedEffect(frame, size) {
        views = GlanceRemoteViews().compose(context, size) { TQuotaContent(frame) }.remoteViews
    }
    Column {
        Text(caption, fontSize = 11.sp, color = Color.Gray)
        Spacer(Modifier.height(4.dp))
        Box(Modifier.size(size.width, size.height)) {
            AndroidView(
                factory = { FrameLayout(it) },
                modifier = Modifier.fillMaxSize(),
                update = { host ->
                    host.removeAllViews()
                    views?.let { host.addView(it.apply(context, host)) }
                },
            )
            // A picture only: a tap on the preview must not refresh, pause or open anything.
            Box(Modifier.fillMaxSize().pointerInput(Unit) { detectTapGestures { } })
        }
    }
}
