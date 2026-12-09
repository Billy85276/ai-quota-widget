package com.usagelimits.aiquota

import com.usagelimits.core.database.AccountUsage
import com.usagelimits.core.model.PercentDisplay
import com.usagelimits.core.model.ProviderAccount
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.model.SnapshotStatus
import com.usagelimits.core.model.UsageScope
import com.usagelimits.core.model.UsageSnapshot
import com.usagelimits.core.model.UsageWindow
import com.usagelimits.core.model.WindowCategory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QuotaBoardTest {
    private val now = 1_800_000_000_000L
    private val staleAfter = 3_600_000L

    private fun account(id: String, provider: ProviderId) = ProviderAccount(
        localId = id, provider = provider, externalAccountId = id, email = null, displayName = id,
        plan = null, credentialReference = id, createdAt = 0, lastSuccessfulSync = now,
    )

    private fun window(
        id: String, category: WindowCategory, used: Double?, resetAt: Long? = now + 1_000,
        group: String? = null, scope: UsageScope = UsageScope.GLOBAL,
    ) = UsageWindow(
        id = id, label = id, category = category, usedPercent = used, periodSeconds = null,
        resetAt = resetAt, exhausted = false, group = group, scope = scope,
    )

    private fun usage(id: String, provider: ProviderId, vararg windows: UsageWindow, at: Long = now) =
        AccountUsage(account(id, provider), UsageSnapshot(id, at, SnapshotStatus.OK, windows.toList()))

    private fun build(vararg usage: AccountUsage, primary: Map<String, String> = emptyMap()) =
        QuotaBoardBuilder.build(usage.toList(), primary, now, staleAfter)

    @Test fun `columns keep the service order and the chosen account leads`() {
        val board = build(
            usage("b", ProviderId.CODEX), usage("a", ProviderId.CODEX), usage("c", ProviderId.CLAUDE),
            primary = mapOf("codex" to "a"),
        )
        assertEquals(AiQuotaFeatures.providers, board.columns.map { it.provider })
        assertEquals(listOf("a", "b"), board.column(ProviderId.CODEX).accounts.map { it.id })
        assertNull(board.column(ProviderId.ANTIGRAVITY).primary)
    }

    @Test fun `account-wide limits win over model limits`() {
        val claude = build(
            usage(
                "c", ProviderId.CLAUDE,
                window("opus", WindowCategory.WEEKLY, 90.0, scope = UsageScope.MODEL),
                window("5h", WindowCategory.FIVE_HOUR, 7.0),
                window("week", WindowCategory.WEEKLY, 52.0),
            ),
        ).column(ProviderId.CLAUDE).primary!!
        assertEquals(7.0, claude.main.short.usedPercent!!, 0.0)
        assertEquals(52.0, claude.main.long.usedPercent!!, 0.0)
        assertTrue(claude.otherPools.isEmpty())
    }

    @Test fun `Gemini leads and never borrows another group's five hour limit`() {
        val model = UsageScope.MODEL
        val account = build(
            usage(
                "g", ProviderId.ANTIGRAVITY,
                window("3p-5h", WindowCategory.FIVE_HOUR, 40.0, group = "Claude and GPT models", scope = model),
                window("3p-weekly", WindowCategory.WEEKLY, 30.0, group = "Claude and GPT models", scope = model),
                window("gemini-weekly", WindowCategory.WEEKLY, 1.0, group = "Gemini Models", scope = model),
            ),
        ).column(ProviderId.ANTIGRAVITY).primary!!
        assertEquals(CellState.MISSING, account.main.short.state)
        assertEquals(1.0, account.main.long.usedPercent!!, 0.0)
        assertEquals(listOf("Claude and GPT models"), account.otherPools.map { it.label })
    }

    @Test fun `a missing figure is never shown as zero`() {
        val cell = build(usage("c", ProviderId.CODEX, window("5h", WindowCategory.FIVE_HOUR, null)))
            .column(ProviderId.CODEX).primary!!.main.short
        assertEquals(CellState.MISSING, cell.state)
        assertNull(shownPercent(cell, PercentDisplay.USED))
        assertNull(shownPercent(cell, PercentDisplay.LEFT))
    }

    @Test fun `a reset that passed after the reading is due, not the old figure`() {
        val board = build(
            usage("c", ProviderId.CODEX, window("5h", WindowCategory.FIVE_HOUR, 80.0, resetAt = now - 1),
                at = now - 10_000),
        )
        val cell = board.column(ProviderId.CODEX).primary!!.main.short
        assertEquals(CellState.DUE, cell.state)
        assertNull(shownPercent(cell, PercentDisplay.USED))
    }

    @Test fun `a monthly limit fills the long bar only without a weekly one`() {
        val pool = build(usage("c", ProviderId.CODEX, window("month", WindowCategory.MONTHLY, 10.0)))
            .column(ProviderId.CODEX).primary!!.main
        assertEquals(CellKind.MONTHLY, pool.long.kind)
    }

    @Test fun `an old reading marks the board stale and dates it by the oldest card`() {
        val board = build(
            usage("c", ProviderId.CLAUDE, at = now - 2 * staleAfter),
            usage("x", ProviderId.CODEX),
        )
        assertTrue(board.stale)
        assertEquals(now - 2 * staleAfter, board.updatedAt)
    }

    @Test fun `percent follows the display mode without rounding onto a boundary`() {
        val nearly = QuotaCell(CellKind.WEEKLY, 99.6, null, CellState.OK)
        assertEquals(99, shownPercent(nearly, PercentDisplay.USED))
        assertEquals(1, shownPercent(nearly, PercentDisplay.LEFT))
        val seven = QuotaCell(CellKind.WEEKLY, 7.0, null, CellState.OK)
        assertEquals(93, shownPercent(seven, PercentDisplay.LEFT))
    }

    @Test fun `layout steps down with height and font scale`() {
        assertEquals(Density.FULL, TQuotaMetrics.density(280f, 1f))
        assertEquals(Density.COMPACT, TQuotaMetrics.density(190f, 1f))
        assertEquals(Density.MINI, TQuotaMetrics.density(120f, 1f))
        assertEquals(Density.COMPACT, TQuotaMetrics.density(270f, 1.3f))
        assertEquals(0, TQuotaMetrics.extraRows(260f, 1f))
        assertEquals(2, TQuotaMetrics.extraRows(350f, 1f))
    }

    @Test fun `the big figure is the tighter window and the plan drops the service name`() {
        val board = build(
            usage("c", ProviderId.CLAUDE, window("5", WindowCategory.FIVE_HOUR, 30.0), window("w", WindowCategory.WEEKLY, 91.0)),
            usage("x", ProviderId.CODEX, window("5", WindowCategory.FIVE_HOUR, 64.0), window("w", WindowCategory.WEEKLY, 18.0)),
            usage("g", ProviderId.ANTIGRAVITY, window("w", WindowCategory.WEEKLY, 23.0)),
        )
        assertEquals(CellKind.WEEKLY, board.column(ProviderId.CLAUDE).primary!!.main.tightest()!!.kind)
        assertEquals(CellKind.FIVE_HOUR, board.column(ProviderId.CODEX).primary!!.main.tightest()!!.kind)
        // Only one window has a figure: that one leads.
        assertEquals(23.0, board.column(ProviderId.ANTIGRAVITY).primary!!.main.tightest()!!.usedPercent!!, 0.0)
        assertEquals("", board.column(ProviderId.CLAUDE).primary!!.planLabel())
    }
}
