package com.usagelimits.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.usagelimits.R
import com.usagelimits.ui.theme.UsageColors

/**
 * The top bar of every pushed screen: the way back and a breadcrumb that says where you are,
 * "Overview › Add account". The last segment is the screen; the earlier one is where Back leads.
 */
@Composable
fun SubPageBar(parent: String, title: String, onBack: () -> Unit, modifier: Modifier = Modifier) {
    val rule = UsageColors.Rule
    val muted = UsageColors.Muted
    val ink = UsageColors.Ink
    val crumb = buildAnnotatedString {
        withStyle(SpanStyle(color = muted)) { append(parent) }
        withStyle(SpanStyle(color = muted)) { append("  ›  ") }
        withStyle(SpanStyle(color = ink, fontWeight = FontWeight.Bold)) { append(title) }
    }
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .background(UsageColors.Ground)
            .drawBehind {
                drawLine(rule, Offset(0f, size.height), Offset(size.width, size.height), strokeWidth = 1.dp.toPx())
            }
            .padding(end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        IconButton(onClick = onBack) {
            Icon(
                Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = stringResource(R.string.action_back),
                tint = UsageColors.Ink,
            )
        }
        Text(
            text = crumb,
            modifier = Modifier.weight(1f).semantics { heading() },
            style = MaterialTheme.typography.titleSmall,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** A pushed screen under its [SubPageBar]. */
@Composable
fun SubPageColumn(parent: String, title: String, onBack: () -> Unit, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        SubPageBar(parent, title, onBack)
        Box(Modifier.weight(1f).fillMaxWidth()) { content() }
    }
}
