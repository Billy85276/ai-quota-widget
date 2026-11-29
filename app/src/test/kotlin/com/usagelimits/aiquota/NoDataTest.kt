package com.usagelimits.aiquota

import com.usagelimits.core.database.AccountUsage
import com.usagelimits.core.model.ConnectionStatus
import com.usagelimits.core.model.ProviderAccount
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.model.SnapshotStatus
import com.usagelimits.core.model.UsageSnapshot
import com.usagelimits.core.model.UsageWindow
import com.usagelimits.core.model.WindowCategory
import com.usagelimits.ui.components.NoDataKind
import com.usagelimits.ui.components.noDataKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** An account with nothing to measure shows a state and a reason, never a figure, a bar or a dash. */
class NoDataTest {
    private val now = 1_800_000_000_000L

    private fun window(used: Double?) = UsageWindow(
        id = "5h", label = "5h", category = WindowCategory.FIVE_HOUR, usedPercent = used, periodSeconds = null,
        resetAt = now + 1_000, exhausted = false,
    )

    private fun snapshot(
        status: SnapshotStatus = SnapshotStatus.OK,
        windows: List<UsageWindow> = listOf(window(30.0)),
        connection: ConnectionStatus = ConnectionStatus.CONNECTED,
        message: String? = null,
    ) = UsageSnapshot("a", now, status, windows, errorMessage = message, connectionStatus = connection)

    private fun card(snapshot: UsageSnapshot?) = QuotaBoardBuilder.build(
        listOf(
            AccountUsage(
                ProviderAccount(
                    localId = "a", provider = ProviderId.CODEX, externalAccountId = "a", email = null, displayName = "a",
                    plan = null, credentialReference = "a", createdAt = 0, lastSuccessfulSync = now,
                ),
                snapshot,
            ),
        ),
        emptyMap(), now, 3_600_000L,
    ).column(ProviderId.CODEX).primary!!

    @Test fun `a healthy reading has data`() {
        assertNull(snapshot().noDataKind())
        assertNull(card(snapshot()).noData)
    }

    @Test fun `no snapshot at all has no data`() {
        assertEquals(NoDataKind.NEVER, (null as UsageSnapshot?).noDataKind())
    }

    @Test fun `a signed-out account has no data even with old figures`() {
        val signedOut = snapshot(SnapshotStatus.FAILED, connection = ConnectionStatus.RECONNECT_REQUIRED)
        assertEquals(NoDataKind.SIGNED_OUT, signedOut.noDataKind())
        assertEquals(NoData.SIGNED_OUT, card(signedOut).noData)
    }

    @Test fun `a failed read has no data even with old figures`() {
        val failed = snapshot(SnapshotStatus.FAILED, message = "No network connection")
        assertEquals(NoDataKind.FAILED, failed.noDataKind())
        assertEquals(NoData.FAILED, card(failed).noData)
    }

    @Test fun `windows without a figure count as no data`() {
        val empty = snapshot(windows = listOf(window(null)))
        assertEquals(NoDataKind.MISSING, empty.noDataKind())
        assertEquals(NoData.MISSING, card(empty).noData)
        assertEquals(NoDataKind.MISSING, snapshot(windows = emptyList()).noDataKind())
    }

    @Test fun `one window with a figure is enough to show data`() {
        val partial = snapshot(windows = listOf(window(null), window(10.0)))
        assertNull(partial.noDataKind())
    }
}
