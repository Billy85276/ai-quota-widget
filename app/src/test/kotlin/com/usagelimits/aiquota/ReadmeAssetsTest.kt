package com.usagelimits.aiquota

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.appwidget.ExperimentalGlanceRemoteViewsApi
import androidx.glance.appwidget.GlanceRemoteViews
import androidx.navigation.NavHostController
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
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
import com.usagelimits.core.settings.AppSettings
import com.usagelimits.core.settings.AppTheme
import com.usagelimits.feature.UsageUiState
import com.usagelimits.feature.accounts.AccountDetailScreen
import com.usagelimits.feature.accounts.AddAccountScreen
import com.usagelimits.feature.accounts.AddAccountState
import com.usagelimits.feature.overview.OverviewScreen
import com.usagelimits.feature.settings.SettingsScreen
import com.usagelimits.navigation.Destination
import com.usagelimits.navigation.NavigationShell
import com.usagelimits.ui.NavigationLayout
import com.usagelimits.ui.components.SubPageColumn
import com.usagelimits.ui.theme.LocalMotionEnabled
import com.usagelimits.ui.theme.UsageColors
import com.usagelimits.ui.theme.UsageLimitsTheme
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.ZoneId
import kotlin.math.roundToInt

/**
 * Pictures for the README, drawn from invented accounts only (no real sign-in, every address is
 * `x***@example.com`). Does nothing unless the environment variable README_ASSETS_DIR names a
 * folder, so the ordinary test run never writes files.
 */
private val assetsDir: File? = System.getenv("README_ASSETS_DIR")?.takeIf { it.isNotBlank() }?.let(::File)

/** The widget's ten looks, each in two sizes, plus the "remaining" mode; and themes.json. */
@OptIn(ExperimentalGlanceRemoteViewsApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "zh-rTW-w384dp-h832dp-xxhdpi")
class ReadmeWidgetAssetsTest {
    private val now = 1_795_876_800_000L

    private fun account(id: String, provider: ProviderId, email: String, plan: String) = ProviderAccount(
        localId = id, provider = provider, externalAccountId = "ext-$id", email = email, displayName = null,
        plan = plan, credentialReference = "ref-$id", createdAt = 0, lastSuccessfulSync = now,
    )

    private fun window(
        category: WindowCategory, used: Double, minutes: Long, group: String? = null,
        scope: UsageScope = UsageScope.GLOBAL,
    ) = UsageWindow(
        id = "$category-$group", label = category.name, category = category, usedPercent = used,
        periodSeconds = null, resetAt = now + minutes * 60_000, exhausted = false, group = group, scope = scope,
    )

    private fun usage(account: ProviderAccount, vararg windows: UsageWindow) =
        AccountUsage(account, UsageSnapshot(account.localId, now - 120_000, SnapshotStatus.OK, windows.toList()))

    private val gemini = "Gemini Models"

    /** Claude Max 5x; Codex Plus and Pro; Antigravity Pro and Free. Greens, yellows, oranges and reds. */
    private val sample = listOf(
        usage(
            account("c", ProviderId.CLAUDE, "demo@example.com", "Max 5x"),
            window(WindowCategory.FIVE_HOUR, 18.0, 3 * 60 + 5), window(WindowCategory.WEEKLY, 42.0, 3 * 24 * 60 + 10 * 60),
        ),
        usage(
            account("x1", ProviderId.CODEX, "mia@example.com", "Plus"),
            window(WindowCategory.FIVE_HOUR, 64.0, 100), window(WindowCategory.WEEKLY, 81.0, 4 * 24 * 60),
        ),
        usage(
            account("x2", ProviderId.CODEX, "kai@example.com", "Pro"),
            window(WindowCategory.FIVE_HOUR, 12.0, 4 * 60 + 20), window(WindowCategory.WEEKLY, 97.0, 2 * 24 * 60 + 60),
        ),
        usage(
            account("g1", ProviderId.ANTIGRAVITY, "lin@example.com", "Pro"),
            window(WindowCategory.FIVE_HOUR, 33.0, 2 * 60 + 40, gemini, UsageScope.MODEL),
            window(WindowCategory.WEEKLY, 64.0, 5 * 24 * 60, gemini, UsageScope.MODEL),
        ),
        usage(
            account("g2", ProviderId.ANTIGRAVITY, "sam@example.com", "Free"),
            window(WindowCategory.FIVE_HOUR, 81.0, 55, gemini, UsageScope.MODEL),
            window(WindowCategory.WEEKLY, 97.0, 6 * 24 * 60, gemini, UsageScope.MODEL),
        ),
    )

    private fun frame(theme: WidgetTheme, mode: PercentDisplay, expanded: Set<String>) = TQuotaFrame(
        board = QuotaBoardBuilder.build(sample, emptyMap(), now, 3_600_000),
        prefs = WidgetPrefs(theme = theme, expanded = expanded),
        mode = mode,
        nowMs = now,
    )

    /** Draws on a transparent bitmap: only the rounded card, no wallpaper behind it. */
    private fun render(file: String, width: Int, height: Int, frame: TQuotaFrame) = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val result = GlanceRemoteViews().compose(context, DpSize(width.dp, height.dp)) { TQuotaContent(frame) }
        val view = result.remoteViews.apply(context, FrameLayout(context))
        val density = context.resources.displayMetrics.density
        val w = (width * density).roundToInt()
        val h = (height * density).roundToInt()
        view.measure(
            View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY),
        )
        view.layout(0, 0, w, h)
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bitmap))
        assetsDir!!.mkdirs()
        File(assetsDir, file).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        assertNothingCut(file, view as ViewGroup)
    }

    private fun assertNothingCut(name: String, root: ViewGroup) {
        val cut = mutableListOf<String>()
        fun visit(view: View) {
            if (view.visibility != View.VISIBLE) return
            if (view is TextView && view.text.isNotEmpty()) {
                val bounds = Rect(0, 0, view.width, view.height)
                root.offsetDescendantRectToMyCoords(view, bounds)
                val needed = (view.layout?.height ?: 0) + view.compoundPaddingTop + view.compoundPaddingBottom
                if (bounds.bottom > root.height || bounds.right > root.width || view.width == 0 ||
                    view.height + 2 < needed
                ) {
                    cut += "'${view.text}' at $bounds needs $needed px, has ${view.height}"
                }
            }
            if (view is ViewGroup) (0 until view.childCount).forEach { visit(view.getChildAt(it)) }
        }
        visit(root)
        assertTrue("$name cuts text:\n${cut.joinToString("\n")}", cut.isEmpty())
    }

    @Test
    fun `every widget theme in every size`() {
        assumeTrue("README_ASSETS_DIR is not set", assetsDir != null)
        val context = ApplicationProvider.getApplicationContext<Context>()
        val themes = StringBuilder("[\n")
        WidgetTheme.entries.forEachIndexed { index, theme ->
            val n = "%02d".format(index)
            render("widget-$n-${theme.id}-medium.png", 360, 310, frame(theme, PercentDisplay.USED, emptySet()))
            render(
                "widget-$n-${theme.id}-large.png", 360, 314,
                frame(theme, PercentDisplay.USED, setOf("codex", "antigravity")),
            )
            render("widget-remaining-$n-${theme.id}-medium.png", 360, 310, frame(theme, PercentDisplay.LEFT, emptySet()))
            // The same widget dragged to other heights: it shows less when short and unfolds the other
            // accounts when tall.
            listOf(110, 200, 262, 400, 480).forEach { h ->
                val open = if (h >= 360) setOf("codex", "antigravity") else emptySet()
                render("widget-$n-${theme.id}-h$h.png", 360, h, frame(theme, PercentDisplay.USED, open))
            }
            themes.append(
                "  {\"index\": $index, \"code\": \"${theme.id}\", \"name\": \"${context.getString(theme.nameRes)}\", " +
                    "\"tone\": \"${if (theme.light) "light" else "dark"}\", \"dark\": ${!theme.light}}" +
                    if (index < WidgetTheme.entries.size - 1) ",\n" else "\n",
            )
        }
        themes.append("]\n")
        File(assetsDir, "themes.json").writeText(themes.toString(), Charsets.UTF_8)
    }
}

/** The app's overview, add-account, settings and detail screens, in dark and light. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rTW-w393dp-h932dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
open class ReadmeAppAssetsTest {

    /** Which screens this run saves; the overview needs a taller phone to show all five accounts. */
    protected open val screens: Set<String> = setOf("settings", "add-account", "detail")

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val now = 1_757_000_000_000L
    private val hour = 3_600_000L
    private val utc = ZoneId.of("Etc/UTC")

    private fun account(id: String, provider: ProviderId, email: String, plan: String) = ProviderAccount(
        localId = id, provider = provider, externalAccountId = "ext-$id", email = email,
        displayName = null, plan = plan, credentialReference = "ref-$id", createdAt = 0L, lastSuccessfulSync = now,
    )

    private fun window(
        id: String, label: String, category: WindowCategory, used: Double, period: Long, resetIn: Long,
        group: String? = null, scope: UsageScope = UsageScope.GLOBAL,
    ) = UsageWindow(id, label, category, used, period, now + resetIn, false, group = group, scope = scope)

    private fun usage(account: ProviderAccount, minutesAgo: Long, vararg windows: UsageWindow) =
        AccountUsage(account, UsageSnapshot(account.localId, now - minutesAgo * 60_000, SnapshotStatus.OK, windows.toList()))

    private val gemini = "Gemini Models"
    private val claudeGpt = "Claude and GPT models"

    private val claude = usage(
        account("c", ProviderId.CLAUDE, "demo@example.com", "Max 5x"), 2,
        window("5h", "5h limit", WindowCategory.FIVE_HOUR, 18.0, 18_000, 3 * hour + 5 * 60_000),
        window("week", "Weekly", WindowCategory.WEEKLY, 42.0, 604_800, 3 * 24 * hour + 10 * hour),
    )
    private val accounts = listOf(
        claude,
        usage(
            account("x1", ProviderId.CODEX, "mia@example.com", "Plus"), 3,
            window("5h", "5h limit", WindowCategory.FIVE_HOUR, 64.0, 18_000, 100 * 60_000L),
            window("week", "Weekly", WindowCategory.WEEKLY, 81.0, 604_800, 4 * 24 * hour),
        ),
        usage(
            account("x2", ProviderId.CODEX, "kai@example.com", "Pro"), 3,
            window("5h", "5h limit", WindowCategory.FIVE_HOUR, 12.0, 18_000, 4 * hour + 20 * 60_000),
            window("week", "Weekly", WindowCategory.WEEKLY, 97.0, 604_800, 2 * 24 * hour + hour),
        ),
        usage(
            account("g1", ProviderId.ANTIGRAVITY, "lin@example.com", "Pro"), 4,
            window("5h", "5h limit", WindowCategory.FIVE_HOUR, 33.0, 18_000, 2 * hour + 40 * 60_000, gemini, UsageScope.MODEL),
            window("week", "Weekly", WindowCategory.WEEKLY, 64.0, 604_800, 5 * 24 * hour, gemini, UsageScope.MODEL),
            window("5h-cg", "5h limit", WindowCategory.FIVE_HOUR, 18.0, 18_000, 3 * hour + 30 * 60_000, claudeGpt, UsageScope.MODEL),
            window("week-cg", "Weekly", WindowCategory.WEEKLY, 42.0, 604_800, 4 * 24 * hour, claudeGpt, UsageScope.MODEL),
        ),
        usage(
            account("g2", ProviderId.ANTIGRAVITY, "sam@example.com", "Free"), 4,
            window("5h", "5h limit", WindowCategory.FIVE_HOUR, 81.0, 18_000, 55 * 60_000L, gemini, UsageScope.MODEL),
            window("week", "Weekly", WindowCategory.WEEKLY, 97.0, 604_800, 6 * 24 * hour, gemini, UsageScope.MODEL),
        ),
    )

    private lateinit var nav: NavHostController
    private var theme by mutableStateOf(AppTheme.PURE_BLACK)

    private fun state() = UsageUiState(accounts = accounts, settings = AppSettings(), loaded = true)

    private fun save(name: String, variant: String) {
        val dir = assetsDir ?: return
        compose.waitForIdle()
        val root = compose.activity.window.decorView
        val bitmap = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        try {
            root.draw(Canvas(bitmap))
            dir.mkdirs()
            File(dir, "app-$name-$variant.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        } finally {
            bitmap.recycle()
        }
    }

    private fun go(route: String) {
        compose.runOnIdle { nav.navigate(route) }
        compose.waitForIdle()
    }

    @Test
    fun `app screens in dark and light`() {
        assumeTrue("README_ASSETS_DIR is not set", assetsDir != null)
        compose.setContent {
            UsageLimitsTheme(appTheme = theme, polish = true) {
                CompositionLocalProvider(LocalMotionEnabled provides false) {
                    nav = rememberNavController()
                    Box(Modifier.fillMaxSize().background(UsageColors.Ground)) {
                        NavigationShell(nav, NavigationLayout.BOTTOM_BAR) {
                            composable(Destination.Overview.route) {
                                OverviewScreen(
                                    state = state(), nowMs = now, zone = utc, onRefresh = {}, onAccountClick = {},
                                    onAddAccount = {}, onPercentDisplayChange = {},
                                )
                            }
                            composable(Destination.Settings.route) {
                                SettingsScreen(
                                    state = state(), onSyncIntervalChange = {}, onNotificationPermissionHandled = {},
                                    onNotifyBelow20 = {}, onNotifyBelow10 = {}, onNotifyExhausted = {},
                                    onNotifyResetCredit = {}, onNotifyAuthExpired = {}, onNotifyResetApproaching = {},
                                    onNotifyCreditExpiring = {}, onShowTier = {}, onOverviewLayoutChange = {},
                                    onPercentDisplayChange = {}, onAppThemeChange = {},
                                )
                            }
                            composable("capture-add") {
                                SubPageColumn("總覽", "新增帳號", onBack = {}) {
                                    AddAccountScreen(
                                        state = AddAccountState.PickProvider, providers = AiQuotaFeatures.providers,
                                        onStart = {}, onCancel = {}, onDone = {}, onSubmitApiKey = {},
                                    )
                                }
                            }
                            composable("capture-detail-antigravity") {
                                SubPageColumn("總覽", "帳號詳情", onBack = {}) {
                                    AccountDetailScreen(
                                        usage = accounts[3], nowMs = now, staleAfterMs = state().staleAfterMs,
                                        percentDisplay = PercentDisplay.USED, resetInFlight = false,
                                        supportsResetCredits = false, onRefresh = {}, onConsumeResetCredit = {},
                                        onRemove = {}, notificationsEnabled = true, onNotificationsChange = {},
                                    )
                                }
                            }
                            composable("capture-detail") {
                                SubPageColumn("總覽", "帳號詳情", onBack = {}) {
                                    AccountDetailScreen(
                                        usage = claude, nowMs = now, staleAfterMs = state().staleAfterMs,
                                        percentDisplay = PercentDisplay.USED, resetInFlight = false,
                                        supportsResetCredits = false, onRefresh = {}, onConsumeResetCredit = {},
                                        onRemove = {}, notificationsEnabled = true, onNotificationsChange = {},
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
        compose.waitForIdle()

        listOf("dark" to AppTheme.PURE_BLACK, "light" to AppTheme.LIGHT_PAPER).forEach { (variant, appTheme) ->
            compose.runOnIdle { theme = appTheme }
            compose.waitForIdle()
            go(Destination.Overview.route)
            if ("overview" in screens) save("overview", variant)
            go(Destination.Settings.route)
            if ("settings" in screens) save("settings", variant)
            go("capture-add")
            if ("add-account" in screens) save("add-account", variant)
            go("capture-detail")
            if ("detail" in screens) save("detail", variant)
            go("capture-detail-antigravity")
            if ("detail" in screens) save("detail-antigravity", variant)
        }
    }
}

/** The overview on a tall phone, so every account is on screen at once. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rTW-w393dp-h1120dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ReadmeAppOverviewAssetsTest : ReadmeAppAssetsTest() {
    override val screens: Set<String> = setOf("overview")
}
