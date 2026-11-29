package com.usagelimits.ui.theme

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/**
 * Whether the app draws its richer finish: rounder shapes, card outlines, press feedback, the
 * entrance of lists and the shimmer of placeholders.
 *
 * Off by default, so the stand-in screens of the upstream tests keep their exact pixels; the
 * activity turns it on through [UsageLimitsTheme]. Every effect here also follows the system's
 * "remove animations" setting through [UsageMotion].
 */
val LocalPolish = staticCompositionLocalOf { false }

/** Which entrances have already played in this process, so a list does not replay on every visit. */
internal object EntranceLedger {
    private val seen = HashSet<String>()

    /** True the first time a key is asked for. Main thread only, like composition itself. */
    fun firstTime(key: String): Boolean = seen.add(key)
}

/**
 * A block that fades in and rises a little, once, the first time it appears. [index] staggers
 * neighbours by 45 ms each, capped at six steps so a long list does not drag.
 */
@Composable
fun Modifier.entrance(key: String, index: Int): Modifier {
    if (!LocalPolish.current || !UsageMotion.current.enabled) return this
    val first = remember(key) { EntranceLedger.firstTime(key) }
    if (!first) return this
    val progress = remember(key) { Animatable(0f) }
    LaunchedEffect(key) {
        delay(index.coerceIn(0, 6) * 45L)
        progress.animateTo(1f, tween(320, easing = FastOutSlowInEasing))
    }
    val lift = with(LocalDensity.current) { 14.dp.toPx() }
    return this.graphicsLayer {
        val p = progress.value
        alpha = p
        translationY = (1f - p) * lift
    }
}

/** A small springy shrink while the element is pressed. */
@Composable
fun Modifier.pressScale(source: InteractionSource, pressedScale: Float = 0.97f): Modifier {
    if (!LocalPolish.current || !UsageMotion.current.enabled) return this
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = spring(dampingRatio = 0.6f, stiffness = 500f),
        label = "pressScale",
    )
    return this.graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/** A soft highlight sweeping across a grey placeholder. */
@Composable
fun Modifier.shimmer(): Modifier {
    if (!LocalPolish.current || !UsageMotion.current.enabled) return this
    val transition = rememberInfiniteTransition(label = "shimmer")
    val phase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1300, easing = LinearEasing), RepeatMode.Restart),
        label = "shimmerPhase",
    )
    val sheen = UsageColors.Ink.copy(alpha = 0.10f)
    return this.drawWithContent {
        drawContent()
        val width = size.width
        val start = -width + phase * 2f * width
        drawRect(
            Brush.horizontalGradient(
                listOf(Color.Transparent, sheen, Color.Transparent),
                startX = start,
                endX = start + width,
            ),
        )
    }
}

/** A faint drop shadow under a card on the light theme; dark themes lift with an outline alone. */
@Composable
fun Modifier.softShadow(shape: Shape): Modifier {
    if (!LocalPolish.current || !LocalAppTheme.current.isLight) return this
    return this.shadow(2.dp, shape, clip = false, ambientColor = Color(0x33000000), spotColor = Color(0x33000000))
}

/** The 1dp outline that separates a card from the ground in every theme. */
@Composable
fun Modifier.hairline(shape: Shape): Modifier {
    if (!LocalPolish.current) return this
    return this.border(1.dp, UsageColors.Rule, shape)
}
