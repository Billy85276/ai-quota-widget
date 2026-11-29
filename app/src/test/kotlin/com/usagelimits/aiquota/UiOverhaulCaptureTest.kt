package com.usagelimits.aiquota

import android.graphics.Bitmap
import android.graphics.Canvas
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
import androidx.compose.ui.test.onAllNodes
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.navigation.NavHostController
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.usagelimits.core.database.AccountUsage
import com.usagelimits.core.model.ConnectionStatus
import com.usagelimits.core.model.PercentDisplay
import com.usagelimits.core.model.ProviderAccount
import com.usagelimits.core.model.ProviderId
import com.usagelimits.core.model.SnapshotStatus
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
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.ZoneId

/**
 * The redesigned screens drawn in Traditional Chinese with synthetic accounts, each saved as a
 * PNG when `-PcaptureDir` is given. A view rendered in a test, not a phone: it shows layout and
 * wording, not how the screens move. Animations are off here so every picture is the settled state.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rTW-w393dp-h852dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
open class UiOverhaulCaptureTest {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    /** Appended to every picture's name, so the narrow-phone run does not overwrite this one. */
    protected open val suffix: String = ""

    private val captureDir = System.getProperty("capture.dir")?.takeIf { it.isNotBlank() }?.let(::File)
    private val now = 1_757_000_000_000L
    private val hour = 3_600_000L
    private val utc = ZoneId.of("Etc/UTC")

    private fun account(id: String, provider: ProviderId, name: String, plan: String?) = ProviderAccount(
        localId = id, provider = provider, externalAccountId = "ext-$id", email = "$id@example.invalid",
        displayName = name, plan = plan, credentialReference = "ref-$id", createdAt = 0L, lastSuccessfulSync = now,
    )

    private fun window(id: String, label: String, category: WindowCategory, used: Double?, period: Long, resetIn: Long) =
        UsageWindow(id, label, category, used, period, now + resetIn, used == 100.0)

    private val claude = AccountUsage(
        account("claude-work", ProviderId.CLAUDE, "Work", "Max 5x"),
        UsageSnapshot("claude-work", now - 4 * 60_000, SnapshotStatus.OK, windows = listOf(
            window("5h", "5h limit", WindowCategory.FIVE_HOUR, 34.0, 18_000, 2 * hour + 12 * 60_000),
            window("week", "Weekly", WindowCategory.WEEKLY, 71.0, 604_800, 3 * 24 * hour),
        )),
    )
    private val codexFailed = AccountUsage(
        account("codex-home", ProviderId.CODEX, "Home", "Plus"),
        UsageSnapshot("codex-home", now - 9 * 60_000, SnapshotStatus.FAILED, windows = listOf(
            window("5h", "5h limit", WindowCategory.FIVE_HOUR, 20.0, 18_000, 5 * hour),
        ), errorMessage = "No network connection"),
    )
    private val antigravitySignedOut = AccountUsage(
        account("ag-home", ProviderId.ANTIGRAVITY, "Home", "Pro"),
        UsageSnapshot("ag-home", now - 30 * hour, SnapshotStatus.FAILED, windows = emptyList(),
            errorMessage = "Sign-in expired", connectionStatus = ConnectionStatus.RECONNECT_REQUIRED),
    )

    private lateinit var nav: NavHostController
    private var theme by mutableStateOf(AppTheme.PURE_BLACK)
    private var accounts by mutableStateOf(listOf(claude, codexFailed, antigravitySignedOut))
    private var loadedAccounts by mutableStateOf(true)

    private fun state() = UsageUiState(accounts = accounts, settings = AppSettings(), loaded = loadedAccounts)

    private fun save(name: String) {
        val dir = captureDir ?: return
        compose.waitForIdle()
        val root = compose.activity.window.decorView
        val bitmap = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        try {
            root.draw(Canvas(bitmap))
            dir.mkdirs()
            File(dir, "ui-overhaul-$name$suffix.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        } finally {
            bitmap.recycle()
        }
    }

    private fun go(route: String) {
        compose.runOnIdle { nav.navigate(route) }
        compose.waitForIdle()
    }

    @Test
    fun `the redesigned screens draw in Traditional Chinese`() {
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
                            composable("capture-detail") {
                                SubPageColumn("總覽", "帳號詳情", onBack = {}) {
                                    AccountDetailScreen(
                                        usage = claude, nowMs = now, staleAfterMs = state().staleAfterMs,
                                        percentDisplay = PercentDisplay.LEFT, resetInFlight = false,
                                        supportsResetCredits = false, onRefresh = {}, onConsumeResetCredit = {},
                                        onRemove = {}, notificationsEnabled = true, onNotificationsChange = {},
                                    )
                                }
                            }
                            composable("capture-detail-nodata") {
                                SubPageColumn("總覽", "帳號詳情", onBack = {}) {
                                    AccountDetailScreen(
                                        usage = codexFailed, nowMs = now, staleAfterMs = state().staleAfterMs,
                                        percentDisplay = PercentDisplay.LEFT, resetInFlight = false,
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

        // Overview with one healthy account and two that have nothing to measure.
        compose.onNodeWithText("讀取失敗").assertIsDisplayed()
        save("overview-nodata")

        // Overview with data only.
        compose.runOnIdle { accounts = listOf(claude) }
        compose.waitForIdle()
        save("overview-data")

        // Light theme, same screen.
        compose.runOnIdle { theme = AppTheme.LIGHT_PAPER }
        compose.waitForIdle()
        save("overview-light")
        compose.runOnIdle { theme = AppTheme.PURE_BLACK }

        // The empty state.
        compose.runOnIdle { accounts = emptyList() }
        compose.waitForIdle()
        save("overview-empty")
        compose.runOnIdle { accounts = listOf(claude, codexFailed, antigravitySignedOut) }

        go(Destination.Settings.route)
        save("settings")

        go("capture-add")
        compose.onNodeWithText("新增帳號").assertIsDisplayed()
        save("add-account")

        go("capture-detail")
        save("account-detail")

        go("capture-detail-nodata")
        compose.onNodeWithText("讀取失敗").assertIsDisplayed()
        // The empty bars carry no figure: nothing on this screen reads as a percentage.
        compose.onAllNodes(hasText("%", substring = true)).assertCountEquals(0)
        save("account-detail-nodata")
    }
}

/** The same screens on a 360dp-wide phone, the narrowest common width: no long word breaks, no overlap. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rTW-w360dp-h740dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class UiOverhaulNarrowCaptureTest : UiOverhaulCaptureTest() {
    override val suffix: String = "-360"
}
