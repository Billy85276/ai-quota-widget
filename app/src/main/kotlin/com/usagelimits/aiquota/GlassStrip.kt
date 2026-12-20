package com.usagelimits.aiquota

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.LinearProgressIndicator
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.unit.ColorProvider
import com.usagelimits.R
import com.usagelimits.core.model.ProviderId

/**
 * The Apple-glass one-service strip (4x1), laid out like the design file: ONE glass pane (no card
 * inside the panel), a big icon, the plan name with the refresh button at the top right, then two
 * thick bars whose figure sits in a glass capsule, with the reset time at the right.
 * Every size scales with the widget's height (the design is 106 dp tall).
 */
@Composable
internal fun GlassStrip(
    frame: TQuotaFrame,
    root: GlanceModifier,
    provider: ProviderId,
    account: QuotaAccount,
    open: Action,
    wideReset: Boolean,
) {
    val theme = frame.prefs.theme
    val height = LocalSize.current.height.value
    val s = (height / 106f).coerceIn(0.62f, 1.35f)
    fun u(v: Float): Dp = (v * s).dp
    fun sp(v: Float): Int = (v * s).toInt().coerceAtLeast(8)

    val cells = miniCells(account, frame.prefs.miniBars)
    Row(
        root.padding(horizontal = 12.dp, vertical = u(6f)).clickable(open),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(ImageProvider(icon(provider)), provider.displayName, modifier = GlanceModifier.size(u(58f)))
        Spacer(GlanceModifier.width(u(10f)))
        Column(GlanceModifier.defaultWeight().fillMaxHeight(), verticalAlignment = Alignment.CenterVertically) {
            Row(GlanceModifier.fillMaxWidth().height(u(28f)), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    account.title, maxLines = 1, modifier = GlanceModifier.defaultWeight(),
                    style = text(theme.ink, sp(18f), FontWeight.Bold),
                )
                Spacer(GlanceModifier.width(4.dp))
                GlassRefresh(theme, u(26f))
            }
            Spacer(GlanceModifier.height(u(3f)))
            val context = LocalContext.current
            val resets = cells.map { glassReset(context, it, frame) }
            // One width for every row's time: as wide as the longest one, so a row with no date does
            // not leave a gap and the bars all end together.
            val timeW = if (wideReset) resets.maxOfOrNull { it.length }?.takeIf { it > 0 }?.let { (it * 6.4f + 6f) * s } else null
            cells.forEachIndexed { index, cell ->
                if (index > 0) Spacer(GlanceModifier.height(u(4f)))
                GlassRow(frame, cell, account.stale, resets[index], timeW, s)
            }
        }
    }
}

@Composable
private fun GlassRefresh(theme: WidgetTheme, side: Dp) {
    val context = LocalContext.current
    Box(
        GlanceModifier.size(side).background(ImageProvider(R.drawable.aiq_chip))
            .clickable(actionRunCallback<QuotaRefreshAction>()),
        contentAlignment = Alignment.Center,
    ) {
        Image(
            ImageProvider(R.drawable.ic_refresh),
            context.getString(R.string.aiq_refresh),
            modifier = GlanceModifier.size(15.dp),
            colorFilter = ColorFilter.tint(ColorProvider(theme.ink)),
        )
    }
}

@Composable
private fun GlassRow(frame: TQuotaFrame, cell: QuotaCell, stale: Boolean, reset: String, timeW: Float?, s: Float) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val shown = shownPercent(cell, frame.mode)
    val barColor = ColorProvider(if (stale) theme.muted else usageColor(theme, cell.usedPercent ?: 0.0))
    val capBg = ColorProvider(if (theme.light) Color(0xDBFFFFFF) else Color(0xD10F172A))
    Row(GlanceModifier.fillMaxWidth().height((27f * s).dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            kindText(context, cell.kind, frame.prefs), maxLines = 1,
            modifier = GlanceModifier.width((42f * s).dp),
            style = text(theme.ink, (15f * s).toInt().coerceAtLeast(10), FontWeight.Bold, TextAlign.Center),
        )
        Spacer(GlanceModifier.width((6f * s).dp))
        Box(GlanceModifier.defaultWeight().height((25f * s).dp), contentAlignment = Alignment.Center) {
            LinearProgressIndicator(
                progress = if (shown == null) 0f else shown / 100f,
                modifier = GlanceModifier.fillMaxSize(), color = barColor, backgroundColor = ColorProvider(theme.track),
            )
            Text(
                if (shown == null) "–" else "$shown%", maxLines = 1,
                modifier = GlanceModifier.background(capBg).cornerRadius(11.dp).padding(horizontal = 9.dp),
                style = text(theme.ink, (15f * s).toInt().coerceAtLeast(10), FontWeight.Bold, TextAlign.Center),
            )
        }
        if (timeW != null) {
            Spacer(GlanceModifier.width((6f * s).dp))
            Text(
                reset, maxLines = 1, modifier = GlanceModifier.width(timeW.dp),
                style = text(theme.muted, (12f * s).toInt().coerceAtLeast(9), FontWeight.Medium),
            )
        }
    }
}

/** The reset time a glass row shows: "due", a clock time, or nothing. */
private fun glassReset(context: android.content.Context, cell: QuotaCell, frame: TQuotaFrame): String = when {
    cell.state == CellState.DUE -> context.getString(R.string.aiq_due)
    cell.resetAt != null && cell.resetAt > frame.nowMs -> clockTime(cell.resetAt, frame.nowMs, frame.prefs.clock24)
    else -> ""
}
