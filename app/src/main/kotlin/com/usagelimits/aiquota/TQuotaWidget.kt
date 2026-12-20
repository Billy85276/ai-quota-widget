package com.usagelimits.aiquota

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.LinearProgressIndicator
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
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
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.usagelimits.R
import com.usagelimits.UsageLimitsActivity
import com.usagelimits.UsageLimitsApp
import com.usagelimits.core.model.PercentDisplay
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.model.Severity
import com.usagelimits.core.sync.SyncWorker
import com.usagelimits.navigation.ExternalRequest
import com.usagelimits.widget.UsageWidgetReceiver
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.floor
import kotlin.math.roundToInt

/** Everything one repaint of the T-shaped widget needs. */
data class TQuotaFrame(
    val board: QuotaBoard,
    val prefs: WidgetPrefs,
    val mode: PercentDisplay,
    val nowMs: Long,
    val refreshing: Boolean = false,
)

/** How much fits: chosen from the height the launcher actually gives, so nothing is cut in half. */
internal enum class Density { MINI, COMPACT, FULL }

/** Heights in dp at the default font size. */
internal object TQuotaMetrics {
    const val COMPACT_MIN = 176f
    const val FULL_MIN = 248f
    /** The full layout without any extra account. */
    const val FULL_BASE = 242f
    /** From here the full layout uses taller bars. */
    const val ROOMY_MIN = 286f
    const val EXTRA_ROW = 48f

    fun density(heightDp: Float, fontScale: Float): Density {
        val scale = fontScale.coerceAtLeast(1f)
        return when {
            heightDp >= FULL_MIN * scale -> Density.FULL
            heightDp >= COMPACT_MIN * scale -> Density.COMPACT
            else -> Density.MINI
        }
    }

    /** How many extra-account rows fit under the full layout. */
    fun extraRows(heightDp: Float, fontScale: Float, rowExtra: Float = 0f): Int {
        val scale = fontScale.coerceAtLeast(1f)
        return floor((heightDp - FULL_BASE * scale) / ((EXTRA_ROW + rowExtra) * scale)).toInt().coerceIn(0, 4)
    }
}

class TQuotaWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val frames = observeFrames(context)
        val initial = frames.first()
        provideContent {
            val frame by frames.collectAsState(initial)
            TQuotaContent(frame)
        }
    }
}

/** The 4x3 entry in the widget picker; it keeps the name placed widgets already use. */
class TQuotaWidgetReceiver : UsageWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TQuotaWidget()
}

/** The 4x2 entry in the picker. Every size is resizable; these entries only differ in the size they start at. */
class TQuotaStdWidgetReceiver : UsageWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TQuotaWidget()
}

/** The 4x1 entry in the picker. */
class TQuotaMiniWidgetReceiver : UsageWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TQuotaWidget()
}

/** A size that holds text, grown with the system font so larger text is never cut. */
@Composable
internal fun sized(base: Int): Dp =
    (base * LocalContext.current.resources.configuration.fontScale.coerceAtLeast(1f)).dp

/** Reads only the local cache and preferences: no provider calls and no credentials. */
internal fun observeFrames(context: Context, now: () -> Long = System::currentTimeMillis): Flow<TQuotaFrame> = flow {
    val container = (context.applicationContext as? UsageLimitsApp)?.container ?: return@flow
    val store = AiQuotaPrefs(context)
    emitAll(
        combine(
            container.repository.observeAccountUsage(),
            store.prefs,
            container.settingsStore.settings,
            container.settingsStore.diagnostics.map { it.lastWidgetRefreshAt }.distinctUntilChanged(),
            store.refreshRequestedAt,
        ) { accounts, prefs, settings, repaintedAt, requestedAt ->
            val at = now()
            TQuotaFrame(
                board = QuotaBoardBuilder.build(
                    accounts, prefs.primaryByProvider, at, Severity.staleAfterMs(settings.syncIntervalMinutes),
                ),
                prefs = prefs,
                mode = settings.percentDisplay,
                nowMs = at,
                refreshing = requestedAt > (repaintedAt ?: 0L) && at - requestedAt < REFRESH_NOTE_MS,
            )
        },
    )
}

private const val REFRESH_NOTE_MS = 60_000L

@Composable
internal fun TQuotaContent(frame: TQuotaFrame) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val size = LocalSize.current
    val fontScale = context.resources.configuration.fontScale
    val usableHeight = size.height.value - frame.prefs.labelExtraDp
    val density = TQuotaMetrics.density(usableHeight, fontScale)
    val root = GlanceModifier.fillMaxSize()
        .background(ImageProvider(theme.panel))
        .clickable(actionStartActivity(ExternalRequest.openOverview(context)))

    // One row tall is its own widget with its own settings; it does not follow the standard layout.
    if (usableHeight < TilesMetrics.COMPACT_MIN * fontScale.coerceAtLeast(1f)) {
        MiniStrip(frame, root, size.width.value, fontScale)
        return
    }
    // The default look: three equal tiles. The earlier one-over-two shape stays available as "classic".
    if (frame.prefs.layout == LayoutMode.TILES) {
        TilesContent(frame, root, size.width.value, usableHeight, fontScale)
        return
    }

    when (density) {
        Density.MINI -> ClassicMini(frame, root)

        else -> Column(root.padding(8.dp)) {
            val full = density == Density.FULL
            Header(frame)
            Spacer(GlanceModifier.height(if (full) 6.dp else 3.dp))

            val claude = frame.board.column(ProviderId.CLAUDE)
            val codex = frame.board.column(ProviderId.CODEX)
            val antigravity = frame.board.column(ProviderId.ANTIGRAVITY)
            var budget = if (full) TQuotaMetrics.extraRows(usableHeight, fontScale, frame.prefs.labelExtraDp / 2f) else 0
            val claudeRows = visibleExtras(frame, claude, budget)
            budget -= claudeRows
            val codexRows = visibleExtras(frame, codex, budget)
            val antigravityRows = visibleExtras(frame, antigravity, budget)
            // Whether the reset column has room beside the wide bars.
            val wideReset = size.width.value >= 290f * fontScale.coerceAtLeast(1f)
            // With nothing unfolded the two bands share the height. Unfolded accounts keep
            // their own height instead, because an equal share could cut them off.
            val stretch = claudeRows + codexRows + antigravityRows == 0
            val roomy = full && stretch &&
                usableHeight >= TQuotaMetrics.ROOMY_MIN * fontScale.coerceAtLeast(1f)

            ProviderCard(
                frame, claude,
                if (stretch) GlanceModifier.fillMaxWidth().defaultWeight() else GlanceModifier.fillMaxWidth(),
                wide = true, full = full, roomy = roomy,
                showReset = wideReset, extraRows = claudeRows, canExpand = budget + claudeRows > 0,
            )
            Spacer(GlanceModifier.height(if (full) 6.dp else 4.dp))
            Row(
                if (stretch) GlanceModifier.fillMaxWidth().defaultWeight() else GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.Top,
            ) {
                val half = if (stretch) GlanceModifier.fillMaxHeight() else GlanceModifier
                ProviderCard(
                    frame, codex, half.defaultWeight(), wide = false, full = full, roomy = roomy,
                    showReset = false, extraRows = codexRows, canExpand = budget > 0,
                )
                Spacer(GlanceModifier.width(6.dp))
                ProviderCard(
                    frame, antigravity, half.defaultWeight(), wide = false, full = full, roomy = roomy,
                    showReset = false, extraRows = antigravityRows, canExpand = budget > 0,
                )
            }
        }
    }
}

/** The earlier smallest size: one line of text per service. */
@Composable
internal fun ClassicMini(frame: TQuotaFrame, root: GlanceModifier) {
    Column(
        root.padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AiQuotaFeatures.providers.forEachIndexed { index, provider ->
            MiniRow(
                frame, frame.board.column(provider), showRefresh = index == 0,
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
            )
        }
    }
}

/** Other accounts, then other model pools of the primary account. */
private data class Extra(val label: String, val pool: QuotaPool, val accountId: String?, val account: QuotaAccount? = null)

private fun extrasOf(column: QuotaColumn): List<Extra> =
    column.extras.map { Extra(it.label, it.main, it.id, it) } +
        column.primary?.otherPools.orEmpty().map { Extra(it.label.orEmpty(), it, null) }

/** The word a card shows instead of figures when there is nothing to measure. */
internal fun noDataLabel(context: Context, kind: NoData): String = context.getString(
    when (kind) {
        NoData.SIGNED_OUT -> R.string.ui_nodata_signed_out
        NoData.FAILED -> R.string.ui_nodata_failed
        NoData.MISSING -> R.string.ui_nodata_missing
    },
)

/** One short sentence under that word; short, because a card is narrow. */
internal fun noDataReason(context: Context, kind: NoData): String = context.getString(
    when (kind) {
        NoData.SIGNED_OUT -> R.string.ui_nodata_widget_signed_out
        NoData.FAILED -> R.string.ui_nodata_widget_failed
        NoData.MISSING -> R.string.ui_nodata_widget_missing
    },
)

/** A bar with only its faint track: nothing is filled and no figure is written. */
@Composable
internal fun EmptyTrack(theme: WidgetTheme, modifier: GlanceModifier) {
    LinearProgressIndicator(
        progress = 0f,
        modifier = modifier,
        color = ColorProvider(theme.muted),
        backgroundColor = ColorProvider(theme.track.copy(alpha = 0.55f)),
    )
}

/** The state and its reason on one line, above the two empty bars. */
@Composable
private fun NoDataNote(frame: TQuotaFrame, kind: NoData) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val warn = if (theme.light) Color(0xFFB45309) else Color(0xFFEAB308)
    Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(noDataLabel(context, kind), maxLines = 1, style = text(warn, 11, FontWeight.Bold))
        Spacer(GlanceModifier.width(5.dp))
        Text(noDataReason(context, kind), maxLines = 1, modifier = GlanceModifier.defaultWeight(), style = text(theme.muted, 9))
    }
}

private fun visibleExtras(frame: TQuotaFrame, column: QuotaColumn, budget: Int): Int =
    if (column.provider.id in frame.prefs.expanded) minOf(extrasOf(column).size, budget.coerceAtLeast(0)) else 0

@Composable
internal fun Header(frame: TQuotaFrame) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val board = frame.board
    val updated = board.updatedAt
    val status = when {
        frame.refreshing -> context.getString(R.string.aiq_refreshing)
        updated == null -> context.getString(R.string.aiq_never)
        board.stale -> context.getString(R.string.aiq_update_failed, clockTime(updated, frame.nowMs, frame.prefs.clock24))
        else -> context.getString(R.string.aiq_updated, clockTime(updated, frame.nowMs, frame.prefs.clock24))
    }
    Row(GlanceModifier.fillMaxWidth().height(sized(26)), verticalAlignment = Alignment.CenterVertically) {
        Spacer(GlanceModifier.width(4.dp))
        val dot = when {
            board.stale || updated == null -> R.drawable.aiq_dot_warn
            theme.light -> R.drawable.aiq_dot_light
            else -> R.drawable.aiq_dot_dark
        }
        Image(ImageProvider(dot), null, modifier = GlanceModifier.size(8.dp))
        Spacer(GlanceModifier.width(6.dp))
        Text(context.getString(R.string.aiq_widget_name), maxLines = 1, style = text(theme.ink, 13, FontWeight.Bold))
        Spacer(GlanceModifier.defaultWeight())
        Text(status, maxLines = 1, style = text(theme.muted, 10, FontWeight.Medium))
        Spacer(GlanceModifier.width(6.dp))
        Box(
            GlanceModifier.size(26.dp).background(ImageProvider(R.drawable.aiq_chip))
                .clickable(actionRunCallback<CycleThemeAction>()),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                ImageProvider(R.drawable.ic_palette),
                context.getString(R.string.aiq_theme_cycle),
                modifier = GlanceModifier.size(15.dp),
                colorFilter = ColorFilter.tint(ColorProvider(theme.ink)),
            )
        }
        Spacer(GlanceModifier.width(6.dp))
        RefreshButton(theme, 26.dp)
    }
}

/** "name@gmail.com" becomes "n***@gmail.com"; anything else is shown as is. */
internal fun maskLabel(label: String): String {
    val at = label.indexOf('@')
    return if (at > 0) label.take(1) + "***" + label.substring(at) else label
}

@Composable
internal fun RefreshButton(theme: WidgetTheme, side: Dp) {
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
private fun ProviderCard(
    frame: TQuotaFrame,
    column: QuotaColumn,
    modifier: GlanceModifier,
    wide: Boolean,
    full: Boolean,
    roomy: Boolean,
    showReset: Boolean,
    extraRows: Int,
    canExpand: Boolean,
) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val account = column.primary
    val open = if (account == null) {
        actionStartActivity(ExternalRequest.openOverview(context))
    } else {
        openAccount(context, account.id)
    }
    Column(
        modifier.background(ImageProvider(theme.card))
            .padding(horizontal = 8.dp, vertical = if (full) 6.dp else 3.dp)
            .clickable(open),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val extras = extrasOf(column)
        Row(
            GlanceModifier.fillMaxWidth().height(sized(if (extras.isNotEmpty() && (wide || !full)) 30 else if (full) 22 else 18)),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Image(ImageProvider(icon(column.provider)), null, modifier = GlanceModifier.size(if (full) 20.dp else 16.dp))
            Spacer(GlanceModifier.width(5.dp))
            val name = account?.title ?: column.provider.displayName
            val mark = if (wide && column.accounts.size > 1) " " + context.getString(R.string.aiq_primary_mark) else ""
            Text(name + mark, maxLines = 1, modifier = GlanceModifier.defaultWeight(), style = text(theme.ink, 12, FontWeight.Bold))
            // On the narrow columns the chip moves to the footer so account names have room.
            if (extras.isNotEmpty() && (wide || !full)) {
                MoreChip(theme, column.provider, extras.size - extraRows, extraRows > 0, canExpand, open)
            }
        }
        if (account == null) {
            Text(context.getString(R.string.aiq_sign_in), maxLines = 1, style = text(theme.muted, 10))
            Spacer(GlanceModifier.height(sized(if (full) 34 else 14)))
        } else {
            if (full && account.label.isNotBlank()) {
                Text(maskLabel(account.label), maxLines = 1, style = text(theme.muted, 9))
            }
            val noData = account.noData
            if (noData != null) {
                NoDataNote(frame, noData)
                Bar(frame, account.main.short, wide, showReset, stale = true, roomy = roomy, empty = true)
                Bar(frame, account.main.long, wide, showReset, stale = true, roomy = roomy, empty = true)
            } else {
                Bar(frame, account.main.short, wide, showReset, stale = account.stale, roomy = roomy)
                Bar(frame, account.main.long, wide, showReset, stale = account.stale, roomy = roomy)
            }
            if (full && !wide) {
                Row(GlanceModifier.fillMaxWidth().height(sized(if (extras.isNotEmpty()) 30 else 18)), verticalAlignment = Alignment.CenterVertically) {
                    val note = if (noData != null) {
                        ""
                    } else if (account.needsLogin) {
                        context.getString(R.string.aiq_login_again)
                    } else {
                        resetNote(context, account.main, frame.nowMs, frame.prefs.clock24)
                    }
                    Text(note, maxLines = 1, modifier = GlanceModifier.defaultWeight(), style = text(theme.muted, 9))
                    if (extras.isNotEmpty()) {
                        MoreChip(theme, column.provider, extras.size - extraRows, extraRows > 0, canExpand, open)
                    }
                }
            }
            if (extraRows > 0) {
                // One nested column: Glance containers hold at most ten children.
                Column(GlanceModifier.fillMaxWidth()) {
                    extras.take(extraRows).forEach { extra ->
                        val tap = extra.accountId?.let { id ->
                            actionRunCallback<SetPrimaryAction>(
                                actionParametersOf(ProviderKey to column.provider.id, AccountKey to id),
                            )
                        } ?: open
                        Column(GlanceModifier.fillMaxWidth().padding(top = 3.dp).clickable(tap)) {
                            Text(extra.label, maxLines = 1, style = text(theme.muted, 10, FontWeight.Bold))
                            val extraNoData = extra.account?.noData ?: NoData.MISSING.takeIf { extra.pool.hasNoFigure }
                            if (extraNoData != null) {
                                Text(noDataLabel(context, extraNoData), maxLines = 1, style = text(theme.muted, 10))
                                Bar(frame, extra.pool.short, wide, showReset, stale = true, empty = true)
                                Bar(frame, extra.pool.long, wide, showReset, stale = true, empty = true)
                            } else {
                                Bar(frame, extra.pool.short, wide, showReset, stale = account.stale)
                                Bar(frame, extra.pool.long, wide, showReset, stale = account.stale)
                            }
                        }
                    }
                }
            }
        }
    }
}

/** "+2" opens the other accounts when they fit; otherwise it opens the app. */
@Composable
private fun MoreChip(
    theme: WidgetTheme,
    provider: ProviderId,
    hidden: Int,
    expanded: Boolean,
    canExpand: Boolean,
    open: Action,
) {
    val context = LocalContext.current
    val action = if (canExpand || expanded) {
        actionRunCallback<ToggleAccountsAction>(actionParametersOf(ProviderKey to provider.id))
    } else {
        open
    }
    val label = if (expanded) context.getString(R.string.aiq_less) else context.getString(R.string.aiq_more, hidden)
    Box(
        GlanceModifier.background(ImageProvider(R.drawable.aiq_chip))
            .padding(horizontal = 14.dp, vertical = 6.dp)
            .clickable(action),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, maxLines = 1, style = text(theme.ink, 12, FontWeight.Bold))
    }
}

@Composable
internal fun Bar(
    frame: TQuotaFrame,
    cell: QuotaCell,
    wide: Boolean,
    showReset: Boolean,
    stale: Boolean,
    roomy: Boolean = false,
    /** Nothing to measure: the bar is drawn with only its faint track, and no figure or reset time. */
    empty: Boolean = false,
    /** A one-cell-high widget: a smaller label and row so two bars still fit. */
    compact: Boolean = false,
) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    Row(
        GlanceModifier.fillMaxWidth().height(sized(if (compact) 16 else (if (roomy) 19 else 15) + frame.prefs.labelRowExtra)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            kindText(context, cell.kind, frame.prefs), maxLines = 1,
            modifier = GlanceModifier.width(sized((if (compact) 20 else frame.prefs.labelWidthDp) + (if (englishLabels(frame.prefs)) 12 else 0))),
            style = text(if (empty) theme.muted else theme.ink, if (compact) 10 else frame.prefs.labelSp, FontWeight.Bold),
        )
        if (empty) {
            EmptyTrack(theme, GlanceModifier.defaultWeight().height(if (roomy) 8.dp else 6.dp))
            Spacer(GlanceModifier.width(sized(34)))
            if (wide && showReset) Spacer(GlanceModifier.width(sized(70)))
            return@Row
        }
        if (cell.state == CellState.MISSING) {
            Text(
                context.getString(R.string.aiq_missing), maxLines = 1,
                modifier = GlanceModifier.defaultWeight(), style = text(theme.muted, 9),
            )
        } else {
            val shown = shownPercent(cell, frame.mode)
            val barColor = ColorProvider(if (stale) theme.muted else usageColor(theme, cell.usedPercent ?: 0.0))
            if (theme.glass && !compact) {
                // Apple-style glass: a thick bar with the figure in a capsule in its middle.
                Box(GlanceModifier.defaultWeight().height(sized(if (roomy) 17 else 13)), contentAlignment = Alignment.Center) {
                    LinearProgressIndicator(
                        progress = if (shown == null) 0f else shown / 100f,
                        modifier = GlanceModifier.fillMaxSize(), color = barColor, backgroundColor = ColorProvider(theme.track),
                    )
                    Text(
                        if (shown == null) "–" else "$shown%", maxLines = 1,
                        modifier = GlanceModifier
                            .background(ColorProvider(if (theme.light) Color(0xDBFFFFFF) else Color(0xD10F172A)))
                            .cornerRadius(8.dp).padding(horizontal = 6.dp),
                        style = text(theme.ink, 9, FontWeight.Bold, TextAlign.Center),
                    )
                }
            } else {
                LinearProgressIndicator(
                    progress = if (shown == null) 0f else shown / 100f,
                    modifier = GlanceModifier.defaultWeight().height(if (roomy) 8.dp else 6.dp),
                    color = barColor,
                    backgroundColor = ColorProvider(theme.track),
                )
                Text(
                    if (shown == null) "–" else "$shown%", maxLines = 1,
                    modifier = GlanceModifier.width(sized(34)),
                    style = text(theme.ink, 10, FontWeight.Bold, TextAlign.End),
                )
            }
        }
        if (wide && showReset) {
            val reset = when {
                cell.state == CellState.DUE -> context.getString(R.string.aiq_due)
                cell.resetAt != null && cell.resetAt > frame.nowMs -> clockTime(cell.resetAt, frame.nowMs, frame.prefs.clock24)
                else -> ""
            }
            Text(
                reset, maxLines = 1, modifier = GlanceModifier.width(sized(70)),
                style = text(theme.muted, 9, FontWeight.Medium, TextAlign.End),
            )
        }
    }
}

/** The smallest size: one line per service. */
@Composable
private fun MiniRow(frame: TQuotaFrame, column: QuotaColumn, showRefresh: Boolean, modifier: GlanceModifier) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val account = column.primary
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Image(ImageProvider(icon(column.provider)), column.provider.displayName, modifier = GlanceModifier.size(18.dp))
        Spacer(GlanceModifier.width(6.dp))
        if (account == null) {
            Text(
                context.getString(R.string.aiq_sign_in), maxLines = 1,
                modifier = GlanceModifier.defaultWeight(), style = text(theme.muted, 11),
            )
        } else if (account.noData != null) {
            Text(noDataLabel(context, account.noData!!), maxLines = 1, style = text(theme.muted, 11, FontWeight.Bold))
            Spacer(GlanceModifier.width(6.dp))
            listOf(account.main.short, account.main.long).forEach { cell ->
                Row(GlanceModifier.defaultWeight(), verticalAlignment = Alignment.CenterVertically) {
                    Text(kindText(context, cell.kind, frame.prefs), maxLines = 1, style = text(theme.muted, 9, FontWeight.Bold))
                    Spacer(GlanceModifier.width(3.dp))
                    EmptyTrack(theme, GlanceModifier.defaultWeight().height(5.dp))
                    Spacer(GlanceModifier.width(4.dp))
                }
            }
        } else {
            listOf(account.main.short, account.main.long).forEach { cell ->
                val value = shownPercent(cell, frame.mode)?.let { "$it%" } ?: "–"
                val color = if (cell.state != CellState.OK || account.stale) theme.muted
                else usageColor(theme, cell.usedPercent ?: 0.0)
                Text(
                    kindText(context, cell.kind, frame.prefs) + " " + value, maxLines = 1,
                    modifier = GlanceModifier.defaultWeight(), style = text(color, 12, FontWeight.Bold),
                )
            }
        }
        if (showRefresh) RefreshButton(theme, 24.dp) else Spacer(GlanceModifier.width(24.dp))
    }
}

/** The figure a bar shows, following the app's "left / used" setting; null when there is none. */
internal fun shownPercent(cell: QuotaCell, mode: PercentDisplay): Int? {
    val used = cell.usedPercent.takeIf { cell.state == CellState.OK } ?: return null
    val value = if (mode == PercentDisplay.USED) used else 100.0 - used
    // Never round a not-quite-full or not-quite-empty limit onto the boundary.
    return when {
        value > 0.0 && value < 1.0 -> 1
        value > 99.0 && value < 100.0 -> 99
        else -> value.roundToInt()
    }
}

internal fun green(theme: WidgetTheme) = if (theme.light) Color(0xFF047857) else Color(0xFF34D399)

internal fun usageColor(theme: WidgetTheme, used: Double): Color = when {
    used >= 95 -> Color(0xFFEF4444)
    used >= 80 -> Color(0xFFF97316)
    used >= 60 -> if (theme.light) Color(0xFFB45309) else Color(0xFFEAB308)
    else -> green(theme)
}

/** "5H" / "week" in English for the glass looks (or when chosen), the app's own words otherwise. */
internal fun englishLabels(prefs: WidgetPrefs): Boolean =
    prefs.labelLang == LabelLang.EN || (prefs.labelLang == LabelLang.AUTO && prefs.theme.glass)

internal fun kindText(context: Context, kind: CellKind, prefs: WidgetPrefs): String =
    if (englishLabels(prefs)) {
        when (kind) {
            CellKind.FIVE_HOUR -> "5H"
            CellKind.WEEKLY -> "week"
            CellKind.MONTHLY -> "month"
        }
    } else {
        context.getString(kindLabel(kind))
    }

internal fun kindLabel(kind: CellKind): Int = when (kind) {
    CellKind.FIVE_HOUR -> R.string.aiq_five_hour
    CellKind.WEEKLY -> R.string.aiq_week
    CellKind.MONTHLY -> R.string.aiq_month
}

internal fun icon(provider: ProviderId): Int = when (provider) {
    ProviderId.CLAUDE -> R.drawable.aiq_ic_claude
    ProviderId.CODEX -> R.drawable.aiq_ic_codex
    else -> R.drawable.aiq_ic_antigravity
}

internal fun resetNote(context: Context, pool: QuotaPool, nowMs: Long, use24h: Boolean): String {
    if (pool.short.state == CellState.DUE || pool.long.state == CellState.DUE) {
        return context.getString(R.string.aiq_due)
    }
    val next = listOf(pool.short, pool.long).firstNotNullOfOrNull { cell -> cell.resetAt?.takeIf { it > nowMs } }
    return next?.let { context.getString(R.string.aiq_resets_at, clockTime(it, nowMs, use24h)) }.orEmpty()
}

/** "14:50" today, "11/29 20:00" otherwise; the 12-hour form is "2:50pm" and "11/29 8:00pm". */
internal fun clockTime(at: Long, nowMs: Long, use24h: Boolean = true): String {
    val then = Calendar.getInstance().apply { timeInMillis = at }
    val now = Calendar.getInstance().apply { timeInMillis = nowMs }
    val sameDay = then.get(Calendar.YEAR) == now.get(Calendar.YEAR) &&
        then.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR)
    // On a Chinese phone the 12-hour form reads like the app's own: 下午2:50, not 2:50pm.
    val chinese12 = !use24h && Locale.getDefault().language == "zh"
    val clock = when {
        use24h -> "HH:mm"
        chinese12 -> "ah:mm"
        else -> "h:mma"
    }
    val locale = if (chinese12) Locale.getDefault() else Locale.US
    val text = SimpleDateFormat(if (sameDay) clock else "M/d $clock", locale).format(Date(at))
    return if (use24h || chinese12) text else text.lowercase(Locale.US)
}

internal fun text(color: Color, size: Int, weight: FontWeight = FontWeight.Normal, align: TextAlign? = null) =
    TextStyle(color = ColorProvider(color), fontSize = size.sp, fontWeight = weight, textAlign = align)

internal fun openAccount(context: Context, accountId: String): Action = actionStartActivity(
    Intent(context, UsageLimitsActivity::class.java)
        .putExtra(ExternalRequest.EXTRA_ACCOUNT_ID, accountId),
)

internal val ProviderKey = ActionParameters.Key<String>("aiq.provider")
internal val AccountKey = ActionParameters.Key<String>("aiq.account")

class QuotaRefreshAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        AiQuotaPrefs(context).markRefreshRequested(System.currentTimeMillis())
        TQuotaWidget().updateAll(context)
        SyncWorker.syncNow(context)
    }
}

class CycleThemeAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val prefs = AiQuotaPrefs(context)
        val current = prefs.prefs.first().theme
        val all = WidgetTheme.entries
        prefs.setTheme(all[(all.indexOf(current) + 1) % all.size])
        TQuotaWidget().updateAll(context)
    }
}

class ToggleAccountsAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val provider = ProviderId.fromId(parameters[ProviderKey]) ?: return
        AiQuotaPrefs(context).toggleExpanded(provider)
        TQuotaWidget().updateAll(context)
    }
}

class SetPrimaryAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val provider = ProviderId.fromId(parameters[ProviderKey]) ?: return
        val account = parameters[AccountKey] ?: return
        AiQuotaPrefs(context).setPrimary(provider, account)
        TQuotaWidget().updateAll(context)
    }
}

class CyclePrimaryAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val provider = ProviderId.fromId(parameters[ProviderKey]) ?: return
        val container = (context.applicationContext as? UsageLimitsApp)?.container ?: return
        val ids = container.repository.observeAccountUsage().first()
            .filter { it.account.provider == provider }.map { it.account.localId }
        if (ids.size < 2) return
        val store = AiQuotaPrefs(context)
        val current = store.prefs.first().primaryByProvider[provider.id] ?: ids.first()
        val next = ids[(ids.indexOf(current).coerceAtLeast(0) + 1) % ids.size]
        store.setPrimary(provider, next)
        TQuotaWidget().updateAll(context)
    }
}
