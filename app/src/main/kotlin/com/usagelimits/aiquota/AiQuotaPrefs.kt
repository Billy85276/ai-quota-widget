package com.usagelimits.aiquota

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.usagelimits.core.model.ProviderId
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.aiQuotaStore by preferencesDataStore(name = "ai_quota_widget")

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
    )

    private fun primaryKey(provider: ProviderId) = stringPreferencesKey("primary_${provider.id}")

    private companion object {
        val THEME = stringPreferencesKey("theme")
        val REFRESH_REQUESTED = longPreferencesKey("refresh_requested_at")
        val LABEL_SIZE = androidx.datastore.preferences.core.intPreferencesKey("label_size")
        val CLOCK_24 = androidx.datastore.preferences.core.booleanPreferencesKey("clock_24")
        val EXPANDED = stringSetPreferencesKey("expanded")
    }
}
