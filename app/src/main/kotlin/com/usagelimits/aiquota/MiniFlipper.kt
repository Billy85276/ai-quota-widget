package com.usagelimits.aiquota

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.text.TextPaint
import android.view.View
import android.widget.RemoteViews
import androidx.compose.ui.graphics.toArgb
import androidx.core.content.ContextCompat
import androidx.glance.appwidget.updateAll
import com.usagelimits.R
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.sync.SyncWorker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * The rotating one-row widget draws each service as a picture and lets the launcher's own
 * ViewFlipper turn the pages. A widget can only be repainted by the app a few times a minute at
 * best, but a ViewFlipper keeps its own clock inside the launcher, so a page every few seconds
 * costs the phone nothing and wakes nothing.
 */
internal data class MiniFaceRow(
    val label: String,
    val value: String,
    val fraction: Float,
    val color: Int,
    val reset: String,
)

internal data class MiniFace(
    val provider: ProviderId,
    val title: String,
    /** Replaces the figures when there is nothing to measure or nobody is signed in. */
    val note: String?,
    val noteIsWarning: Boolean,
    val rows: List<MiniFaceRow>,
    /** "● ○ ○": which page this is. */
    val dots: String,
)

/** One face per service, in the widget's service order. */
internal fun miniFaces(context: Context, frame: TQuotaFrame): List<MiniFace> {
    val prefs = frame.prefs
    val theme = prefs.theme
    val providers = AiQuotaFeatures.providers
    return providers.mapIndexed { index, provider ->
        val dots = providers.indices.joinToString(" ") { if (it == index) "●" else "○" }
        val account = frame.board.column(provider).primary
        if (account == null) {
            return@mapIndexed MiniFace(provider, provider.displayName, context.getString(R.string.aiq_sign_in), false, emptyList(), dots)
        }
        val noData = account.noData
        val rows = miniCells(account, prefs.miniBars).map { cell ->
            val label = kindText(context, cell.kind, prefs)
            if (noData != null) {
                MiniFaceRow(label, "", 0f, theme.muted.toArgb(), "")
            } else {
                val shown = shownPercent(cell, frame.mode)
                val muted = account.stale || cell.state != CellState.OK
                val reset = when {
                    cell.state == CellState.DUE -> context.getString(R.string.aiq_due)
                    cell.resetAt != null && cell.resetAt > frame.nowMs -> clockTime(cell.resetAt, frame.nowMs, prefs.clock24)
                    else -> ""
                }
                MiniFaceRow(
                    label, shown?.let { "$it%" } ?: "–", (shown ?: 0) / 100f,
                    (if (muted) theme.muted else usageColor(theme, cell.usedPercent ?: 0.0)).toArgb(), reset,
                )
            }
        }
        MiniFace(
            provider, account.title, noData?.let { noDataLabel(context, it) }, noData != null, rows, dots,
        )
    }
}

/** Draws one face to fill [widthPx] x [heightPx]: the card, the icon, the name, and one line per bar. */
internal fun drawMiniFace(context: Context, theme: WidgetTheme, face: MiniFace, widthPx: Int, heightPx: Int, wideReset: Boolean): Bitmap {
    val w = widthPx.coerceAtLeast(1)
    val h = heightPx.coerceAtLeast(1)
    val density = context.resources.displayMetrics.density
    val textScale = density * context.resources.configuration.fontScale.coerceAtLeast(1f)
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    // The glass look is one pane (the panel behind the widget); no second card is drawn on it.
    if (theme.glass && face.rows.isNotEmpty() && face.note == null) {
        drawGlassFace(context, theme, face, canvas, w, h, wideReset)
        return bitmap
    }
    if (!theme.glass) {
        ContextCompat.getDrawable(context, theme.card)?.mutate()?.let {
            it.setBounds(0, 0, w, h)
            it.draw(canvas)
        }
    }
    val pad = 8f * density
    val rowCount = face.rows.size
    // Everything shrinks together when the height is short or a large system font would not fit.
    // A very short widget drops the name line so the figures keep a readable size.
    val available = h - 2f * 3f * density
    // Glass bars are taller: the figure sits inside the bar in a capsule.
    val rowUnit = if (theme.glass) 17f else 15f
    val withName = (16f + rowUnit * rowCount) * textScale
    var showName = true
    var k = (available / withName).coerceAtMost(1f)
    if (rowCount > 0 && k < 0.8f) {
        showName = false
        k = (available / (rowUnit * rowCount * textScale)).coerceAtMost(1f)
    }
    k = k.coerceAtLeast(0.5f)

    val iconSide = (if (showName) 26f else 22f) * density
    val iconBitmap = BitmapFactory.decodeResource(context.resources, icon(face.provider))
    val iconPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    val iconSideFit = minOf(iconSide, h - 4f * density)
    canvas.drawBitmap(
        iconBitmap, null,
        RectF(pad, (h - iconSideFit) / 2f, pad + iconSideFit, (h + iconSideFit) / 2f), iconPaint,
    )
    val left = pad + iconSideFit + 8f * density
    // The pause and refresh buttons float over the right edge; nothing is drawn under them.
    val right = w - pad - BUTTONS_DP * density

    fun paint(sizeSp: Float, color: Int, bold: Boolean) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = sizeSp * textScale * k
        this.color = color
        typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }
    fun baseline(paint: TextPaint, middle: Float) = middle - (paint.ascent() + paint.descent()) / 2f

    val ink = theme.ink.toArgb()
    val muted = theme.muted.toArgb()
    val warn = (if (theme.light) 0xFFB45309 else 0xFFEAB308).toInt()

    val nameRow = if (showName) 16f * textScale * k else 0f
    val barRow = rowUnit * textScale * k
    val total = nameRow + barRow * rowCount
    var top = (h - total) / 2f

    if (rowCount == 0) {
        // Nobody signed in: the name and what to do, centred.
        val namePaint = paint(12f, ink, true)
        val notePaint = paint(11f, muted, false)
        val note = face.note.orEmpty()
        val twoLines = h >= 44f * density && note.isNotEmpty()
        val title = ellipsize(namePaint, face.title, right - left)
        if (twoLines) {
            canvas.drawText(title, left, baseline(namePaint, h / 2f - 9f * density * k), namePaint)
            canvas.drawText(ellipsize(notePaint, note, right - left), left, baseline(notePaint, h / 2f + 9f * density * k), notePaint)
        } else {
            canvas.drawText(ellipsize(namePaint, if (note.isEmpty()) face.title else "${face.title}  $note", right - left), left, baseline(namePaint, h / 2f), namePaint)
        }
        return bitmap
    }

    if (showName) {
        val namePaint = paint(12f, ink, true)
        val sideText = face.note ?: face.dots
        val sidePaint = paint(9f, if (face.note != null) warn else muted, false)
        val sideWidth = sidePaint.measureText(sideText)
        val mid = top + nameRow / 2f
        canvas.drawText(ellipsize(namePaint, face.title, right - left - sideWidth - 6f * density), left, baseline(namePaint, mid), namePaint)
        canvas.drawText(sideText, right - sideWidth, baseline(sidePaint, mid), sidePaint)
        top += nameRow
    }

    val labelWidth = 26f * textScale * k
    val pctWidth = 34f * textScale * k
    val resetWidth = if (wideReset) 70f * textScale * k else 0f
    face.rows.forEach { row ->
        val mid = top + barRow / 2f
        val labelPaint = paint(10f, if (face.note != null) muted else ink, true)
        canvas.drawText(row.label, left, baseline(labelPaint, mid), labelPaint)
        val barLeft = left + labelWidth
        val glass = theme.glass && face.note == null
        val barRight = right - (if (glass) 0f else pctWidth) - resetWidth
        val barH = if (glass) barRow - 3f * density else 6f * density * k.coerceAtLeast(0.8f)
        val track = RectF(barLeft, mid - barH / 2f, barRight.coerceAtLeast(barLeft + 1f), mid + barH / 2f)
        val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = theme.track.toArgb() }
        canvas.drawRoundRect(track, barH / 2f, barH / 2f, trackPaint)
        if (face.note == null) {
            if (row.fraction > 0f) {
                val fill = RectF(track.left, track.top, track.left + track.width() * row.fraction.coerceIn(0f, 1f), track.bottom)
                val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = row.color }
                canvas.drawRoundRect(fill, barH / 2f, barH / 2f, fillPaint)
                if (glass) {
                    // The glossy highlight along the top half of the liquid.
                    val gloss = RectF(fill.left + barH * 0.3f, fill.top + barH * 0.12f, fill.right - barH * 0.3f, fill.top + barH * 0.48f)
                    if (gloss.width() > 1f) canvas.drawRoundRect(gloss, barH / 4f, barH / 4f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x66FFFFFF })
                }
            }
            val pct = row.value
            if (glass) {
                // Apple-style capsule in the middle of the bar, holding the figure.
                val pctPaint = paint(9f, if (theme.light) 0xFF0F172A.toInt() else 0xFFF8FAFC.toInt(), true)
                val capW = pctPaint.measureText(pct) + 12f * density * k
                val capH = barH - 2f * density
                val cx = (track.left + track.right) / 2f
                if (track.width() > capW + 4f * density) {
                    val cap = RectF(cx - capW / 2f, mid - capH / 2f, cx + capW / 2f, mid + capH / 2f)
                    canvas.drawRoundRect(cap, capH / 2f, capH / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (theme.light) 0xDBFFFFFF.toInt() else 0xD10F172A.toInt() })
                    canvas.drawRoundRect(cap, capH / 2f, capH / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        style = Paint.Style.STROKE; strokeWidth = 0.75f * density; color = if (theme.light) 0xF2FFFFFF.toInt() else 0x52FFFFFF
                    })
                    canvas.drawText(pct, cx - pctPaint.measureText(pct) / 2f, baseline(pctPaint, mid), pctPaint)
                }
            } else {
                val pctPaint = paint(10f, ink, true)
                canvas.drawText(pct, right - resetWidth - pctPaint.measureText(pct), baseline(pctPaint, mid), pctPaint)
            }
            if (resetWidth > 0f && row.reset.isNotEmpty()) {
                val resetPaint = paint(9f, muted, false)
                val text = ellipsize(resetPaint, row.reset, resetWidth)
                canvas.drawText(text, right - resetPaint.measureText(text), baseline(resetPaint, mid), resetPaint)
            }
        }
        top += barRow
    }
    return bitmap
}


/** Where the glass face's header (name + buttons) starts from the top, in px. Shared with the button overlay. */
internal fun glassHeaderTop(heightPx: Int, density: Float, rows: Int): Float {
    val s = glassScale(heightPx, density)
    val total = (28f + 3f + 27f * rows + 4f * (rows - 1).coerceAtLeast(0)) * density * s
    return ((heightPx - total) / 2f).coerceAtLeast(0f)
}

internal fun glassScale(heightPx: Int, density: Float): Float = (heightPx / (106f * density)).coerceIn(0.62f, 1.35f)

/**
 * The glass face, drawn like the design file: a big icon, the plan name, two thick bars with the
 * figure in a glass capsule, and the reset time. The buttons are views laid over its top right.
 */
private fun drawGlassFace(context: Context, theme: WidgetTheme, face: MiniFace, canvas: Canvas, w: Int, h: Int, wideReset: Boolean) {
    val d = context.resources.displayMetrics.density
    val fontScale = context.resources.configuration.fontScale.coerceAtLeast(1f)
    val s = glassScale(h, d)
    fun u(v: Float) = v * d * s
    fun paint(size: Float, color: Int, bold: Boolean, medium: Boolean = false) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = u(size) * fontScale.coerceAtMost(1.15f)
        this.color = color
        typeface = if (bold) Typeface.DEFAULT_BOLD else if (medium) Typeface.create("sans-serif-medium", Typeface.NORMAL) else Typeface.DEFAULT
    }
    fun baseline(p: TextPaint, mid: Float) = mid - (p.ascent() + p.descent()) / 2f

    val ink = theme.ink.toArgb()
    val muted = theme.muted.toArgb()
    val pad = 12f * d
    val iconSide = minOf(u(58f), h - 8f * d)
    val iconBitmap = BitmapFactory.decodeResource(context.resources, icon(face.provider))
    canvas.drawBitmap(
        iconBitmap, null,
        RectF(pad, (h - iconSide) / 2f, pad + iconSide, (h + iconSide) / 2f),
        Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG),
    )
    val left = pad + iconSide + u(10f)
    val right = w - pad
    val rows = face.rows
    var top = glassHeaderTop(h, d, rows.size)

    // The plan name; the buttons sit over the right end of this line.
    val headerH = u(28f)
    val titlePaint = paint(18f, ink, true)
    val buttonRoom = u(26f) * 2f + u(10f)
    canvas.drawText(ellipsize(titlePaint, face.title, right - left - buttonRoom), left, baseline(titlePaint, top + headerH / 2f), titlePaint)
    top += headerH + u(3f)

    val labelPaint = paint(15f, ink, true)
    val labelW = u(42f)
    val capPaint = paint(15f, ink, true)
    val timePaint = paint(12f, muted, false, medium = true)
    // The time column is as wide as the longest time shown, the same on every row; with no date
    // anywhere it is narrow and the bars run on to the right.
    val widest = rows.maxOfOrNull { timePaint.measureText(it.reset) } ?: 0f
    val timeW = if (wideReset && widest > 0f) widest + u(8f) else 0f
    val barH = u(25f)
    val rowH = u(27f)
    rows.forEachIndexed { index, row ->
        val mid = top + rowH / 2f
        val lw = labelPaint.measureText(row.label)
        canvas.drawText(row.label, left + (labelW - lw) / 2f, baseline(labelPaint, mid), labelPaint)
        val barLeft = left + labelW + u(6f)
        val barRight = right - timeW
        val track = RectF(barLeft, mid - barH / 2f, barRight.coerceAtLeast(barLeft + 1f), mid + barH / 2f)
        canvas.drawRoundRect(track, barH / 2f, barH / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = theme.track.toArgb() })
        if (row.fraction > 0f) {
            val fill = RectF(track.left, track.top, track.left + track.width() * row.fraction.coerceIn(0f, 1f), track.bottom)
            canvas.drawRoundRect(fill, barH / 2f, barH / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = row.color })
            val gloss = RectF(fill.left + barH * 0.3f, fill.top + barH * 0.1f, fill.right - barH * 0.3f, fill.top + barH * 0.46f)
            if (fill.width() > barH * 1.6f && gloss.width() > 1f) canvas.drawRoundRect(gloss, barH / 4f, barH / 4f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x66FFFFFF })
        }
        val capW = capPaint.measureText(row.value) + u(18f)
        val capH = barH - u(5f)
        val cx = (track.left + track.right) / 2f
        if (track.width() > capW + 4f * d) {
            val cap = RectF(cx - capW / 2f, mid - capH / 2f, cx + capW / 2f, mid + capH / 2f)
            canvas.drawRoundRect(cap, capH / 2f, capH / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (theme.light) 0xDBFFFFFF.toInt() else 0xD10F172A.toInt() })
            canvas.drawRoundRect(cap, capH / 2f, capH / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE; strokeWidth = 0.75f * d; color = if (theme.light) 0xF2FFFFFF.toInt() else 0x52FFFFFF
            })
            canvas.drawText(row.value, cx - capPaint.measureText(row.value) / 2f, baseline(capPaint, mid), capPaint)
        }
        if (timeW > 0f && row.reset.isNotEmpty()) {
            canvas.drawText(ellipsize(timePaint, row.reset, timeW), barRight + u(6f), baseline(timePaint, mid), timePaint)
        }
        top += rowH + u(4f)
    }
}

private fun ellipsize(paint: TextPaint, text: String, maxWidth: Float): String {
    if (paint.measureText(text) <= maxWidth) return text
    var end = text.length
    while (end > 1 && paint.measureText(text, 0, end) + paint.measureText("…") > maxWidth) end--
    return text.substring(0, end) + "…"
}

private val FACE_IDS = intArrayOf(R.id.aiq_face_0, R.id.aiq_face_1, R.id.aiq_face_2)
private val PAUSE_IDS = intArrayOf(R.id.aiq_pause_0, R.id.aiq_pause_1, R.id.aiq_pause_2)
// The glass faces carry their buttons at the top right, in their own boxes.
private val GBOX_IDS = intArrayOf(R.id.aiq_gbox_0, R.id.aiq_gbox_1, R.id.aiq_gbox_2)
private val GPAUSE_IDS = intArrayOf(R.id.aiq_gpause_0, R.id.aiq_gpause_1, R.id.aiq_gpause_2)

private fun flipperLayout(frame: TQuotaFrame): Int = when {
    frame.prefs.miniPaused -> R.layout.aiq_flipper_still
    frame.prefs.rotateMs >= 10_000L -> R.layout.aiq_flipper_10000
    frame.prefs.rotateMs >= 5_000L -> R.layout.aiq_flipper_5000
    frame.prefs.rotateMs >= 3_000L -> R.layout.aiq_flipper_3000
    else -> R.layout.aiq_flipper_2500
}

/** Room kept at the right edge for the pause and refresh buttons, in dp. */
private const val BUTTONS_DP = 74f

/** Whether a face has room for the reset time beside its bars. */
internal fun miniFaceWideReset(widthDp: Float, fontScale: Float): Boolean =
    widthDp - BUTTONS_DP >= 270f * fontScale.coerceAtLeast(1f)

/**
 * The flipper starting on [startIndex]; the launcher then turns a page every few seconds by
 * itself. Tapping a face shows the next one; the button on a face pauses or resumes on it.
 */
internal fun miniFlipperViews(context: Context, frame: TQuotaFrame, widthPx: Int, heightPx: Int, startIndex: Int, wideReset: Boolean): RemoteViews {
    val views = RemoteViews(context.packageName, flipperLayout(frame))
    val theme = frame.prefs.theme
    miniFaces(context, frame).forEachIndexed { index, face ->
        if (index >= FACE_IDS.size) return@forEachIndexed
        views.setImageViewBitmap(FACE_IDS[index], drawMiniFace(context, theme, face, widthPx, heightPx, wideReset))
        views.setContentDescription(
            FACE_IDS[index],
            face.title + " " + face.rows.joinToString(" ") { it.label + " " + it.value },
        )
        views.setOnClickPendingIntent(FACE_IDS[index], flipIntent(context, MiniFlipReceiver.ACTION_NEXT, index))
        views.setTextViewText(PAUSE_IDS[index], if (frame.prefs.miniPaused) "▶" else "❚❚")
        views.setTextColor(PAUSE_IDS[index], theme.ink.toArgb())
        views.setOnClickPendingIntent(PAUSE_IDS[index], flipIntent(context, MiniFlipReceiver.ACTION_PAUSE, index))
        // Glass: the pause button leaves the middle and joins the refresh button at the top right.
        val glassFace = theme.glass && face.rows.isNotEmpty() && face.note == null
        views.setViewVisibility(PAUSE_IDS[index], if (glassFace) View.GONE else View.VISIBLE)
        views.setViewVisibility(GBOX_IDS[index], if (glassFace) View.VISIBLE else View.GONE)
        views.setTextViewText(GPAUSE_IDS[index], if (frame.prefs.miniPaused) "▶" else "❚❚")
        views.setTextColor(GPAUSE_IDS[index], theme.ink.toArgb())
        views.setOnClickPendingIntent(GPAUSE_IDS[index], flipIntent(context, MiniFlipReceiver.ACTION_PAUSE, index))
        if (glassFace) {
            val d = context.resources.displayMetrics.density
            val top = glassHeaderTop(heightPx, d, face.rows.size) + (28f * d * glassScale(heightPx, d) - 26f * d) / 2f
            views.setViewPadding(GBOX_IDS[index], 0, top.toInt().coerceAtLeast(0), (12f * d + 26f * d + 6f * d).toInt(), 0)
        }
    }
    val glassRefresh = theme.glass
    views.setViewVisibility(R.id.aiq_refresh, if (glassRefresh) View.GONE else View.VISIBLE)
    views.setViewVisibility(R.id.aiq_grefresh_box, if (glassRefresh) View.VISIBLE else View.GONE)
    if (glassRefresh) {
        val d = context.resources.displayMetrics.density
        val rows = miniFaces(context, frame).maxOfOrNull { it.rows.size.coerceAtLeast(1) } ?: 2
        val top = glassHeaderTop(heightPx, d, rows) + (28f * d * glassScale(heightPx, d) - 26f * d) / 2f
        views.setViewPadding(R.id.aiq_grefresh_box, 0, top.toInt().coerceAtLeast(0), (12f * d).toInt(), 0)
    }
    views.setInt(R.id.aiq_refresh, "setColorFilter", theme.ink.toArgb())
    views.setInt(R.id.aiq_grefresh, "setColorFilter", theme.ink.toArgb())
    views.setOnClickPendingIntent(R.id.aiq_refresh, flipIntent(context, MiniFlipReceiver.ACTION_REFRESH, 0))
    views.setOnClickPendingIntent(R.id.aiq_grefresh, flipIntent(context, MiniFlipReceiver.ACTION_REFRESH, 0))
    views.setDisplayedChild(R.id.aiq_flipper, startIndex.coerceIn(0, FACE_IDS.size - 1))
    return views
}

private fun flipIntent(context: Context, action: String, face: Int): PendingIntent {
    val intent = Intent(context, MiniFlipReceiver::class.java)
        .setAction(action)
        .putExtra(MiniFlipReceiver.EXTRA_FACE, face)
    // One request code per button, or the system would hand every face the same intent.
    val code = when (action) {
        MiniFlipReceiver.ACTION_NEXT -> face
        MiniFlipReceiver.ACTION_PAUSE -> 10 + face
        else -> 20
    }
    return PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
}

/**
 * The taps on the rotating one-row widget. They arrive as broadcasts because the faces are plain
 * RemoteViews inside the launcher, not Glance nodes. The face that was tapped is the one on screen,
 * which is how "next" and "pause here" know where they are.
 */
class MiniFlipReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext
        val face = intent.getIntExtra(EXTRA_FACE, 0)
        val pending = goAsync()
        scope.launch {
            try {
                val store = AiQuotaPrefs(app)
                val now = System.currentTimeMillis()
                when (intent.action) {
                    ACTION_NEXT -> store.miniNextFrom(face, now)
                    ACTION_PAUSE -> store.miniTogglePauseOn(face, now)
                    ACTION_REFRESH -> {
                        store.markRefreshRequested(now)
                        TQuotaWidget().updateAll(app)
                        SyncWorker.syncNow(app)
                        return@launch
                    }
                }
                TQuotaWidget().updateAll(app)
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_NEXT = "app.aiquota.widget.MINI_NEXT"
        const val ACTION_PAUSE = "app.aiquota.widget.MINI_PAUSE"
        const val ACTION_REFRESH = "app.aiquota.widget.MINI_REFRESH"
        const val EXTRA_FACE = "face"
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    }
}
