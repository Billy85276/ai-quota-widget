package com.usagelimits.aiquota

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.flow.map
import com.usagelimits.BuildConfig
import com.usagelimits.R
import com.usagelimits.aiquota.update.UpdateController
import com.usagelimits.aiquota.update.UpdatePrefs
import com.usagelimits.aiquota.update.UpdateState
import com.usagelimits.aiquota.update.UpdateStatusText
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.ui.Alignment
import com.usagelimits.ui.components.OutlineButton
import com.usagelimits.ui.components.SectionHeader
import com.usagelimits.ui.components.TextAction
import com.usagelimits.ui.components.ToggleRow
import com.usagelimits.ui.components.UsageCard
import com.usagelimits.ui.theme.LocalPolish
import com.usagelimits.ui.theme.UsageColors
import com.usagelimits.ui.theme.entrance
import kotlinx.coroutines.launch

/**
 * Repaints the home-screen widgets from the saved choices. Only the local cache is read; nothing is
 * fetched. A second pass shortly after covers a launcher that kept the first picture.
 */
internal suspend fun repaintWidgets(app: android.content.Context) {
    TQuotaWidget().updateAll(app)
    kotlinx.coroutines.delay(700)
    TQuotaWidget().updateAll(app)
}

/** This fork's two settings: how the widget looks, and which version is installed. */
@Composable
fun AiQuotaSettings() {
    val polish = LocalPolish.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // With the richer finish each card sits under a heading, so the groups are easy to tell apart.
        if (polish) SectionHeader(stringResource(R.string.ui_section_widget))
        val context = LocalContext.current
        val store = remember { AiQuotaPrefs(context.applicationContext) }
        val miniOnTop by store.prefs.map { it.miniOnTop }.collectAsState(initial = true)
        // The one-row card can sit above the theme card, so a theme tap shows its result without scrolling.
        if (miniOnTop) LayoutCard(mini = true)
        ThemeCard()
        LayoutCard(mini = false)
        if (!miniOnTop) LayoutCard(mini = true)
        if (polish) SectionHeader(stringResource(R.string.aiq_update_channel))
        VersionCard()
    }
}

@Composable
private fun ThemeCard() {
    val context = LocalContext.current
    val store = remember { AiQuotaPrefs(context.applicationContext) }
    val prefs by store.prefs.collectAsState(initial = WidgetPrefs())
    val scope = rememberCoroutineScope()
    UsageCard(Modifier.entrance("settings:theme", 1)) {
        Text(
            stringResource(R.string.aiq_settings_widget_theme),
            style = MaterialTheme.typography.titleMedium,
            color = UsageColors.Ink,
        )
        // The Apple glass looks first and named, then the earlier colours.
        val (glassThemes, colourThemes) = WidgetTheme.entries.partition { it.glass }
        Spacer(Modifier.height(8.dp))
        Text(stringResource(R.string.aiq_theme_glass_group), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
        (listOf(glassThemes) + colourThemes.chunked(5)).forEachIndexed { rowIndex, themes ->
            if (rowIndex == 1) {
                Spacer(Modifier.height(14.dp))
                Text(stringResource(R.string.aiq_theme_colour_group), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
            }
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                themes.forEach { theme ->
                    val name = stringResource(theme.nameRes)
                    val selected = prefs.theme == theme
                    val shape = RoundedCornerShape(14.dp)
                    Box(
                        Modifier
                            .size(48.dp)
                            .clip(shape)
                            .background(Brush.linearGradient(theme.swatch))
                            .border(
                                if (selected) 3.dp else 1.dp,
                                if (selected) UsageColors.Ink else UsageColors.Rule,
                                shape,
                            )
                            .semantics { contentDescription = name }
                            .selectable(selected = selected, role = Role.RadioButton) {
                                scope.launch {
                                    store.setTheme(theme)
                                    repaintWidgets(context.applicationContext)
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        // The chosen colour carries a tick, so it does not rely on the border alone.
                        if (selected) {
                            Box(
                                Modifier.size(22.dp).clip(CircleShape).background(UsageColors.Ink),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Default.Check, contentDescription = null, tint = UsageColors.OnInk, modifier = Modifier.size(14.dp))
                            }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(stringResource(R.string.aiq_label_lang), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
        Spacer(Modifier.height(6.dp))
        Choices(
            listOf(
                LabelLang.AUTO to stringResource(R.string.aiq_lang_auto),
                LabelLang.EN to stringResource(R.string.aiq_lang_en),
                LabelLang.ZH to stringResource(R.string.aiq_lang_zh),
            ),
            prefs.labelLang, perRow = 3,
        ) { picked ->
            scope.launch {
                store.setLabelLang(picked)
                repaintWidgets(context.applicationContext)
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(stringResource(R.string.aiq_label_size), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
        Spacer(Modifier.height(6.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(R.string.aiq_label_small, R.string.aiq_label_medium, R.string.aiq_label_large).forEachIndexed { index, res ->
                val selected = prefs.labelSize == index
                val shape = RoundedCornerShape(12.dp)
                Box(
                    Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(shape)
                        .border(if (selected) 3.dp else 1.dp, if (selected) UsageColors.Ink else UsageColors.Rule, shape)
                        .selectable(selected = selected, role = Role.RadioButton) {
                            scope.launch {
                                store.setLabelSize(index)
                                repaintWidgets(context.applicationContext)
                            }
                        },
                    contentAlignment = androidx.compose.ui.Alignment.Center,
                ) {
                    Text(stringResource(res), style = MaterialTheme.typography.bodyMedium, color = UsageColors.Ink)
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(stringResource(R.string.aiq_clock_format), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
        Spacer(Modifier.height(6.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(true to R.string.aiq_clock_24, false to R.string.aiq_clock_12).forEach { (is24, res) ->
                val selected = prefs.clock24 == is24
                val shape = RoundedCornerShape(12.dp)
                Box(
                    Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(shape)
                        .border(if (selected) 3.dp else 1.dp, if (selected) UsageColors.Ink else UsageColors.Rule, shape)
                        .selectable(selected = selected, role = Role.RadioButton) {
                            scope.launch {
                                store.setClock24(is24)
                                repaintWidgets(context.applicationContext)
                            }
                        },
                    contentAlignment = androidx.compose.ui.Alignment.Center,
                ) {
                    Text(stringResource(res), style = MaterialTheme.typography.bodyMedium, color = UsageColors.Ink)
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Text(stringResource(prefs.theme.nameRes), style = MaterialTheme.typography.bodyMedium, color = UsageColors.Ink)
        Spacer(Modifier.height(4.dp))
        Text(
            stringResource(R.string.aiq_settings_widget_hint),
            style = MaterialTheme.typography.bodySmall,
            color = UsageColors.Muted,
        )
    }
}

/**
 * Two cards, one per kind of widget: the standard one (4x2 and 4x3) and the one-row one (4x1).
 * Each has its own preview and its own choices. The preview is the real widget, redrawn the
 * moment a choice is tapped, so nobody has to save and go look at the home screen.
 */
@Composable
private fun LayoutCard(mini: Boolean) {
    val context = LocalContext.current
    val store = remember { AiQuotaPrefs(context.applicationContext) }
    val prefs by store.prefs.collectAsState(initial = WidgetPrefs())
    val scope = rememberCoroutineScope()
    val container = (context.applicationContext as? com.usagelimits.UsageLimitsApp)?.container
    val usage by (container?.repository?.observeAccountUsage() ?: kotlinx.coroutines.flow.flowOf(emptyList<com.usagelimits.core.database.AccountUsage>()))
        .collectAsState(initial = emptyList())
    val now = remember { System.currentTimeMillis() }
    val frame = remember(usage, prefs) { previewFrame(usage, prefs, now) }
    // Every choice is saved on the tap and the home-screen widget repaints.
    fun commit(change: suspend () -> Unit) {
        scope.launch {
            change()
            repaintWidgets(context.applicationContext)
        }
    }
    if (!mini) UsageCard(Modifier.entrance("settings:layout", 2)) {
        Text(stringResource(R.string.aiq_standard_group), style = MaterialTheme.typography.titleMedium, color = UsageColors.Ink)
        Spacer(Modifier.height(4.dp))
        Text(stringResource(R.string.aiq_preview), style = MaterialTheme.typography.bodySmall, color = UsageColors.Muted)
        Spacer(Modifier.height(8.dp))
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val width = if (maxWidth > 420.dp) 420.dp else maxWidth
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                LiveWidgetPreview(frame, DpSize(width, 190.dp), "4×2")
                LiveWidgetPreview(frame, DpSize(width, 300.dp), "4×3")
            }
        }
        Spacer(Modifier.height(12.dp))
        Choices(
            listOf(LayoutMode.TILES to stringResource(R.string.aiq_layout_tiles), LayoutMode.CLASSIC to stringResource(R.string.aiq_layout_classic)),
            prefs.layout, perRow = 2,
        ) { picked -> commit { store.setLayout(picked) } }
    }
    if (mini) UsageCard(Modifier.entrance("settings:mini", 2)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                stringResource(R.string.aiq_mini_group),
                style = MaterialTheme.typography.titleMedium, color = UsageColors.Ink,
                modifier = Modifier.weight(1f),
            )
            // Where this card sits on the page: above the theme card, or back below the other card.
            androidx.compose.material3.TextButton(onClick = { scope.launch { store.setMiniOnTop(!prefs.miniOnTop) } }) {
                Text(stringResource(if (prefs.miniOnTop) R.string.aiq_move_down else R.string.aiq_move_up))
            }
        }
        Spacer(Modifier.height(4.dp))
        Text(stringResource(R.string.aiq_preview), style = MaterialTheme.typography.bodySmall, color = UsageColors.Muted)
        Spacer(Modifier.height(8.dp))
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val width = if (maxWidth > 420.dp) 420.dp else maxWidth
            LiveWidgetPreview(frame, DpSize(width, 84.dp), "4×1")
        }
        Spacer(Modifier.height(12.dp))
        Text(stringResource(R.string.aiq_mini_scope), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
        Spacer(Modifier.height(6.dp))
        Choices(
            listOf(
                MiniScope.ALL to stringResource(R.string.aiq_mini_all),
                MiniScope.LINES to stringResource(R.string.aiq_mini_lines),
                MiniScope.ROTATE to stringResource(R.string.aiq_mini_rotate),
                MiniScope.CLAUDE to "Claude",
                MiniScope.CODEX to "Codex",
                MiniScope.ANTIGRAVITY to "Antigravity",
            ),
            prefs.miniScope, perRow = 3,
        ) { picked -> commit { store.setMiniScope(picked) } }
        if (prefs.miniScope != MiniScope.LINES) {
            Spacer(Modifier.height(14.dp))
            Text(stringResource(R.string.aiq_mini_bars), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
            Spacer(Modifier.height(6.dp))
            Choices(
                listOf(
                    MiniBars.BOTH to stringResource(R.string.aiq_mini_both),
                    MiniBars.FIVE to stringResource(R.string.aiq_mini_five),
                    MiniBars.WEEK to stringResource(R.string.aiq_mini_week),
                ),
                prefs.miniBars, perRow = 3,
            ) { picked -> commit { store.setMiniBars(picked) } }
        }
        if (prefs.miniScope == MiniScope.ROTATE) {
            Spacer(Modifier.height(14.dp))
            Text(stringResource(R.string.aiq_rotate_every), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
            Spacer(Modifier.height(6.dp))
            Choices(
                ROTATE_CHOICES_MS.map { it to stringResource(rotateLabel(it)) },
                prefs.rotateMs, perRow = 4,
            ) { picked -> commit { store.setRotateMs(picked) } }
            Spacer(Modifier.height(6.dp))
            Text(stringResource(R.string.aiq_rotate_hint2), style = MaterialTheme.typography.bodySmall, color = UsageColors.Muted)
        }
    }
}

private fun rotateLabel(ms: Long): Int = when (ms) {
    3_000L -> R.string.aiq_sec_3
    5_000L -> R.string.aiq_sec_5
    10_000L -> R.string.aiq_sec_10
    else -> R.string.aiq_sec_2_5
}

/** A grid of choices, [perRow] to a line; the chosen one has a heavy border and a long label may take two lines. */
@Composable
private fun <T> Choices(items: List<Pair<T, String>>, selected: T, perRow: Int = 3, onPick: (T) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items.chunked(perRow).forEach { line ->
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                line.forEach { (value, label) ->
                    val chosen = value == selected
                    val shape = RoundedCornerShape(12.dp)
                    Box(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .heightIn(min = 44.dp)
                            .clip(shape)
                            .border(if (chosen) 3.dp else 1.dp, if (chosen) UsageColors.Ink else UsageColors.Rule, shape)
                            .selectable(selected = chosen, role = Role.RadioButton) { onPick(value) }
                            .padding(horizontal = 6.dp, vertical = 6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            label, style = MaterialTheme.typography.bodyMedium, color = UsageColors.Ink,
                            maxLines = 2, textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        )
                    }
                }
                repeat(perRow - line.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun VersionCard() {
    val context = LocalContext.current
    val state by UpdateController.state.collectAsState()
    UsageCard(Modifier.entrance("settings:version", 3)) {
        Text(
            stringResource(R.string.aiq_version, BuildConfig.VERSION_NAME),
            style = MaterialTheme.typography.titleMedium,
            color = UsageColors.Ink,
        )
        Spacer(Modifier.height(4.dp))
        UpdateStatusText(state)
        Spacer(Modifier.height(8.dp))
        val info = when (val s = state) {
            is UpdateState.Available -> s.info
            is UpdateState.NeedsPermission -> s.info
            is UpdateState.DownloadFailed -> s.info
            else -> null
        }
        if (info != null) {
            OutlineButton(
                stringResource(R.string.aiq_update_now),
                { UpdateController.update(context, info) },
            )
        } else {
            OutlineButton(stringResource(R.string.aiq_check_update), { UpdateController.check(manual = true) })
        }
        Spacer(Modifier.height(8.dp))
        var auto by remember { androidx.compose.runtime.mutableStateOf(UpdatePrefs.autoInstall(context)) }
        ToggleRow(
            title = stringResource(R.string.aiq_update_auto),
            subtitle = stringResource(R.string.aiq_update_auto_hint),
            checked = auto,
            onChange = { auto = it; UpdatePrefs.setAutoInstall(context, it) },
        )
        // The way out that does not depend on the in-app updater working.
        TextAction(
            stringResource(R.string.aiq_open_download),
            { UpdateController.openDownloadPage(context) },
            color = UsageColors.Muted,
        )
    }
}
