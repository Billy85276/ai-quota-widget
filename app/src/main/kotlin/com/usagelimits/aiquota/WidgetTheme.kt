package com.usagelimits.aiquota

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.ui.graphics.Color
import com.usagelimits.R

/** The gradient looks of the widget: five light, five dark, and four translucent Apple-style glass ones. */
enum class WidgetTheme(
    val id: String,
    @StringRes val nameRes: Int,
    @DrawableRes val panel: Int,
    @DrawableRes val card: Int,
    val light: Boolean,
    val ink: Color,
    val muted: Color,
    val track: Color,
    /** The panel's gradient, for the picker in the app. */
    val swatch: List<Color>,
    /** Apple-style glass: translucent panels, and the figure sits in a capsule inside the bar. */
    val glass: Boolean = false,
) {
    GLASS_CLEAR(
        "glass_clear", R.string.aiq_theme_glass_clear, R.drawable.aiq_panel_glass_clear, R.drawable.aiq_card_glass_clear,
        light = true, ink = Color(0xFF0F172A), muted = Color(0xFF334155), track = Color(0x1F0F172A),
        swatch = listOf(Color(0xFFE2ECF8), Color(0xFFB9D3EE)), glass = true,
    ),
    GLASS_FROST(
        "glass_frost", R.string.aiq_theme_glass_frost, R.drawable.aiq_panel_glass_frost, R.drawable.aiq_card_glass_frost,
        light = true, ink = Color(0xFF0F172A), muted = Color(0xFF334155), track = Color(0x240F172A),
        swatch = listOf(Color(0xFFF4F7FB), Color(0xFFD5DEEA)), glass = true,
    ),
    GLASS_OBSIDIAN(
        "glass_obsidian", R.string.aiq_theme_glass_obsidian, R.drawable.aiq_panel_glass_obsidian, R.drawable.aiq_card_glass_obsidian,
        light = false, ink = Color(0xFFF8FAFC), muted = Color(0xFFCBD5E1), track = Color(0x24FFFFFF),
        swatch = listOf(Color(0xFF141A26), Color(0xFF0A0E16)), glass = true,
    ),
    GLASS_PRISM(
        "glass_prism", R.string.aiq_theme_glass_prism, R.drawable.aiq_panel_glass_prism, R.drawable.aiq_card_glass_prism,
        light = true, ink = Color(0xFF0F172A), muted = Color(0xFF334155), track = Color(0x1F0F172A),
        swatch = listOf(Color(0xFF9CC8F2), Color(0xFFD7B3F4), Color(0xFFF6C79A)), glass = true,
    ),
    ARCTIC(
        "arctic", R.string.aiq_theme_arctic, R.drawable.aiq_panel_arctic, R.drawable.aiq_card_arctic,
        light = true, ink = Color(0xFF0F172A), muted = Color(0xFF475569), track = Color(0x1F0F172A),
        swatch = listOf(Color(0xFFF0F9FF), Color(0xFFBAE6FD)),
    ),
    SAKURA(
        "sakura", R.string.aiq_theme_sakura, R.drawable.aiq_panel_sakura, R.drawable.aiq_card_sakura,
        light = true, ink = Color(0xFF1F1216), muted = Color(0xFF6B4C55), track = Color(0x1F1F1216),
        swatch = listOf(Color(0xFFFFF1F2), Color(0xFFFED7AA)),
    ),
    MINT(
        "mint", R.string.aiq_theme_mint, R.drawable.aiq_panel_mint, R.drawable.aiq_card_mint,
        light = true, ink = Color(0xFF06281E), muted = Color(0xFF3B6356), track = Color(0x1F06281E),
        swatch = listOf(Color(0xFFECFDF5), Color(0xFFD9F99D)),
    ),
    LAVENDER(
        "lavender", R.string.aiq_theme_lavender, R.drawable.aiq_panel_lavender, R.drawable.aiq_card_lavender,
        light = true, ink = Color(0xFF1E1B4B), muted = Color(0xFF5B5582), track = Color(0x1F1E1B4B),
        swatch = listOf(Color(0xFFF5F3FF), Color(0xFFFCE7F3)),
    ),
    AMBER(
        "amber", R.string.aiq_theme_amber, R.drawable.aiq_panel_amber, R.drawable.aiq_card_amber,
        light = true, ink = Color(0xFF1C1917), muted = Color(0xFF57534E), track = Color(0x1F1C1917),
        swatch = listOf(Color(0xFFFFFBEB), Color(0xFFE0E7FF)),
    ),
    AURORA(
        "aurora", R.string.aiq_theme_aurora, R.drawable.aiq_panel_aurora, R.drawable.aiq_card_aurora,
        light = false, ink = Color(0xFFF8FAFC), muted = Color(0xFFA3B3C9), track = Color(0x24FFFFFF),
        swatch = listOf(Color(0xFF0F172A), Color(0xFF1E3A8A), Color(0xFF064E3B)),
    ),
    CYBER(
        "cyber", R.string.aiq_theme_cyber, R.drawable.aiq_panel_cyber, R.drawable.aiq_card_cyber,
        light = false, ink = Color(0xFFFDF4FF), muted = Color(0xFFCBD5E1), track = Color(0x26FFFFFF),
        swatch = listOf(Color(0xFF181438), Color(0xFF581C87), Color(0xFF831843)),
    ),
    OBSIDIAN(
        "obsidian", R.string.aiq_theme_obsidian, R.drawable.aiq_panel_obsidian, R.drawable.aiq_card_obsidian,
        light = false, ink = Color(0xFFFAFAF9), muted = Color(0xFFB7B0AA), track = Color(0x24FFFFFF),
        swatch = listOf(Color(0xFF18181B), Color(0xFF7C2D12)),
    ),
    EMERALD(
        "emerald", R.string.aiq_theme_emerald, R.drawable.aiq_panel_emerald, R.drawable.aiq_card_emerald,
        light = false, ink = Color(0xFFECFDF5), muted = Color(0xFF99F6E4), track = Color(0x26FFFFFF),
        swatch = listOf(Color(0xFF022C22), Color(0xFF0F766E)),
    ),
    SLATE(
        "slate", R.string.aiq_theme_slate, R.drawable.aiq_panel_slate, R.drawable.aiq_card_slate,
        light = false, ink = Color(0xFFF8FAFC), muted = Color(0xFFA3B3C9), track = Color(0x24FFFFFF),
        swatch = listOf(Color(0xFF111827), Color(0xFF334155)),
    ),
    ;

    companion object {
        val DEFAULT = GLASS_CLEAR

        fun fromId(id: String?): WidgetTheme = entries.firstOrNull { it.id == id } ?: DEFAULT
    }
}
