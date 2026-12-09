package com.usagelimits.aiquota

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.usagelimits.R
import com.usagelimits.core.model.ProviderId

/** What a preview tile shows: one service's plan and its two used-percent figures (null = none). */
internal data class PreviewTile(val provider: ProviderId, val plan: String, val five: Double?, val week: Double?)

/** Figures to show when nothing is signed in yet, so the preview is never empty. */
internal fun samplePreview(): List<PreviewTile> = listOf(
    PreviewTile(ProviderId.CLAUDE, "Max", 7.0, 52.0),
    PreviewTile(ProviderId.CODEX, "Plus", 37.0, 76.0),
    PreviewTile(ProviderId.ANTIGRAVITY, "Pro", null, 23.0),
)

/** Real figures where the account has them, sample figures for the rest. */
internal fun previewTiles(board: QuotaBoard): List<PreviewTile> {
    val sample = samplePreview().associateBy { it.provider }
    return AiQuotaFeatures.providers.map { provider ->
        val account = board.column(provider).primary
        if (account == null || account.noData != null) {
            sample.getValue(provider)
        } else {
            PreviewTile(
                provider, account.planLabel(),
                account.main.short.usedPercent.takeIf { account.main.short.state == CellState.OK },
                account.main.long.usedPercent.takeIf { account.main.long.state == CellState.OK },
            )
        }
    }
}

private val PreviewTile.tight: Double? get() = listOfNotNull(five, week).maxOrNull()

private fun iconRes(provider: ProviderId): Int = icon(provider)

/** The widget as the settings screen's preview: redrawn the moment a choice changes. */
@Composable
internal fun WidgetPreview(prefs: WidgetPrefs, tiles: List<PreviewTile>) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        PreviewFrame(prefs.theme, "4×2") {
            if (prefs.layout == LayoutMode.TILES) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    tiles.forEach { TilePreview(prefs.theme, it, Modifier.weight(1f)) }
                }
            } else {
                ClassicPreview(prefs.theme, tiles)
            }
        }
        PreviewFrame(prefs.theme, "4×1") {
            if (prefs.layout == LayoutMode.CLASSIC) {
                ClassicMiniPreview(prefs.theme, tiles)
            } else if (prefs.miniScope == MiniScope.ALL) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    tiles.forEach { MiniTilePreview(prefs.theme, it, prefs.miniBars, Modifier.weight(1f)) }
                }
            } else {
                val tile = tiles.firstOrNull { it.provider == prefs.miniScope.provider } ?: tiles.first()
                WidePreview(prefs.theme, tile, prefs.miniBars, rotating = prefs.miniScope == MiniScope.ROTATE, dots = tiles.size)
            }
        }
    }
}

@Composable
private fun PreviewFrame(theme: WidgetTheme, caption: String, content: @Composable () -> Unit) {
    Column {
        Text(caption, fontSize = 10.sp, color = androidx.compose.ui.graphics.Color.Gray)
        Spacer(Modifier.height(3.dp))
        Box(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
                .background(Brush.linearGradient(theme.swatch)).padding(10.dp),
        ) { content() }
    }
}

@Composable
private fun cardModifier(theme: WidgetTheme, modifier: Modifier): Modifier =
    modifier.clip(RoundedCornerShape(14.dp)).background(theme.ink.copy(alpha = 0.08f)).padding(horizontal = 8.dp, vertical = 6.dp)

@Composable
private fun PlanPill(theme: WidgetTheme, plan: String) {
    if (plan.isEmpty()) return
    Text(
        plan, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = theme.ink, maxLines = 1,
        modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(theme.ink.copy(alpha = 0.12f))
            .padding(horizontal = 6.dp, vertical = 1.dp),
    )
}

@Composable
private fun MiniBar(theme: WidgetTheme, label: String, used: Double?) {
    Row(Modifier.fillMaxWidth().height(14.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, fontSize = 9.sp, fontWeight = FontWeight.Bold, color = theme.ink, modifier = Modifier.width(22.dp), maxLines = 1)
        Box(Modifier.weight(1f).height(5.dp).clip(RoundedCornerShape(3.dp)).background(theme.track)) {
            if (used != null) {
                Box(
                    Modifier.fillMaxHeight().fillMaxWidth((used / 100.0).toFloat().coerceIn(0f, 1f))
                        .clip(RoundedCornerShape(3.dp)).background(usageColor(theme, used)),
                )
            }
        }
        Text(
            used?.let { "${it.toInt()}%" } ?: "–", fontSize = 9.sp, fontWeight = FontWeight.Bold,
            color = theme.ink, modifier = Modifier.width(30.dp), maxLines = 1,
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
    }
}

@Composable
private fun TilePreview(theme: WidgetTheme, tile: PreviewTile, modifier: Modifier) {
    Column(cardModifier(theme, modifier)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Image(painterResource(iconRes(tile.provider)), null, Modifier.size(20.dp))
            Spacer(Modifier.width(5.dp))
            PlanPill(theme, tile.plan)
        }
        Text(
            tile.tight?.let { "${it.toInt()}%" } ?: "–", fontSize = 26.sp, fontWeight = FontWeight.Bold,
            color = tile.tight?.let { usageColor(theme, it) } ?: theme.muted, maxLines = 1,
        )
        MiniBar(theme, "5h", tile.five)
        MiniBar(theme, "Wk", tile.week)
    }
}

@Composable
private fun MiniTilePreview(theme: WidgetTheme, tile: PreviewTile, bars: MiniBars, modifier: Modifier) {
    Row(cardModifier(theme, modifier), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(iconRes(tile.provider)), null, Modifier.size(18.dp))
        Spacer(Modifier.width(5.dp))
        when (bars) {
            MiniBars.BOTH -> Column {
                listOf("5h" to tile.five, "Wk" to tile.week).forEach { (label, used) ->
                    Text(
                        "$label " + (used?.let { "${it.toInt()}%" } ?: "–"), fontSize = 10.sp, fontWeight = FontWeight.Bold,
                        color = used?.let { usageColor(theme, it) } ?: theme.muted, maxLines = 1,
                    )
                }
            }
            else -> {
                val used = if (bars == MiniBars.FIVE) tile.five else tile.week
                Column {
                    Text(
                        used?.let { "${it.toInt()}%" } ?: "–", fontSize = 20.sp, fontWeight = FontWeight.Bold,
                        color = used?.let { usageColor(theme, it) } ?: theme.muted, maxLines = 1,
                    )
                    Text(if (bars == MiniBars.FIVE) "5h" else "Wk", fontSize = 9.sp, color = theme.muted)
                }
            }
        }
    }
}

@Composable
private fun WidePreview(theme: WidgetTheme, tile: PreviewTile, bars: MiniBars, rotating: Boolean, dots: Int) {
    Row(cardModifier(theme, Modifier.fillMaxWidth()), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(iconRes(tile.provider)), null, Modifier.size(24.dp))
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                PlanPill(theme, tile.plan)
                Spacer(Modifier.weight(1f))
                if (rotating) {
                    Text((0 until dots).joinToString(" ") { if (it == 0) "●" else "○" } + "  ❚❚", fontSize = 9.sp, color = theme.muted)
                }
            }
            if (bars != MiniBars.WEEK) MiniBar(theme, "5h", tile.five)
            if (bars != MiniBars.FIVE) MiniBar(theme, "Wk", tile.week)
        }
    }
}

@Composable
private fun ClassicPreview(theme: WidgetTheme, tiles: List<PreviewTile>) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        WidePreview(theme, tiles.first(), MiniBars.BOTH, rotating = false, dots = 0)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            tiles.drop(1).forEach { tile ->
                Column(cardModifier(theme, Modifier.weight(1f))) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Image(painterResource(iconRes(tile.provider)), null, Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        PlanPill(theme, tile.plan)
                    }
                    MiniBar(theme, "5h", tile.five)
                    MiniBar(theme, "Wk", tile.week)
                }
            }
        }
    }
}

@Composable
private fun ClassicMiniPreview(theme: WidgetTheme, tiles: List<PreviewTile>) {
    Column(Modifier.fillMaxWidth()) {
        tiles.forEach { tile ->
            Row(Modifier.fillMaxWidth().height(20.dp), verticalAlignment = Alignment.CenterVertically) {
                Image(painterResource(iconRes(tile.provider)), null, Modifier.size(14.dp))
                Spacer(Modifier.width(6.dp))
                listOf("5h" to tile.five, "Wk" to tile.week).forEach { (label, used) ->
                    Text(
                        "$label " + (used?.let { "${it.toInt()}%" } ?: "–"), fontSize = 10.sp, fontWeight = FontWeight.Bold,
                        color = used?.let { usageColor(theme, it) } ?: theme.muted, modifier = Modifier.weight(1f), maxLines = 1,
                    )
                }
            }
        }
    }
}
