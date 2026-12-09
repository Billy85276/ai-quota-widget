package com.usagelimits.aiquota

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import com.usagelimits.R
import com.usagelimits.core.model.ProviderId
import com.usagelimits.navigation.ExternalRequest
import kotlin.math.floor

/**
 * The default look of the widget: three equal tiles, one per service.
 * Each tile leads with one big figure, the window closest to running out, so "who is about to run dry"
 * reads at a glance. The earlier one-over-two shape is still available as the "classic" layout.
 */
internal enum class TileLevel { MINI, COMPACT, FULL }

/** Heights in dp at the default font size. */
internal object TilesMetrics {
    /** From here the tiles also show the reset time. */
    const val COMPACT_MIN = 136f
    /** From here the tiles also draw both bars. */
    const val FULL_MIN = 170f
    /** The "other accounts" block: its heading, padding and gap. */
    const val EXTRA_HEAD = 30f
    const val EXTRA_ROW = 24f

    fun level(heightDp: Float, fontScale: Float): TileLevel {
        val scale = fontScale.coerceAtLeast(1f)
        return when {
            heightDp >= FULL_MIN * scale -> TileLevel.FULL
            heightDp >= COMPACT_MIN * scale -> TileLevel.COMPACT
            else -> TileLevel.MINI
        }
    }

    /** How many other-account rows fit under the tiles. */
    fun extraRows(heightDp: Float, fontScale: Float): Int {
        val scale = fontScale.coerceAtLeast(1f)
        return floor((heightDp - (FULL_MIN + EXTRA_HEAD) * scale) / (EXTRA_ROW * scale)).toInt().coerceIn(0, 4)
    }
}

@Composable
internal fun TilesContent(frame: TQuotaFrame, root: GlanceModifier, width: Float, usableHeight: Float, fontScale: Float) {
    val level = TilesMetrics.level(usableHeight, fontScale)
    if (level == TileLevel.MINI) {
        MiniStrip(frame, root, width, fontScale)
        return
    }
    val full = level == TileLevel.FULL
    val rows = if (full) TilesMetrics.extraRows(usableHeight, fontScale) else 0
    val others = frame.board.columns.flatMap { column -> column.extras.map { column to it } }.take(rows)
    // The kind word ("5h" / "Wk") beside the big figure only when the tile is wide enough for it.
    val showKind = (width - 28f) / 3f >= 104f * fontScale.coerceAtLeast(1f)
    Column(root.padding(8.dp)) {
        Header(frame)
        Spacer(GlanceModifier.height(if (full) 6.dp else 4.dp))
        Row(
            if (others.isEmpty()) GlanceModifier.fillMaxWidth().defaultWeight() else GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.Top,
        ) {
            val tile = if (others.isEmpty()) GlanceModifier.fillMaxHeight() else GlanceModifier
            AiQuotaFeatures.providers.forEachIndexed { index, provider ->
                if (index > 0) Spacer(GlanceModifier.width(6.dp))
                QuotaTile(frame, frame.board.column(provider), tile.defaultWeight(), full, showKind)
            }
        }
        if (others.isNotEmpty()) OtherAccounts(frame, others)
    }
}

@Composable
private fun QuotaTile(frame: TQuotaFrame, column: QuotaColumn, modifier: GlanceModifier, full: Boolean, showKind: Boolean) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val account = column.primary
    val noData = account?.noData
    val open = if (account == null) {
        actionStartActivity(ExternalRequest.openOverview(context))
    } else {
        openAccount(context, account.id)
    }
    Column(
        modifier.background(ImageProvider(theme.card))
            .padding(horizontal = 8.dp, vertical = 6.dp)
            .clickable(open),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // The icon, then the plan. The service name is not repeated: the icon already says it.
        Row(GlanceModifier.fillMaxWidth().height(sized(24)), verticalAlignment = Alignment.CenterVertically) {
            Image(ImageProvider(icon(column.provider)), column.provider.displayName, modifier = GlanceModifier.size(if (full) 22.dp else 20.dp))
            Spacer(GlanceModifier.width(5.dp))
            Box(GlanceModifier.defaultWeight()) {
                val plan = account?.planLabel().orEmpty()
                if (plan.isNotEmpty()) {
                    Text(
                        plan, maxLines = 1,
                        modifier = GlanceModifier.background(ImageProvider(R.drawable.aiq_chip)).padding(horizontal = 6.dp, vertical = 1.dp),
                        style = text(theme.ink, 10, FontWeight.Bold),
                    )
                }
            }
        }
        // The big figure: the tighter of the two windows.
        Row(GlanceModifier.fillMaxWidth().height(sized(36)), verticalAlignment = Alignment.CenterVertically) {
            when {
                account == null ->
                    Text(context.getString(R.string.aiq_sign_in), maxLines = 1, style = text(theme.muted, 11))
                noData != null ->
                    Text(noDataLabel(context, noData), maxLines = 1, style = text(warnColor(theme), 13, FontWeight.Bold))
                else -> {
                    val cell = account.main.tightest()
                    val shown = cell?.let { shownPercent(it, frame.mode) }
                    val color = if (cell == null || account.stale) theme.muted else usageColor(theme, cell.usedPercent ?: 0.0)
                    Text(shown?.let { "$it%" } ?: "–", maxLines = 1, style = text(color, 28, FontWeight.Bold))
                    if (showKind && cell != null) {
                        Spacer(GlanceModifier.width(3.dp))
                        Text(context.getString(kindLabel(cell.kind)), maxLines = 1, style = text(theme.muted, 11, FontWeight.Bold))
                    }
                }
            }
        }
        if (full) {
            when {
                account == null -> Spacer(GlanceModifier.height(sized(30 + 2 * frame.prefs.labelRowExtra)))
                noData != null -> {
                    Bar(frame, account.main.short, wide = false, showReset = false, stale = true, empty = true)
                    Bar(frame, account.main.long, wide = false, showReset = false, stale = true, empty = true)
                }
                else -> {
                    Bar(frame, account.main.short, wide = false, showReset = false, stale = account.stale)
                    Bar(frame, account.main.long, wide = false, showReset = false, stale = account.stale)
                }
            }
        }
        Row(GlanceModifier.fillMaxWidth().height(sized(18)), verticalAlignment = Alignment.CenterVertically) {
            val note = when {
                account == null || noData != null -> ""
                account.needsLogin -> context.getString(R.string.aiq_login_again)
                else -> resetNote(context, account.main, frame.nowMs, frame.prefs.clock24)
            }
            Text(note, maxLines = 1, modifier = GlanceModifier.defaultWeight(), style = text(theme.muted, 9))
            if (column.extras.isNotEmpty()) {
                Box(
                    GlanceModifier.background(ImageProvider(R.drawable.aiq_chip))
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                        .clickable(actionRunCallback<CyclePrimaryAction>(actionParametersOf(ProviderKey to column.provider.id))),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(context.getString(R.string.aiq_more, column.extras.size), maxLines = 1, style = text(theme.ink, 10, FontWeight.Bold))
                }
            }
        }
    }
}

/** Other accounts of every service, one line each; tapping a line makes it that service's main account. */
@Composable
private fun OtherAccounts(frame: TQuotaFrame, others: List<Pair<QuotaColumn, QuotaAccount>>) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    Spacer(GlanceModifier.height(6.dp))
    Column(GlanceModifier.fillMaxWidth().background(ImageProvider(theme.card)).padding(horizontal = 8.dp, vertical = 4.dp)) {
        Text(
            context.getString(R.string.aiq_other_accounts), maxLines = 1,
            modifier = GlanceModifier.height(sized(14)), style = text(theme.muted, 9, FontWeight.Bold),
        )
        others.forEach { (column, account) -> OtherRow(frame, column.provider, account) }
    }
}

@Composable
private fun OtherRow(frame: TQuotaFrame, provider: ProviderId, account: QuotaAccount) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    Row(
        GlanceModifier.fillMaxWidth().height(sized(24)).clickable(
            actionRunCallback<SetPrimaryAction>(actionParametersOf(ProviderKey to provider.id, AccountKey to account.id)),
        ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(ImageProvider(icon(provider)), provider.displayName, modifier = GlanceModifier.size(16.dp))
        Spacer(GlanceModifier.width(6.dp))
        val label = maskLabel(account.label.ifBlank { account.planLabel() })
        Text(label, maxLines = 1, modifier = GlanceModifier.defaultWeight(), style = text(theme.ink, 10, FontWeight.Bold))
        val noData = account.noData
        if (noData != null) {
            Text(noDataLabel(context, noData), maxLines = 1, style = text(theme.muted, 10))
        } else {
            listOf(account.main.short, account.main.long).forEach { cell ->
                val value = shownPercent(cell, frame.mode)?.let { "$it%" } ?: "–"
                val color = if (cell.state != CellState.OK || account.stale) theme.muted else usageColor(theme, cell.usedPercent ?: 0.0)
                Text(
                    context.getString(kindLabel(cell.kind)) + " " + value, maxLines = 1,
                    modifier = GlanceModifier.width(sized(56)), style = text(color, 10, FontWeight.Bold),
                )
            }
        }
    }
}

/** The one-row widget (4x1): three small tiles, one service, or a rotation through the three. */
@Composable
private fun MiniStrip(frame: TQuotaFrame, root: GlanceModifier, width: Float, fontScale: Float) {
    val prefs = frame.prefs
    val theme = prefs.theme
    val providers = AiQuotaFeatures.providers
    if (prefs.miniScope == MiniScope.ALL) {
        Row(root.padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            providers.forEach { provider ->
                MiniTile(frame, frame.board.column(provider), GlanceModifier.defaultWeight().fillMaxHeight())
                Spacer(GlanceModifier.width(4.dp))
            }
            RefreshButton(theme, 24.dp)
        }
        return
    }
    val rotating = prefs.miniScope == MiniScope.ROTATE
    val index = MiniRotation.index(
        providers.size, prefs.miniIndex, prefs.miniPaused, prefs.miniAnchorAt, prefs.rotateMs, frame.nowMs,
    ).coerceIn(0, providers.lastIndex)
    val provider = prefs.miniScope.provider ?: providers[index]
    val column = frame.board.column(provider)
    val account = column.primary
    val context = LocalContext.current
    val open = if (account == null) {
        actionStartActivity(ExternalRequest.openOverview(context))
    } else {
        openAccount(context, account.id)
    }
    val wideReset = width >= 290f * fontScale.coerceAtLeast(1f)
    Row(root.padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(
            GlanceModifier.defaultWeight().fillMaxHeight().background(ImageProvider(theme.card))
                .padding(horizontal = 8.dp, vertical = 4.dp)
                .clickable(if (rotating) actionRunCallback<MiniNextAction>() else open),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Image(ImageProvider(icon(provider)), provider.displayName, modifier = GlanceModifier.size(26.dp))
            Spacer(GlanceModifier.width(8.dp))
            Column(GlanceModifier.defaultWeight(), verticalAlignment = Alignment.CenterVertically) {
                Row(GlanceModifier.fillMaxWidth().height(sized(16)), verticalAlignment = Alignment.CenterVertically) {
                    val name = account?.title ?: provider.displayName
                    Text(name, maxLines = 1, modifier = GlanceModifier.defaultWeight(), style = text(theme.ink, 12, FontWeight.Bold))
                    if (rotating) {
                        val dots = providers.indices.joinToString(" ") { if (it == index) "●" else "○" }
                        Text(dots, maxLines = 1, style = text(theme.muted, 9))
                    }
                }
                val noData = account?.noData
                when {
                    account == null ->
                        Text(context.getString(R.string.aiq_sign_in), maxLines = 1, style = text(theme.muted, 11))
                    noData != null -> {
                        miniCells(account, prefs.miniBars).forEach {
                            Bar(frame, it, wide = false, showReset = false, stale = true, empty = true)
                        }
                    }
                    else -> miniCells(account, prefs.miniBars).forEach {
                        Bar(frame, it, wide = true, showReset = wideReset, stale = account.stale)
                    }
                }
            }
        }
        Spacer(GlanceModifier.width(6.dp))
        Column(verticalAlignment = Alignment.CenterVertically) {
            RefreshButton(theme, 24.dp)
            if (rotating) {
                Spacer(GlanceModifier.height(4.dp))
                Box(
                    GlanceModifier.size(24.dp).background(ImageProvider(R.drawable.aiq_chip))
                        .clickable(actionRunCallback<MiniPauseAction>()),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(if (prefs.miniPaused) "▶" else "❚❚", maxLines = 1, style = text(theme.ink, 10, FontWeight.Bold))
                }
            }
        }
    }
}

/** The bars the one-row widget draws, as the chosen setting asks. */
private fun miniCells(account: QuotaAccount, bars: MiniBars): List<QuotaCell> = when (bars) {
    MiniBars.BOTH -> listOf(account.main.short, account.main.long)
    MiniBars.FIVE -> listOf(account.main.short)
    MiniBars.WEEK -> listOf(account.main.long)
}

/** One small tile of the three-across row: the icon and either two small figures or one bigger one. */
@Composable
private fun MiniTile(frame: TQuotaFrame, column: QuotaColumn, modifier: GlanceModifier) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val account = column.primary
    val open = if (account == null) {
        actionStartActivity(ExternalRequest.openOverview(context))
    } else {
        openAccount(context, account.id)
    }
    Row(
        modifier.background(ImageProvider(theme.card)).padding(horizontal = 6.dp, vertical = 4.dp).clickable(open),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(ImageProvider(icon(column.provider)), column.provider.displayName, modifier = GlanceModifier.size(20.dp))
        Spacer(GlanceModifier.width(5.dp))
        val noData = account?.noData
        when {
            account == null -> Text("–", maxLines = 1, style = text(theme.muted, 20, FontWeight.Bold))
            noData != null -> Text(noDataLabel(context, noData), maxLines = 1, style = text(warnColor(theme), 10, FontWeight.Bold))
            frame.prefs.miniBars == MiniBars.BOTH -> Column(verticalAlignment = Alignment.CenterVertically) {
                listOf(account.main.short, account.main.long).forEach { cell ->
                    MiniLine(frame, cell, account.stale)
                }
            }
            else -> {
                val cell = if (frame.prefs.miniBars == MiniBars.FIVE) account.main.short else account.main.long
                val shown = shownPercent(cell, frame.mode)
                val color = if (cell.state != CellState.OK || account.stale) theme.muted else usageColor(theme, cell.usedPercent ?: 0.0)
                Column(verticalAlignment = Alignment.CenterVertically) {
                    Text(shown?.let { "$it%" } ?: "–", maxLines = 1, style = text(color, 22, FontWeight.Bold))
                    Text(context.getString(kindLabel(cell.kind)), maxLines = 1, style = text(theme.muted, 9, FontWeight.Bold))
                }
            }
        }
    }
}

@Composable
private fun MiniLine(frame: TQuotaFrame, cell: QuotaCell, stale: Boolean) {
    val context = LocalContext.current
    val theme = frame.prefs.theme
    val value = shownPercent(cell, frame.mode)?.let { "$it%" } ?: "–"
    val color = if (cell.state != CellState.OK || stale) theme.muted else usageColor(theme, cell.usedPercent ?: 0.0)
    Text(context.getString(kindLabel(cell.kind)) + " " + value, maxLines = 1, style = text(color, 11, FontWeight.Bold))
}

private fun warnColor(theme: WidgetTheme): Color = if (theme.light) Color(0xFFB45309) else Color(0xFFEAB308)
