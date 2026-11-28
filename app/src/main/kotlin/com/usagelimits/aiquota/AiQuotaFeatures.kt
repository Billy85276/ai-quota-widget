package com.usagelimits.aiquota

import com.usagelimits.core.model.ProviderId

/**
 * What this fork shows.
 *
 * The app it is built on supports many more services. They are hidden here rather than deleted so
 * that upstream fixes keep merging cleanly.
 */
object AiQuotaFeatures {
    /** Hides credit balances, the Resets tab, alerts, status icons and the other widgets. */
    const val SLIM = true

    /** The services this fork offers, in the order the widget and the pickers show them. */
    val providers: List<ProviderId> = listOf(ProviderId.CLAUDE, ProviderId.CODEX, ProviderId.ANTIGRAVITY)
}
