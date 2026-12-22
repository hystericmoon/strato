package app.strato.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import app.strato.R

// Colour values come from packages/shared/tokens.css. Every role is set so that nothing
// falls back to Material's default purple.
internal val StratoLightColors = lightColorScheme(
    primary = Color(0xFF09090B),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFEFF6FF),
    onPrimaryContainer = Color(0xFF1E40AF),
    secondary = Color(0xFF52525B),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFEFF6FF),
    onSecondaryContainer = Color(0xFF1E40AF),
    tertiary = Color(0xFF1D4ED8),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFEFF6FF),
    onTertiaryContainer = Color(0xFF1E40AF),
    background = Color(0xFFFAFAFA),
    onBackground = Color(0xFF09090B),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF09090B),
    surfaceVariant = Color(0xFFF4F4F5),
    onSurfaceVariant = Color(0xFF52525B),
    surfaceTint = Color(0xFF09090B),
    surfaceBright = Color(0xFFFFFFFF),
    surfaceDim = Color(0xFFEAEAEA),
    surfaceContainerLowest = Color(0xFFF4F4F5),
    surfaceContainerLow = Color(0xFFF4F4F5),
    surfaceContainer = Color(0xFFF4F4F5),
    surfaceContainerHigh = Color(0xFFEAEAEA),
    surfaceContainerHighest = Color(0xFFEAEAEA),
    error = Color(0xFFB91C1C),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFEF2F2),
    onErrorContainer = Color(0xFF991B1B),
    outline = Color(0xFF71717A),
    outlineVariant = Color(0xFFE4E4E7),
    inverseSurface = Color(0xFF111114),
    inverseOnSurface = Color(0xFFFAFAFA),
    inversePrimary = Color(0xFFFAFAFA),
    scrim = Color(0xFF000000),
    primaryFixed = Color(0xFFEFF6FF),
    primaryFixedDim = Color(0xFFBFDBFE),
    onPrimaryFixed = Color(0xFF172554),
    onPrimaryFixedVariant = Color(0xFF1E40AF),
    secondaryFixed = Color(0xFFEFF6FF),
    secondaryFixedDim = Color(0xFFBFDBFE),
    onSecondaryFixed = Color(0xFF172554),
    onSecondaryFixedVariant = Color(0xFF1E40AF),
    tertiaryFixed = Color(0xFFEFF6FF),
    tertiaryFixedDim = Color(0xFFBFDBFE),
    onTertiaryFixed = Color(0xFF172554),
    onTertiaryFixedVariant = Color(0xFF1E40AF)
)

internal val StratoDarkColors = darkColorScheme(
    primary = Color(0xFFFAFAFA),
    onPrimary = Color(0xFF09090B),
    primaryContainer = Color(0xFF172554),
    onPrimaryContainer = Color(0xFFBFDBFE),
    secondary = Color(0xFFB4B4BC),
    onSecondary = Color(0xFF111114),
    secondaryContainer = Color(0xFF172554),
    onSecondaryContainer = Color(0xFFBFDBFE),
    tertiary = Color(0xFF60A5FA),
    onTertiary = Color(0xFF09090B),
    tertiaryContainer = Color(0xFF172554),
    onTertiaryContainer = Color(0xFFBFDBFE),
    background = Color(0xFF09090B),
    onBackground = Color(0xFFFAFAFA),
    surface = Color(0xFF111114),
    onSurface = Color(0xFFFAFAFA),
    surfaceVariant = Color(0xFF18181B),
    onSurfaceVariant = Color(0xFFB4B4BC),
    surfaceTint = Color(0xFFFAFAFA),
    surfaceBright = Color(0xFF232329),
    surfaceDim = Color(0xFF09090B),
    surfaceContainerLowest = Color(0xFF18181B),
    surfaceContainerLow = Color(0xFF18181B),
    surfaceContainer = Color(0xFF18181B),
    surfaceContainerHigh = Color(0xFF232329),
    surfaceContainerHighest = Color(0xFF232329),
    error = Color(0xFFF87171),
    onError = Color(0xFF09090B),
    errorContainer = Color(0xFF450A0A),
    onErrorContainer = Color(0xFFFECACA),
    outline = Color(0xFF71717A),
    outlineVariant = Color(0xFF27272A),
    inverseSurface = Color(0xFFFFFFFF),
    inverseOnSurface = Color(0xFF09090B),
    inversePrimary = Color(0xFF09090B),
    scrim = Color(0xFF000000),
    primaryFixed = Color(0xFFEFF6FF),
    primaryFixedDim = Color(0xFFBFDBFE),
    onPrimaryFixed = Color(0xFF172554),
    onPrimaryFixedVariant = Color(0xFF1E40AF),
    secondaryFixed = Color(0xFFEFF6FF),
    secondaryFixedDim = Color(0xFFBFDBFE),
    onSecondaryFixed = Color(0xFF172554),
    onSecondaryFixedVariant = Color(0xFF1E40AF),
    tertiaryFixed = Color(0xFFEFF6FF),
    tertiaryFixedDim = Color(0xFFBFDBFE),
    onTertiaryFixed = Color(0xFF172554),
    onTertiaryFixedVariant = Color(0xFF1E40AF)
)

// Fonts are OFL; licences are in assets/licenses.
private val DisplayFont = FontFamily(
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_sans_bold, FontWeight.Bold)
)

private val BodyFont = FontFamily(
    Font(R.font.dm_sans_regular, FontWeight.Normal),
    Font(R.font.dm_sans_medium, FontWeight.Medium),
    Font(R.font.dm_sans_semibold, FontWeight.SemiBold)
)

private val StratoTypography = Typography().run {
    copy(
        displayLarge = displayLarge.copy(fontFamily = DisplayFont, fontWeight = FontWeight.Bold),
        displayMedium = displayMedium.copy(fontFamily = DisplayFont, fontWeight = FontWeight.Bold),
        displaySmall = displaySmall.copy(fontFamily = DisplayFont, fontWeight = FontWeight.Bold),
        headlineLarge = headlineLarge.copy(fontFamily = DisplayFont, fontWeight = FontWeight.Bold),
        headlineMedium = headlineMedium.copy(fontFamily = DisplayFont, fontWeight = FontWeight.Bold),
        headlineSmall = headlineSmall.copy(fontFamily = DisplayFont, fontWeight = FontWeight.SemiBold),
        titleLarge = titleLarge.copy(fontFamily = DisplayFont, fontWeight = FontWeight.SemiBold),
        titleMedium = titleMedium.copy(fontFamily = DisplayFont, fontWeight = FontWeight.SemiBold),
        titleSmall = titleSmall.copy(fontFamily = DisplayFont, fontWeight = FontWeight.SemiBold),
        bodyLarge = bodyLarge.copy(fontFamily = BodyFont),
        bodyMedium = bodyMedium.copy(fontFamily = BodyFont),
        bodySmall = bodySmall.copy(fontFamily = BodyFont),
        labelLarge = labelLarge.copy(fontFamily = BodyFont),
        labelMedium = labelMedium.copy(fontFamily = BodyFont),
        labelSmall = labelSmall.copy(fontFamily = BodyFont)
    )
}

private val StratoShapes = Shapes(
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(10.dp),
    large = RoundedCornerShape(12.dp),
    extraLarge = RoundedCornerShape(20.dp)
)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun StratoTheme(
    themeMode: String = "system",
    content: @Composable () -> Unit
) {
    val darkTheme = when (themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }

    val colorScheme = if (darkTheme) StratoDarkColors else StratoLightColors

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            val insetsController = WindowCompat.getInsetsController(window, view)
            insetsController.isAppearanceLightStatusBars = !darkTheme
            insetsController.isAppearanceLightNavigationBars = !darkTheme
        }
    }

    MaterialExpressiveTheme(
        colorScheme = colorScheme,
        typography = StratoTypography,
        shapes = StratoShapes,
        motionScheme = MotionScheme.expressive(),
        content = content
    )
}
