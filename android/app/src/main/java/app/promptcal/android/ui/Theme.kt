package app.promptcal.android.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// PromptCal "Riso Paper" palette matching the desktop app.
val RisoPaper = Color(0xFFFBF9F5)
val RisoSurface = Color(0xFFFFFFFF)
val RisoSurfaceAlt = Color(0xFFF3EFE6)
val RisoInk = Color(0xFF1E1D1B)
val RisoMuted = Color(0xFF6B655D)
val RisoBlue = Color(0xFF2B50FF)
val RisoPink = Color(0xFFFF4F9A)
val RisoYellow = Color(0xFFFFC21A)
val RisoTeal = Color(0xFF00A88F)
val RisoDanger = Color(0xFFD93829)

val RisoDarkBg = Color(0xFF161513)
val RisoDarkSurface = Color(0xFF201E1B)
val RisoDarkSurfaceAlt = Color(0xFF2A2723)
val RisoDarkInk = Color(0xFFF3EFE7)
val RisoDarkMuted = Color(0xFFA29B90)
val RisoDarkBlue = Color(0xFF7B96FF)

private val LightColors = lightColorScheme(
    primary = RisoBlue,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE5EAFF),
    onPrimaryContainer = Color(0xFF13267F),
    secondary = RisoTeal,
    onSecondary = Color.White,
    tertiary = RisoPink,
    background = RisoPaper,
    onBackground = RisoInk,
    surface = RisoSurface,
    onSurface = RisoInk,
    surfaceVariant = RisoSurfaceAlt,
    onSurfaceVariant = RisoMuted,
    error = RisoDanger,
    outline = Color(0xFFDDD6C9),
)

private val DarkColors = darkColorScheme(
    primary = RisoDarkBlue,
    onPrimary = Color(0xFF0B143D),
    primaryContainer = Color(0xFF23326E),
    onPrimaryContainer = Color(0xFFE5EAFF),
    secondary = Color(0xFF39C9B2),
    onSecondary = Color(0xFF002B24),
    tertiary = Color(0xFFFF7DB4),
    background = RisoDarkBg,
    onBackground = RisoDarkInk,
    surface = RisoDarkSurface,
    onSurface = RisoDarkInk,
    surfaceVariant = RisoDarkSurfaceAlt,
    onSurfaceVariant = RisoDarkMuted,
    error = Color(0xFFFF6B5E),
    outline = Color(0xFF38342E),
)

@Composable
fun PromptCalTheme(themeMode: String = "auto", content: @Composable () -> Unit) {
    val dark = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    MaterialTheme(
        colorScheme = if (dark) DarkColors else LightColors,
        content = content,
    )
}

fun parseHexColor(hex: String?, fallback: Color = RisoBlue): Color {
    if (hex.isNullOrBlank()) return fallback
    return try {
        Color(android.graphics.Color.parseColor(hex))
    } catch (_: Exception) {
        fallback
    }
}
