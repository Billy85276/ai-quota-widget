package com.usagelimits.aiquota

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.ExperimentalGlanceRemoteViewsApi
import androidx.glance.appwidget.GlanceRemoteViews
import androidx.test.core.app.ApplicationProvider
import com.usagelimits.core.database.AccountUsage
import com.usagelimits.core.model.PercentDisplay
import com.usagelimits.core.model.ProviderAccount
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.model.SnapshotStatus
import com.usagelimits.core.model.UsageScope
import com.usagelimits.core.model.UsageSnapshot
import com.usagelimits.core.model.UsageWindow
import com.usagelimits.core.model.WindowCategory
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.roundToInt

/**
 * Renders the T-shaped widget the way a launcher would, at the sizes it can be given, checks that
 * no text is cut off, and writes a picture of each when -PcaptureDir is set.
 */
@OptIn(ExperimentalGlanceRemoteViewsApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "zh-rTW-w384dp-h832dp-xxhdpi")
class TQuotaRenderTest {
    private val now = 1_795_876_800_000L

    private fun account(id: String, provider: ProviderId, name: String, plan: String?) = ProviderAccount(
        localId = id, provider = provider, externalAccountId = id, email = null, displayName = name,
        plan = plan, credentialReference = id, createdAt = 0, lastSuccessfulSync = now,
    )

    private fun window(
        category: WindowCategory, used: Double, hours: Long, group: String? = null,
        scope: UsageScope = UsageScope.GLOBAL,
    ) = UsageWindow(
        id = "$category-$group", label = category.name, category = category, usedPercent = used,
        periodSeconds = null, resetAt = now + hours * 3_600_000, exhausted = false, group = group, scope = scope,
    )

    private fun usage(account: ProviderAccount, vararg windows: UsageWindow) =
        AccountUsage(account, UsageSnapshot(account.localId, now, SnapshotStatus.OK, windows.toList()))

    private val sample = listOf(
        usage(
            account("c", ProviderId.CLAUDE, "claude", "Max"),
            window(WindowCategory.FIVE_HOUR, 7.0, 3), window(WindowCategory.WEEKLY, 52.0, 22),
        ),
        usage(
            account("x1", ProviderId.CODEX, "main@example.com", "Plus"),
            window(WindowCategory.FIVE_HOUR, 37.0, 2), window(WindowCategory.WEEKLY, 76.0, 5),
        ),
        usage(
            account("x2", ProviderId.CODEX, "backup@example.com", "Plus"),
            window(WindowCategory.FIVE_HOUR, 15.0, 4), window(WindowCategory.WEEKLY, 96.0, 90),
        ),
        usage(
            account("g", ProviderId.ANTIGRAVITY, "gemini", null),
            window(WindowCategory.WEEKLY, 1.0, 160, "Gemini Models", UsageScope.MODEL),
        ),
    )

    private fun frame(
        theme: WidgetTheme, expanded: Set<String> = emptySet(), data: List<AccountUsage> = sample, labelSize: Int = 1,
        layout: LayoutMode = LayoutMode.CLASSIC, miniScope: MiniScope = MiniScope.ALL, miniBars: MiniBars = MiniBars.BOTH,
        miniIndex: Int = 0,
    ) =
        TQuotaFrame(
            board = QuotaBoardBuilder.build(data, emptyMap(), now, 3_600_000),
            prefs = WidgetPrefs(
                theme = theme, expanded = expanded, labelSize = labelSize, layout = layout,
                miniScope = miniScope, miniBars = miniBars, miniIndex = miniIndex,
            ),
            mode = PercentDisplay.USED,
            nowMs = now,
        )

    private fun render(name: String, width: Int, height: Int, frame: TQuotaFrame) = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val result = GlanceRemoteViews().compose(context, DpSize(width.dp, height.dp)) { TQuotaContent(frame) }
        val host = FrameLayout(context)
        val view = result.remoteViews.apply(context, host)
        val density = context.resources.displayMetrics.density
        val w = (width * density).roundToInt()
        val h = (height * density).roundToInt()
        view.measure(
            View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY),
        )
        view.layout(0, 0, w, h)
        System.getProperty("capture.dir")?.let { directory ->
            val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            canvas.drawColor(0xFF4B5563.toInt())
            view.draw(canvas)
            File(directory).mkdirs()
            File(directory, "aiq-$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
        assertNothingCut(name, view as ViewGroup)
    }

    private fun assertNothingCut(name: String, root: ViewGroup) {
        val cut = mutableListOf<String>()
        fun visit(view: View) {
            if (view.visibility != View.VISIBLE) return
            if (view is TextView && view.text.isNotEmpty()) {
                val bounds = Rect(0, 0, view.width, view.height)
                root.offsetDescendantRectToMyCoords(view, bounds)
                val needed = (view.layout?.height ?: 0) + view.compoundPaddingTop + view.compoundPaddingBottom
                // Cut by the tile, squeezed below its own line height, or pushed out of a card.
                var overflow = false
                var child: View = view
                while (child !== root) {
                    val parent = child.parent as ViewGroup
                    if (child.bottom > parent.height + 2 || child.right > parent.width + 2) overflow = true
                    child = parent
                }
                if (bounds.bottom > root.height || bounds.right > root.width || view.width == 0 ||
                    view.height + 2 < needed || overflow
                ) {
                    cut += "'${view.text}' at $bounds needs $needed px, has ${view.height} (widget ${root.height})"
                }
            }
            if (view is ViewGroup) (0 until view.childCount).forEach { visit(view.getChildAt(it)) }
        }
        visit(root)
        assertTrue("$name cuts text:\n${cut.joinToString("\n")}", cut.isEmpty())
    }

    @Test fun `standard tile 4x3`() = render("4x3-aurora", 360, 270, frame(WidgetTheme.AURORA))

    @Test fun `light theme`() = render("4x3-arctic", 360, 270, frame(WidgetTheme.ARCTIC))

    @Test fun `tall tile with other accounts open`() =
        render("4x4-expanded", 360, 380, frame(WidgetTheme.CYBER, expanded = setOf("codex")))

    @Test fun `short tile 4x2`() = render("4x2-obsidian", 360, 180, frame(WidgetTheme.OBSIDIAN))

    @Test fun `smallest tile`() = render("4x1-mint", 320, 112, frame(WidgetTheme.MINT))

    @Test fun `narrow tile`() = render("narrow-slate", 260, 250, frame(WidgetTheme.SLATE))

    @Test fun `every height where the layout changes keeps its text whole`() {
        listOf(112, 140, 165, 166, 190, 175, 176, 247, 248, 260, 285, 286, 300).forEach { height ->
            render("edge-$height", 360, height, frame(WidgetTheme.AURORA))
        }
    }

    @Test fun `glass themes keep the figure inside its capsule at every height`() {
        WidgetTheme.entries.filter { it.glass }.forEach { theme ->
            listOf(112, 140, 180, 270, 380).forEach { height ->
                render("glass-${theme.id}-$height", 360, height, frame(theme))
            }
        }
    }

    @Test fun `glass one-row widget is one pane with the design layout at every height`() {
        WidgetTheme.entries.filter { it.glass }.forEach { theme ->
            listOf(48, 62, 84, 106, 130).forEach { height ->
                listOf(MiniScope.CLAUDE, MiniScope.ROTATE).forEach { scope ->
                    MiniBars.entries.forEach { bars ->
                        render("glass-row-${theme.id}-$height-${scope.id}-${bars.id}", 360, height,
                            frame(theme, layout = LayoutMode.TILES, miniScope = scope, miniBars = bars))
                    }
                }
            }
        }
    }

    @Test fun `larger system fonts step down instead of cutting`() {
        RuntimeEnvironment.setFontScale(1.3f)
        listOf(112, 180, 215, 217, 250, 292, 300, 341, 380).forEach { height ->
            render("font130-$height", 360, height, frame(WidgetTheme.SAKURA))
        }
    }

    @Test fun `unfolded accounts fit at the heights that offer them`() {
        listOf(266, 300, 330, 420).forEach { height ->
            render("open-$height", 360, height, frame(WidgetTheme.EMERALD, expanded = setOf("codex", "antigravity")))
        }
    }

    @Test fun `large labels keep their text whole at every layout step`() {
        listOf(120, 190, 250, 300, 360).forEach { height ->
            render("labels-large-$height", 360, height, frame(WidgetTheme.ARCTIC, labelSize = 2))
        }
    }

    /** A failed read, a signed-out account and one the service reports nothing for. */
    private val nothingToMeasure = listOf(
        AccountUsage(
            account("c", ProviderId.CLAUDE, "claude", "Max"),
            UsageSnapshot("c", now, SnapshotStatus.FAILED, listOf(window(WindowCategory.FIVE_HOUR, 7.0, 3)), errorMessage = "No network connection"),
        ),
        AccountUsage(
            account("x1", ProviderId.CODEX, "main@example.com", "Plus"),
            UsageSnapshot(
                "x1", now, SnapshotStatus.FAILED, emptyList(), errorMessage = "Sign-in expired",
                connectionStatus = com.usagelimits.core.model.ConnectionStatus.RECONNECT_REQUIRED,
            ),
        ),
        AccountUsage(account("g", ProviderId.ANTIGRAVITY, "gemini", null), UsageSnapshot("g", now, SnapshotStatus.OK, emptyList())),
    )

    @Test fun `accounts with nothing to measure show a state and a reason, never figures`() {
        listOf(112, 180, 270, 380).forEach { height ->
            render("nodata-$height", 360, height, frame(WidgetTheme.AURORA, data = nothingToMeasure))
        }
        render("nodata-narrow", 260, 250, frame(WidgetTheme.ARCTIC, data = nothingToMeasure))
        val board = QuotaBoardBuilder.build(nothingToMeasure, emptyMap(), now, 3_600_000)
        assertEquals(NoData.FAILED, board.column(ProviderId.CLAUDE).primary!!.noData)
        assertEquals(NoData.SIGNED_OUT, board.column(ProviderId.CODEX).primary!!.noData)
        assertEquals(NoData.MISSING, board.column(ProviderId.ANTIGRAVITY).primary!!.noData)
    }

    @Test fun `nothing signed in yet`() = render("empty", 360, 270, frame(WidgetTheme.EMERALD, data = emptyList()))

    // The default look: three equal tiles.
    private fun tiles(theme: WidgetTheme, data: List<AccountUsage> = sample, labelSize: Int = 1) =
        frame(theme, data = data, labelSize = labelSize, layout = LayoutMode.TILES)

    @Test fun `tiles at every height where the layout changes keep their text whole`() {
        listOf(100, 112, 139, 140, 150, 173, 174, 190, 205, 230, 260, 300, 380).forEach { height ->
            render("tiles-$height", 360, height, tiles(WidgetTheme.AURORA))
        }
    }

    @Test fun `tiles in a light theme and with large labels`() {
        render("tiles-arctic", 360, 200, tiles(WidgetTheme.ARCTIC))
        listOf(120, 190, 300).forEach { render("tiles-labels-large-$it", 360, it, tiles(WidgetTheme.ARCTIC, labelSize = 2)) }
    }

    @Test fun `tiles step down with larger system fonts`() {
        RuntimeEnvironment.setFontScale(1.3f)
        listOf(112, 180, 230, 300, 380).forEach { height -> render("tiles-font130-$height", 360, height, tiles(WidgetTheme.SAKURA)) }
    }

    @Test fun `tiles with nothing to measure and nothing signed in`() {
        listOf(112, 180, 270).forEach { render("tiles-nodata-$it", 360, it, tiles(WidgetTheme.AURORA, nothingToMeasure)) }
        render("tiles-empty", 360, 270, tiles(WidgetTheme.EMERALD, emptyList()))
        render("tiles-narrow", 260, 250, tiles(WidgetTheme.SLATE))
    }

    @Test fun `one-row widget in every scope and bar choice`() {
        MiniScope.entries.forEach { scope ->
            MiniBars.entries.forEach { bars ->
                render(
                    "mini-${scope.id}-${bars.id}", 360, 100,
                    frame(WidgetTheme.MINT, layout = LayoutMode.TILES, miniScope = scope, miniBars = bars, miniIndex = 1),
                )
            }
        }
        render("mini-rotate-nodata", 360, 100, frame(WidgetTheme.AURORA, data = nothingToMeasure, layout = LayoutMode.TILES, miniScope = MiniScope.ROTATE))
    }

    /** The rotating widget draws its faces itself, so the text-cut check cannot see them: draw each one and look. */
    @Test fun `rotating faces are drawn at every height a one-row widget can have`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val density = context.resources.displayMetrics.density
        listOf(MiniBars.BOTH, MiniBars.FIVE, MiniBars.WEEK).forEach { bars ->
            listOf(sample to "ok", nothingToMeasure to "nodata", emptyList<AccountUsage>() to "empty").forEach { (data, kind) ->
                val f = frame(WidgetTheme.MINT, data = data, layout = LayoutMode.TILES, miniScope = MiniScope.ROTATE, miniBars = bars)
                listOf(40, 56, 84, 112).forEach { height ->
                    miniFaces(context, f).forEachIndexed { index, face ->
                        val width = (344 * density).roundToInt()
                        val bitmap = drawMiniFace(context, f.prefs.theme, face, width, (height * density).roundToInt(), miniFaceWideReset(344f, 1f))
                        assertEquals(width, bitmap.width)
                        System.getProperty("capture.dir")?.let { directory ->
                            val out = Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888)
                            Canvas(out).apply { drawColor(0xFF4B5563.toInt()); drawBitmap(bitmap, 0f, 0f, null) }
                            File(directory).mkdirs()
                            File(directory, "aiq-face-$kind-${bars.id}-$height-$index.png").outputStream().use { out.compress(Bitmap.CompressFormat.PNG, 100, it) }
                        }
                    }
                }
            }
        }
    }

    @Test fun `one row can be as short as one launcher cell`() {
        // Every size is tried and every failure is reported together, so one run shows them all.
        val failures = mutableListOf<String>()
        listOf(40, 48, 56, 64, 70, 72, 80, 83, 84, 100, 139).forEach { height ->
            MiniScope.entries.forEach { scope ->
                MiniBars.entries.forEach { bars ->
                    try {
                        render("one-row-$height-${scope.id}-${bars.id}", 340, height, frame(WidgetTheme.OBSIDIAN, layout = LayoutMode.TILES, miniScope = scope, miniBars = bars))
                    } catch (e: AssertionError) {
                        failures += "$height/${scope.id}/${bars.id}: ${e.message}"
                    }
                }
            }
        }
        assertTrue("one-row widgets cut text:" + "\n" + failures.joinToString("\n"), failures.isEmpty())
    }
}
