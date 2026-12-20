package com.usagelimits.aiquota

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.usagelimits.core.model.ProviderId
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.aiQuotaStore by preferencesDataStore(name = "ai_quota_widget")

/** How the standard-size widget is laid out: three equal tiles (default) or the earlier one-over-two shape. */
enum class LayoutMode(val id: String) {
    TILES("tiles"), CLASSIC("classic");

    companion object {
        fun fromId(id: String?): LayoutMode = entries.firstOrNull { it.id == id } ?: TILES
    }
}

/** What the one-row (4x1) widget shows: all three services side by side, one service, or a rotation. */
enum class MiniScope(val id: String, val provider: ProviderId?) {
    ALL("all", null),
    /** The earlier look: three lines of text, one per service. */
    LINES("lines", null),
    CLAUDE("claude", ProviderId.CLAUDE),
    CODEX("codex", ProviderId.CODEX),
    ANTIGRAVITY("antigravity", ProviderId.ANTIGRAVITY),
    ROTATE("rotate", null);

    companion object {
        fun fromId(id: String?): MiniScope = entries.firstOrNull { it.id == id } ?: ALL
    }
}

/** Which bars the one-row widget draws: both limits, only the 5-hour one, or only the weekly one. */
enum class MiniBars(val id: String) {
    BOTH("both"), FIVE("five"), WEEK("week");

    companion object {
        fun fromId(id: String?): MiniBars = entries.firstOrNull { it.id == id } ?: BOTH
    }
}

/** Language of the "5h" / "week" labels: follow the theme (glass looks use English), or always one language. */
enum class LabelLang(val id: String) {
    AUTO("auto"), EN("en"), ZH("zh");

    companion object {
        fun fromId(id: String?): LabelLang = entries.firstOrNull { it.id == id } ?: AUTO
    }
}

/** Seconds the rotation offers; 2.5 is the default. */
val ROTATE_CHOICES_MS = listOf(2_500L, 3_000L, 5_000L, 10_000L)
const val DEFAULT_ROTATE_MS = 2_500L

data class WidgetPrefs(
    val theme: WidgetTheme = WidgetTheme.GLASS_CLEAR,
    /** Provider id to the local id of the account shown on that service's card. */
    val primaryByProvider: Map<String, String> = emptyMap(),
    /** Provider ids whose other accounts are unfolded. */
    val expanded: Set<String> = emptySet(),
    /** Size of the "5h" / week labels: 0 small, 1 medium (default), 2 large. */
    val labelSize: Int = 1,
    /** 24-hour clock (default) or 12-hour with am/pm for every time the widget shows. */
    val clock24: Boolean = true,
    val layout: LayoutMode = LayoutMode.TILES,
    val miniScope: MiniScope = MiniScope.ALL,
    val miniBars: MiniBars = MiniBars.BOTH,
    /** Milliseconds each service stays on screen when the one-row widget rotates. */
    val rotateMs: Long = DEFAULT_ROTATE_MS,
    /** The service shown at [miniAnchorAt]; rotation counts forward from there. */
    val miniIndex: Int = 0,
    val miniPaused: Boolean = false,
    val miniAnchorAt: Long = 0L,
    val labelLang: LabelLang = LabelLang.AUTO,
    /** Settings page: the one-row (4x1) card sits above the theme card, so its preview is in view. */
    val miniOnTop: Boolean = true,
) {

    val labelSp: Int get() = intArrayOf(10, 12, 14)[labelSize.coerceIn(0, 2)]
    val labelWidthDp: Int get() = intArrayOf(20, 24, 28)[labelSize.coerceIn(0, 2)]
    val labelRowExtra: Int get() = intArrayOf(0, 4, 7)[labelSize.coerceIn(0, 2)]
    /** Height the two bars add beyond the default, so the layout steps down before cutting. */
    val labelExtraDp: Float get() = 4f * labelRowExtra
}

/**
 * The widget's own settings. Kept apart from the upstream database and settings so that an
 * upstream schema change never collides with them. Holds no credentials.
 */
class AiQuotaPrefs(private val context: Context) {

    val prefs: Flow<WidgetPrefs> = context.applicationContext.aiQuotaStore.data.map(::read)

    /** When the widget's refresh button was last pressed, for the "refreshing" note. */
    val refreshRequestedAt: Flow<Long> =
        context.applicationContext.aiQuotaStore.data.map { it[REFRESH_REQUESTED] ?: 0L }

    suspend fun markRefreshRequested(at: Long) = edit { it[REFRESH_REQUESTED] = at }

    suspend fun setLabelSize(size: Int) = edit { it[LABEL_SIZE] = size.coerceIn(0, 2) }

    suspend fun setClock24(value: Boolean) = edit { it[CLOCK_24] = value }

    suspend fun setLayout(value: LayoutMode) = edit { it[LAYOUT] = value.id }

    suspend fun setMiniScope(value: MiniScope) = edit {
        it[MINI_SCOPE] = value.id
        // A fresh start: the rotation begins at the first service, now.
        it[MINI_INDEX] = 0
        it[MINI_ANCHOR] = System.currentTimeMillis()
        it[MINI_PAUSED] = false
    }

    suspend fun setMiniBars(value: MiniBars) = edit { it[MINI_BARS] = value.id }

    suspend fun setRotateMs(value: Long) = edit {
        // Keep the service on screen while the speed changes.
        val shown = MiniRotation.index(
            AiQuotaFeatures.providers.size, it[MINI_INDEX] ?: 0, it[MINI_PAUSED] ?: false,
            it[MINI_ANCHOR] ?: 0L, it[ROTATE_MS] ?: DEFAULT_ROTATE_MS, System.currentTimeMillis(),
        )
        it[ROTATE_MS] = value
        it[MINI_INDEX] = shown
        it[MINI_ANCHOR] = System.currentTimeMillis()
    }

    /**
     * A tap on the face [shown] of the rotating widget: show the next service. The widget lives in
     * the launcher, so the face that was tapped is the only reliable "what is on screen now".
     */
    suspend fun miniNextFrom(shown: Int, now: Long) = edit {
        it[MINI_INDEX] = (shown + 1) % AiQuotaFeatures.providers.size
        it[MINI_ANCHOR] = now
    }

    /** The pause button on face [shown]: freeze that service, or let the rotation run on from it. */
    suspend fun miniTogglePauseOn(shown: Int, now: Long) = edit {
        it[MINI_INDEX] = shown.coerceIn(0, AiQuotaFeatures.providers.lastIndex)
        it[MINI_ANCHOR] = now
        it[MINI_PAUSED] = !(it[MINI_PAUSED] ?: false)
    }

    suspend fun setTheme(theme: WidgetTheme) = edit {
        it[THEME] = theme.id
        it[THEME_CHOSEN] = true
    }

    suspend fun setLabelLang(value: LabelLang) = edit { it[LABEL_LANG] = value.id }

    suspend fun setMiniOnTop(value: Boolean) = edit { it[MINI_ON_TOP] = value }

    suspend fun setPrimary(provider: ProviderId, accountId: String) =
        edit { it[primaryKey(provider)] = accountId }

    suspend fun toggleExpanded(provider: ProviderId) = edit {
        val now = it[EXPANDED].orEmpty()
        it[EXPANDED] = if (provider.id in now) now - provider.id else now + provider.id
    }

    private suspend fun edit(block: suspend (androidx.datastore.preferences.core.MutablePreferences) -> Unit) {
        context.applicationContext.aiQuotaStore.edit(block)
    }

    private fun read(stored: Preferences) = WidgetPrefs(
        // Until a theme is picked on this version, the Apple glass look is the one shown.
        theme = if (stored[THEME_CHOSEN] == true) WidgetTheme.fromId(stored[THEME]) else WidgetTheme.GLASS_CLEAR,
        primaryByProvider = AiQuotaFeatures.providers.mapNotNull { provider ->
            stored[primaryKey(provider)]?.let { provider.id to it }
        }.toMap(),
        expanded = stored[EXPANDED].orEmpty(),
        labelSize = stored[LABEL_SIZE] ?: 1,
        clock24 = stored[CLOCK_24] ?: true,
        layout = LayoutMode.fromId(stored[LAYOUT]),
        miniScope = MiniScope.fromId(stored[MINI_SCOPE]),
        miniBars = MiniBars.fromId(stored[MINI_BARS]),
        rotateMs = (stored[ROTATE_MS] ?: DEFAULT_ROTATE_MS).coerceIn(1_000L, 60_000L),
        miniIndex = stored[MINI_INDEX] ?: 0,
        miniPaused = stored[MINI_PAUSED] ?: false,
        miniAnchorAt = stored[MINI_ANCHOR] ?: 0L,
        labelLang = LabelLang.fromId(stored[LABEL_LANG]),
        miniOnTop = stored[MINI_ON_TOP] ?: true,
    )

    private fun primaryKey(provider: ProviderId) = stringPreferencesKey("primary_${provider.id}")

    private companion object {
        val THEME = stringPreferencesKey("theme")
        val THEME_CHOSEN = booleanPreferencesKey("theme_chosen_v2")
        val LABEL_LANG = stringPreferencesKey("label_lang")
        val MINI_ON_TOP = booleanPreferencesKey("mini_on_top")
        val REFRESH_REQUESTED = longPreferencesKey("refresh_requested_at")
        val LABEL_SIZE = intPreferencesKey("label_size")
        val CLOCK_24 = booleanPreferencesKey("clock_24")
        val LAYOUT = stringPreferencesKey("layout")
        val MINI_SCOPE = stringPreferencesKey("mini_scope")
        val MINI_BARS = stringPreferencesKey("mini_bars")
        val ROTATE_MS = longPreferencesKey("rotate_ms")
        val MINI_INDEX = intPreferencesKey("mini_index")
        val MINI_PAUSED = booleanPreferencesKey("mini_paused")
        val MINI_ANCHOR = longPreferencesKey("mini_anchor_at")
        val EXPANDED = stringSetPreferencesKey("expanded")
    }
}
