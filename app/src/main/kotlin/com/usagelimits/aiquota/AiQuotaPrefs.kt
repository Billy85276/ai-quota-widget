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

data class WidgetPrefs(
    val theme: WidgetTheme = WidgetTheme.DEFAULT,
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
    /** Minutes between two services when the one-row widget rotates. */
    val rotateMinutes: Int = 5,
    /** The service shown at [miniAnchorAt]; rotation counts forward from there. */
    val miniIndex: Int = 0,
    val miniPaused: Boolean = false,
    val miniAnchorAt: Long = 0L,
) {
    val rotateMs: Long get() = rotateMinutes.coerceIn(1, 60) * 60_000L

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

    /** Writes a moment so a rotation step repaints even though no setting changed. */
    suspend fun tick(at: Long) = edit { it[MINI_TICK] = at }

    suspend fun setLayout(value: LayoutMode) = edit { it[LAYOUT] = value.id }

    suspend fun setMiniScope(value: MiniScope) = edit {
        it[MINI_SCOPE] = value.id
        // A fresh start: the rotation begins at the first service, now.
        it[MINI_INDEX] = 0
        it[MINI_ANCHOR] = System.currentTimeMillis()
        it[MINI_PAUSED] = false
    }

    suspend fun setMiniBars(value: MiniBars) = edit { it[MINI_BARS] = value.id }

    suspend fun setRotateMinutes(value: Int) = edit {
        // Keep the service on screen while the speed changes.
        val shown = MiniRotation.index(
            AiQuotaFeatures.providers.size, it[MINI_INDEX] ?: 0, it[MINI_PAUSED] ?: false,
            it[MINI_ANCHOR] ?: 0L, (it[ROTATE_MINUTES] ?: 5).coerceIn(1, 60) * 60_000L, System.currentTimeMillis(),
        )
        it[ROTATE_MINUTES] = value.coerceIn(1, 60)
        it[MINI_INDEX] = shown
        it[MINI_ANCHOR] = System.currentTimeMillis()
    }

    /** Moves the rotation one service forward from what is on screen now. */
    suspend fun miniNext(now: Long) = edit {
        val shown = MiniRotation.index(
            AiQuotaFeatures.providers.size, it[MINI_INDEX] ?: 0, it[MINI_PAUSED] ?: false,
            it[MINI_ANCHOR] ?: 0L, (it[ROTATE_MINUTES] ?: 5).coerceIn(1, 60) * 60_000L, now,
        )
        it[MINI_INDEX] = (shown + 1) % AiQuotaFeatures.providers.size
        it[MINI_ANCHOR] = now
    }

    /** Freezes the service on screen, or lets the rotation run again from it. */
    suspend fun miniTogglePause(now: Long) = edit {
        val paused = it[MINI_PAUSED] ?: false
        val shown = MiniRotation.index(
            AiQuotaFeatures.providers.size, it[MINI_INDEX] ?: 0, paused,
            it[MINI_ANCHOR] ?: 0L, (it[ROTATE_MINUTES] ?: 5).coerceIn(1, 60) * 60_000L, now,
        )
        it[MINI_INDEX] = shown
        it[MINI_ANCHOR] = now
        it[MINI_PAUSED] = !paused
    }

    suspend fun setTheme(theme: WidgetTheme) = edit { it[THEME] = theme.id }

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
        theme = WidgetTheme.fromId(stored[THEME]),
        primaryByProvider = AiQuotaFeatures.providers.mapNotNull { provider ->
            stored[primaryKey(provider)]?.let { provider.id to it }
        }.toMap(),
        expanded = stored[EXPANDED].orEmpty(),
        labelSize = stored[LABEL_SIZE] ?: 1,
        clock24 = stored[CLOCK_24] ?: true,
        layout = LayoutMode.fromId(stored[LAYOUT]),
        miniScope = MiniScope.fromId(stored[MINI_SCOPE]),
        miniBars = MiniBars.fromId(stored[MINI_BARS]),
        rotateMinutes = (stored[ROTATE_MINUTES] ?: 5).coerceIn(1, 60),
        miniIndex = stored[MINI_INDEX] ?: 0,
        miniPaused = stored[MINI_PAUSED] ?: false,
        miniAnchorAt = stored[MINI_ANCHOR] ?: 0L,
    )

    private fun primaryKey(provider: ProviderId) = stringPreferencesKey("primary_${provider.id}")

    private companion object {
        val THEME = stringPreferencesKey("theme")
        val REFRESH_REQUESTED = longPreferencesKey("refresh_requested_at")
        val LABEL_SIZE = intPreferencesKey("label_size")
        val CLOCK_24 = booleanPreferencesKey("clock_24")
        val LAYOUT = stringPreferencesKey("layout")
        val MINI_SCOPE = stringPreferencesKey("mini_scope")
        val MINI_BARS = stringPreferencesKey("mini_bars")
        val ROTATE_MINUTES = intPreferencesKey("rotate_minutes")
        val MINI_INDEX = intPreferencesKey("mini_index")
        val MINI_PAUSED = booleanPreferencesKey("mini_paused")
        val MINI_TICK = longPreferencesKey("mini_tick")
        val MINI_ANCHOR = longPreferencesKey("mini_anchor_at")
        val EXPANDED = stringSetPreferencesKey("expanded")
    }
}
