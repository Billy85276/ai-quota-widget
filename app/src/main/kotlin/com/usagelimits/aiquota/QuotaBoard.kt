package com.usagelimits.aiquota

import com.usagelimits.core.database.AccountUsage
import com.usagelimits.core.model.ConnectionStatus
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.model.SnapshotStatus
import com.usagelimits.core.model.UsageScope
import com.usagelimits.core.model.UsageWindow
import com.usagelimits.core.model.WindowCategory
import com.usagelimits.core.model.title

/** Why a bar does or does not show a figure. A missing figure is never drawn as zero. */
enum class CellState { OK, MISSING, DUE }

/** Which horizon a bar stands for; the long bar is monthly only when no weekly limit exists. */
enum class CellKind { FIVE_HOUR, WEEKLY, MONTHLY }

data class QuotaCell(
    val kind: CellKind,
    val usedPercent: Double?,
    val resetAt: Long?,
    val state: CellState,
)

/** One shared pool of limits: a whole account, or one of Antigravity's model groups. */
data class QuotaPool(val label: String?, val short: QuotaCell, val long: QuotaCell)

data class QuotaAccount(
    val id: String,
    val provider: ProviderId,
    /** The name on a primary card, e.g. "Claude Max". */
    val title: String,
    /** The name that tells two accounts of one service apart. */
    val label: String,
    val main: QuotaPool,
    /** Pools beyond the main one (Antigravity's third-party models). */
    val otherPools: List<QuotaPool>,
    val stale: Boolean,
    val needsLogin: Boolean,
    val measuredAt: Long?,
    /** The last read failed outright. */
    val failed: Boolean = false,
)

/** Why a card has nothing to measure: it then shows a state and a reason, never a figure or a bar. */
enum class NoData { SIGNED_OUT, FAILED, MISSING }

/** Both bars of the pool have no figure. */
val QuotaPool.hasNoFigure: Boolean
    get() = short.state == CellState.MISSING && long.state == CellState.MISSING

/** Null when the account has something to show. */
val QuotaAccount.noData: NoData?
    get() = when {
        needsLogin -> NoData.SIGNED_OUT
        failed -> NoData.FAILED
        main.hasNoFigure && otherPools.all { it.hasNoFigure } -> NoData.MISSING
        else -> null
    }

/** One service's accounts; the first is the primary. */
data class QuotaColumn(val provider: ProviderId, val accounts: List<QuotaAccount>) {
    val primary: QuotaAccount? get() = accounts.firstOrNull()
    val extras: List<QuotaAccount> get() = accounts.drop(1)
}

data class QuotaBoard(val columns: List<QuotaColumn>) {
    fun column(provider: ProviderId): QuotaColumn =
        columns.firstOrNull { it.provider == provider } ?: QuotaColumn(provider, emptyList())

    private val primaries: List<QuotaAccount> get() = columns.mapNotNull { it.primary }

    /** The oldest measurement among the cards on screen, so the header never overstates freshness. */
    val updatedAt: Long? get() = primaries.mapNotNull { it.measuredAt }.minOrNull()

    val stale: Boolean get() = primaries.any { it.stale || it.needsLogin }
}

/** Reduces the local cache to what the T-shaped widget draws. Pure, so it is unit tested. */
object QuotaBoardBuilder {

    fun build(
        usage: List<AccountUsage>,
        primaryByProvider: Map<String, String>,
        nowMs: Long,
        staleAfterMs: Long,
    ): QuotaBoard = QuotaBoard(
        AiQuotaFeatures.providers.map { provider ->
            val accounts = usage.filter { it.account.provider == provider }
                .map { it.toQuotaAccount(nowMs, staleAfterMs) }
            val chosen = primaryByProvider[provider.id]
            // sortedBy is stable: everything but the chosen account keeps its stored order.
            QuotaColumn(provider, accounts.sortedBy { if (it.id == chosen) 0 else 1 })
        },
    )

    private fun AccountUsage.toQuotaAccount(nowMs: Long, staleAfterMs: Long): QuotaAccount {
        val windows = snapshot?.windows.orEmpty()
        val measured = measurementAt
        val pools = pools(windows, measured ?: Long.MAX_VALUE, nowMs)
        val needsLogin = snapshot?.connectionStatus == ConnectionStatus.RECONNECT_REQUIRED
        val stale = measured == null || nowMs - measured > staleAfterMs ||
            snapshot?.status == SnapshotStatus.FAILED
        return QuotaAccount(
            id = account.localId,
            provider = account.provider,
            // "Codex Plus" fits a half-width card; "OpenAI Codex Plus" does not.
            title = account.title().removePrefix("OpenAI "),
            label = account.label,
            main = pools.first(),
            otherPools = pools.drop(1),
            stale = stale,
            needsLogin = needsLogin,
            measuredAt = measured,
            failed = snapshot?.status == SnapshotStatus.FAILED,
        )
    }

    /**
     * Account-wide limits when the service reports them. Otherwise the service meters model
     * groups (Antigravity): the Gemini group leads and the others follow. A group never borrows
     * a figure from another group.
     */
    private fun pools(windows: List<UsageWindow>, measuredAt: Long, nowMs: Long): List<QuotaPool> {
        val global = windows.filter { it.scope == UsageScope.GLOBAL }
        if (global.isNotEmpty()) return listOf(pool(null, global, measuredAt, nowMs))
        val groups = windows.groupBy { it.group }
            .entries.sortedBy { if (it.key?.contains("gemini", ignoreCase = true) == true) 0 else 1 }
        if (groups.isEmpty()) return listOf(pool(null, emptyList(), measuredAt, nowMs))
        return groups.map { pool(it.key, it.value, measuredAt, nowMs) }
    }

    private fun pool(label: String?, windows: List<UsageWindow>, measuredAt: Long, nowMs: Long): QuotaPool {
        val five = windows.firstOrNull { it.category == WindowCategory.FIVE_HOUR }
        val weekly = windows.firstOrNull { it.category == WindowCategory.WEEKLY }
        val monthly = windows.firstOrNull { it.category == WindowCategory.MONTHLY }
        val longKind = if (weekly == null && monthly != null) CellKind.MONTHLY else CellKind.WEEKLY
        return QuotaPool(
            label = label,
            short = cell(CellKind.FIVE_HOUR, five, measuredAt, nowMs),
            long = cell(longKind, weekly ?: monthly, measuredAt, nowMs),
        )
    }

    private fun cell(kind: CellKind, window: UsageWindow?, measuredAt: Long, nowMs: Long): QuotaCell {
        val used = window?.usedPercent?.coerceIn(0.0, 100.0)
        val resetAt = window?.resetAt?.takeIf { it > 0 }
        // The limit reset after this reading was taken: the cached figure describes a spent window.
        val due = resetAt != null && resetAt <= nowMs && measuredAt < resetAt
        return QuotaCell(
            kind = kind,
            usedPercent = used,
            resetAt = resetAt,
            state = when {
                due -> CellState.DUE
                used == null -> CellState.MISSING
                else -> CellState.OK
            },
        )
    }
}

/** Which service the one-row widget shows while it rotates. Pure, so it is unit tested. */
object MiniRotation {
    /**
     * The service on screen: [baseIndex] at [anchorAt], then one step forward every [periodMs]
     * unless paused. Counting from a stored moment means a repaint at any time lands on the same answer.
     */
    fun index(count: Int, baseIndex: Int, paused: Boolean, anchorAt: Long, periodMs: Long, nowMs: Long): Int {
        if (count <= 0) return 0
        val steps = if (paused || periodMs <= 0 || anchorAt <= 0 || nowMs <= anchorAt) 0L else (nowMs - anchorAt) / periodMs
        return Math.floorMod(baseIndex.toLong() + steps, count.toLong()).toInt()
    }
}

/** The window that is closest to running out: the one big figure a tile leads with. Null when none has a figure. */
fun QuotaPool.tightest(): QuotaCell? =
    listOf(short, long).filter { it.state == CellState.OK && it.usedPercent != null }.maxByOrNull { it.usedPercent ?: 0.0 }

/** The plan on its own, without the service name the icon already says: "Claude Max" becomes "Max". */
fun QuotaAccount.planLabel(): String {
    val name = when (provider) {
        ProviderId.CODEX -> "Codex"
        else -> provider.displayName
    }
    val rest = title.trim()
    return (if (rest.startsWith(name, ignoreCase = true)) rest.substring(name.length) else rest).trim()
}
