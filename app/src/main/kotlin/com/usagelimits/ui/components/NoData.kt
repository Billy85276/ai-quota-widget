package com.usagelimits.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.usagelimits.R
import com.usagelimits.core.model.ConnectionStatus
import com.usagelimits.core.model.SnapshotStatus
import com.usagelimits.core.model.UsageSnapshot
import com.usagelimits.ui.text.storedMessageText
import com.usagelimits.ui.theme.UsageColors

/** Why an account has nothing to measure. */
internal enum class NoDataKind { NEVER, SIGNED_OUT, FAILED, MISSING }

/**
 * Null when the snapshot has something to show. Otherwise the account shows one state and one
 * sentence, and never a percentage, a bar or a dash standing in for a figure.
 */
internal fun UsageSnapshot?.noDataKind(): NoDataKind? = when {
    this == null -> NoDataKind.NEVER
    connectionStatus == ConnectionStatus.RECONNECT_REQUIRED -> NoDataKind.SIGNED_OUT
    status == SnapshotStatus.FAILED -> NoDataKind.FAILED
    windows.none { it.remainingPercent != null || it.exhausted } -> NoDataKind.MISSING
    else -> null
}

/** A state pill and one Chinese sentence for the reason. */
@Composable
internal fun NoDataBlock(snapshot: UsageSnapshot?, kind: NoDataKind, modifier: Modifier = Modifier) {
    val label = stringResource(
        when (kind) {
            NoDataKind.NEVER, NoDataKind.MISSING -> R.string.ui_nodata_missing
            NoDataKind.SIGNED_OUT -> R.string.ui_nodata_signed_out
            NoDataKind.FAILED -> R.string.ui_nodata_failed
        },
    )
    val color = when (kind) {
        NoDataKind.FAILED, NoDataKind.SIGNED_OUT -> UsageColors.Negative
        NoDataKind.NEVER, NoDataKind.MISSING -> UsageColors.Warning
    }
    val message = snapshot?.errorMessage
    val reason = when (kind) {
        NoDataKind.NEVER -> stringResource(R.string.ui_nodata_never)
        NoDataKind.SIGNED_OUT -> stringResource(R.string.ui_nodata_reason_signed_out)
        NoDataKind.MISSING -> stringResource(R.string.ui_nodata_reason_missing)
        NoDataKind.FAILED ->
            if (message.isNullOrBlank()) stringResource(R.string.ui_nodata_reason_failed_plain)
            else stringResource(R.string.ui_nodata_reason_failed, storedMessageText(message))
    }
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        StatusChip(label, color)
        Text(reason, style = MaterialTheme.typography.bodySmall, color = UsageColors.Muted)
    }
}
