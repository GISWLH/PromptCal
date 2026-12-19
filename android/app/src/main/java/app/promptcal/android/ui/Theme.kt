package app.promptcal.android.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import app.promptcal.android.R

/** Bundled Instrument Serif font matching the desktop "Line & Layer" display face. */
val InstrumentSerif = FontFamily(
    Font(R.font.instrument_serif_regular, weight = FontWeight.Normal, style = FontStyle.Normal),
    Font(R.font.instrument_serif_italic, weight = FontWeight.Normal, style = FontStyle.Italic),
)

// Fallback constants kept for simple direct references.
val RisoBlue = Color(0xFF2B50FF)
val RisoPink = Color(0xFFFF4F9A)
val RisoYellow = Color(0xFFFFC21A)
val RisoTeal = Color(0xFF00A88F)
val RisoDanger = Color(0xFFE5484D)
val RisoOk = Color(0xFF1F9D6B)

/** Event swatch palette matching desktop editors.ts & agent.ts. */
val EVENT_SWATCHES = listOf(
    "#e03131", // red
    "#f59f00", // amber
    "#4f7cff", // blue
    "#22a06b", // green
    "#e8590c", // orange
    "#d6336c", // pink
    "#ae3ec9", // purple
    "#0c8599", // teal
    "#5c677d", // gray
)

val PALETTE_ORDER = listOf("riso", "bauhaus", "matisse", "pastel", "ink")

data class PaletteSpec(
    val id: String,
    val labelEn: String,
    val labelZh: String,
    val c1: Color,
    val c2: Color,
    val c3: Color,
    val c4: Color,
    val accent: Color,
    val p1: Color,
    val p2: Color,
    val p3: Color,
)

fun paletteSpec(id: String, dark: Boolean): PaletteSpec = when (id) {
    "bauhaus" -> PaletteSpec(
        id = "bauhaus",
        labelEn = "Bauhaus",
        labelZh = "包豪斯",
        c1 = Color(0xFF1F4FB4),
        c2 = Color(0xFFE63A2E),
        c3 = Color(0xFFF4C20D),
        c4 = if (dark) Color(0xFFF1EDE4) else Color(0xFF1A1A1A),
        accent = Color(0xFFE63A2E),
        p1 = Color(0xFF1F4FB4),
        p2 = Color(0xFFF08C00),
        p3 = Color(0xFFE63A2E),
    )
    "matisse" -> PaletteSpec(
        id = "matisse",
        labelEn = "Matisse",
        labelZh = "马蒂斯",
        c1 = Color(0xFF2342B0),
        c2 = Color(0xFFFF6F59),
        c3 = Color(0xFF3BB273),
        c4 = Color(0xFFF2A93B),
        accent = if (dark) Color(0xFF6F86FF) else Color(0xFF2342B0),
        p1 = Color(0xFF2342B0),
        p2 = Color(0xFFF2A93B),
        p3 = Color(0xFFFF6F59),
    )
    "pastel" -> PaletteSpec(
        id = "pastel",
        labelEn = "Pastel",
        labelZh = "粉彩",
        c1 = Color(0xFF6D7CF0),
        c2 = Color(0xFFF49FBC),
        c3 = Color(0xFF9AD4B5),
        c4 = Color(0xFFF6C89F),
        accent = Color(0xFF5B6AE6),
        p1 = Color(0xFF6D7CF0),
        p2 = Color(0xFFE8A35D),
        p3 = Color(0xFFF49FBC),
    )
    "ink" -> PaletteSpec(
        id = "ink",
        labelEn = "Ink & seal",
        labelZh = "水墨朱印",
        c1 = if (dark) Color(0xFFE9E1D3) else Color(0xFF2B2723),
        c2 = Color(0xFFD23C2A),
        c3 = if (dark) Color(0xFF6F675C) else Color(0xFFB9AE9C),
        c4 = Color(0xFF5E7D6B),
        accent = Color(0xFFD23C2A),
        p1 = if (dark) Color(0xFFE9E1D3) else Color(0xFF2B2723),
        p2 = Color(0xFF5E7D6B),
        p3 = Color(0xFFD23C2A),
    )
    else -> PaletteSpec(
        id = "riso",
        labelEn = "Riso",
        labelZh = "孔版印刷",
        c1 = Color(0xFF2B50FF),
        c2 = Color(0xFFFF4F9A),
        c3 = Color(0xFFFFC21A),
        c4 = Color(0xFF00A88F),
        accent = if (dark) Color(0xFF6F8BFF) else Color(0xFF2B50FF),
        p1 = Color(0xFF2B50FF),
        p2 = Color(0xFFF08C00),
        p3 = Color(0xFFFF4F9A),
    )
}

data class PromptCalColors(
    val dark: Boolean,
    val paletteId: String,
    val deskBg: Color,
    val paper: Color,
    val panelSolid: Color,
    val ink: Color,
    val inkLine: Color,
    val text: Color,
    val muted: Color,
    val line: Color,
    val lineStrong: Color,
    val grid: Color,
    val hover: Color,
    val field: Color,
    val onMark: Color,
    val c1: Color,
    val c2: Color,
    val c3: Color,
    val c4: Color,
    val accent: Color,
    val accentSoft: Color,
    val p1: Color,
    val p2: Color,
    val p3: Color,
    val danger: Color,
    val ok: Color,
    val warn: Color,
)

val LocalPromptCalColors = staticCompositionLocalOf {
    buildPromptCalColors(dark = false, palette = "riso")
}

fun buildPromptCalColors(dark: Boolean, palette: String): PromptCalColors {
    val p = paletteSpec(palette, dark)
    return if (dark) {
        PromptCalColors(
            dark = true,
            paletteId = p.id,
            deskBg = Color(0xFF0D0C10),
            paper = Color(0xFF16151B),
            panelSolid = Color(0xFF1F1E25),
            ink = Color(0xFFEFE9DF),
            inkLine = Color(0xB3EFE9DF),
            text = Color(0xFFEFE9DF),
            muted = Color(0x8FEFE9DF),
            line = Color(0x14FFFFFF),
            lineStrong = Color(0x28FFFFFF),
            grid = Color(0x15FFFFFF),
            hover = Color(0x14FFFFFF),
            field = Color(0x10FFFFFF),
            onMark = Color(0xFF16151B),
            c1 = p.c1,
            c2 = p.c2,
            c3 = p.c3,
            c4 = p.c4,
            accent = p.accent,
            accentSoft = p.accent.copy(alpha = 0.18f),
            p1 = p.p1,
            p2 = p.p2,
            p3 = p.p3,
            danger = Color(0xFFFF6B6E),
            ok = Color(0xFF39C9B2),
            warn = Color(0xFFF59F00),
        )
    } else {
        PromptCalColors(
            dark = false,
            paletteId = p.id,
            deskBg = Color(0xFF28283A),
            paper = Color(0xFFF8F3E9),
            panelSolid = Color(0xFFFBF8F1),
            ink = Color(0xFF1D1A17),
            inkLine = Color(0xD11D1A17),
            text = Color(0xFF1D1A17),
            muted = Color(0x8C1D1A17),
            line = Color(0x141D1A17),
            lineStrong = Color(0x2B1D1A17),
            grid = Color(0x1A1D1A17),
            hover = Color(0x0E1D1A17),
            field = Color(0x0A1D1A17),
            onMark = Color(0xFF1D1A17),
            c1 = p.c1,
            c2 = p.c2,
            c3 = p.c3,
            c4 = p.c4,
            accent = p.accent,
            accentSoft = p.accent.copy(alpha = 0.15f),
            p1 = p.p1,
            p2 = p.p2,
            p3 = p.p3,
            danger = Color(0xFFE5484D),
            ok = Color(0xFF1F9D6B),
            warn = Color(0xFFE08B00),
        )
    }
}

object PcTheme {
    val colors: PromptCalColors
        @Composable
        @ReadOnlyComposable
        get() = LocalPromptCalColors.current
}

@Composable
fun PromptCalTheme(
    themeMode: String = "auto",
    palette: String = "riso",
    content: @Composable () -> Unit,
) {
    val dark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val pc = buildPromptCalColors(dark = dark, palette = palette)
    val m3 = if (dark) {
        darkColorScheme(
            primary = pc.accent,
            onPrimary = pc.paper,
            primaryContainer = pc.c1.copy(alpha = 0.22f),
            onPrimaryContainer = pc.text,
            secondary = pc.c4,
            onSecondary = pc.paper,
            tertiary = pc.c2,
            background = pc.paper,
            onBackground = pc.text,
            surface = pc.panelSolid,
            onSurface = pc.text,
            surfaceVariant = pc.field,
            onSurfaceVariant = pc.muted,
            error = pc.danger,
            outline = pc.lineStrong,
        )
    } else {
        lightColorScheme(
            primary = pc.accent,
            onPrimary = Color.White,
            primaryContainer = pc.c3.copy(alpha = 0.45f),
            onPrimaryContainer = pc.ink,
            secondary = pc.c4,
            onSecondary = Color.White,
            tertiary = pc.c2,
            background = pc.paper,
            onBackground = pc.text,
            surface = pc.panelSolid,
            onSurface = pc.text,
            surfaceVariant = pc.field,
            onSurfaceVariant = pc.muted,
            error = pc.danger,
            outline = pc.lineStrong,
        )
    }

    CompositionLocalProvider(LocalPromptCalColors provides pc) {
        MaterialTheme(
            colorScheme = m3,
            content = content,
        )
    }
}

fun parseHexColor(hex: String?, fallback: Color = RisoBlue): Color {
    if (hex.isNullOrBlank()) return fallback
    return try {
        Color(android.graphics.Color.parseColor(hex))
    } catch (_: Exception) {
        fallback
    }
}
