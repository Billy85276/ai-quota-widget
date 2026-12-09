package com.usagelimits.aiquota

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.updateAll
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

/** This fork's two settings: how the widget looks, and which version is installed. */
@Composable
fun AiQuotaSettings() {
    val polish = LocalPolish.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // With the richer finish each card sits under a heading, so the groups are easy to tell apart.
        if (polish) SectionHeader(stringResource(R.string.ui_section_widget))
        ThemeCard()
        LayoutCard()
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
        // Light looks on the first row, dark ones on the second.
        WidgetTheme.entries.chunked(5).forEach { themes ->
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
                                    TQuotaWidget().updateAll(context.applicationContext)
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
                                TQuotaWidget().updateAll(context.applicationContext)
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
                                TQuotaWidget().updateAll(context.applicationContext)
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

/** Picks the widget's layout; the preview above the choices redraws the moment one is tapped. */
@Composable
private fun LayoutCard() {
    val context = LocalContext.current
    val store = remember { AiQuotaPrefs(context.applicationContext) }
    val prefs by store.prefs.collectAsState(initial = WidgetPrefs())
    val scope = rememberCoroutineScope()
    val container = (context.applicationContext as? com.usagelimits.UsageLimitsApp)?.container
    val usage by (container?.repository?.observeAccountUsage() ?: kotlinx.coroutines.flow.flowOf(emptyList<com.usagelimits.core.database.AccountUsage>()))
        .collectAsState(initial = emptyList())
    val tiles = remember(usage, prefs.primaryByProvider) {
        previewTiles(QuotaBoardBuilder.build(usage, prefs.primaryByProvider, System.currentTimeMillis(), Long.MAX_VALUE))
    }
    // Every choice is saved on the tap, the widget repaints, and the rotation timer follows the setting.
    fun commit(change: suspend () -> Unit) {
        scope.launch {
            change()
            TQuotaWidget().updateAll(context.applicationContext)
            MiniRotateWorker.schedule(context.applicationContext)
        }
    }
    UsageCard(Modifier.entrance("settings:layout", 2)) {
        Text(stringResource(R.string.aiq_layout), style = MaterialTheme.typography.titleMedium, color = UsageColors.Ink)
        Spacer(Modifier.height(4.dp))
        Text(stringResource(R.string.aiq_preview), style = MaterialTheme.typography.bodySmall, color = UsageColors.Muted)
        Spacer(Modifier.height(8.dp))
        WidgetPreview(prefs, tiles)
        Spacer(Modifier.height(12.dp))
        Choices(
            listOf(LayoutMode.TILES to stringResource(R.string.aiq_layout_tiles), LayoutMode.CLASSIC to stringResource(R.string.aiq_layout_classic)),
            prefs.layout,
        ) { picked -> commit { store.setLayout(picked) } }
        if (prefs.layout == LayoutMode.TILES) {
            Spacer(Modifier.height(14.dp))
            Text(stringResource(R.string.aiq_mini_scope), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
            Spacer(Modifier.height(6.dp))
            Choices(
                listOf(
                    MiniScope.ALL to stringResource(R.string.aiq_mini_all),
                    MiniScope.CLAUDE to "Claude",
                    MiniScope.CODEX to "Codex",
                    MiniScope.ANTIGRAVITY to "Antigravity",
                    MiniScope.ROTATE to stringResource(R.string.aiq_mini_rotate),
                ),
                prefs.miniScope,
            ) { picked -> commit { store.setMiniScope(picked) } }
            Spacer(Modifier.height(14.dp))
            Text(stringResource(R.string.aiq_mini_bars), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
            Spacer(Modifier.height(6.dp))
            Choices(
                listOf(
                    MiniBars.BOTH to stringResource(R.string.aiq_mini_both),
                    MiniBars.FIVE to stringResource(R.string.aiq_mini_five),
                    MiniBars.WEEK to stringResource(R.string.aiq_mini_week),
                ),
                prefs.miniBars,
            ) { picked -> commit { store.setMiniBars(picked) } }
            if (prefs.miniScope == MiniScope.ROTATE) {
                Spacer(Modifier.height(14.dp))
                Text(stringResource(R.string.aiq_rotate_every), style = MaterialTheme.typography.titleSmall, color = UsageColors.Ink)
                Spacer(Modifier.height(6.dp))
                Choices(
                    listOf(1, 5, 15, 30).map { it to stringResource(R.string.aiq_minutes, it) },
                    prefs.rotateMinutes,
                ) { picked -> commit { store.setRotateMinutes(picked) } }
                Spacer(Modifier.height(6.dp))
                Text(stringResource(R.string.aiq_rotate_hint), style = MaterialTheme.typography.bodySmall, color = UsageColors.Muted)
            }
        }
    }
}

/** A row of choices, three to a line; the chosen one has a heavy border. */
@Composable
private fun <T> Choices(items: List<Pair<T, String>>, selected: T, onPick: (T) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items.chunked(3).forEach { line ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                line.forEach { (value, label) ->
                    val chosen = value == selected
                    val shape = RoundedCornerShape(12.dp)
                    Box(
                        Modifier
                            .weight(1f)
                            .height(44.dp)
                            .clip(shape)
                            .border(if (chosen) 3.dp else 1.dp, if (chosen) UsageColors.Ink else UsageColors.Rule, shape)
                            .selectable(selected = chosen, role = Role.RadioButton) { onPick(value) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, style = MaterialTheme.typography.bodyMedium, color = UsageColors.Ink, maxLines = 1)
                    }
                }
                repeat(3 - line.size) { Spacer(Modifier.weight(1f)) }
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
