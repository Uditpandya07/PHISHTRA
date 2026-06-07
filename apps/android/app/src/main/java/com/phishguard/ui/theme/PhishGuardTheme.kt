/**
 * PhishGuard Android Compose Theme.
 *
 * AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
 * AGENT_ANDROID — Sprint 13: Accessibility and large-text support (S13-T8)
 * UI Enhancement: Custom Inter typography via Google Fonts downloadable provider
 *                 + disabled dynamic color for brand consistency.
 *
 * Defines the Material3 colour scheme and typography for the app.
 * Supports light and dark themes.
 */
package com.phishguard.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.googlefonts.Font
import androidx.compose.ui.text.googlefonts.GoogleFont
import androidx.compose.ui.unit.sp

// ── Google Fonts downloadable provider ──────────────────────────────────────
// Uses the bundled GMS fonts provider. Requires internet on first use; after
// that fonts are cached on-device. Falls back to Roboto on failure.
private val GoogleFontsProvider = GoogleFont.Provider(
    providerAuthority = "com.google.android.gms.fonts",
    providerPackage  = "com.google.android.gms",
    certificates     = emptyList<List<ByteArray>>()   // dev build — no cert pinning required
)

// ── Inter font family ────────────────────────────────────────────────────────
private val InterFontName = GoogleFont("Inter")

private val InterFontFamily = FontFamily(
    Font(googleFont = InterFontName, fontProvider = GoogleFontsProvider, weight = FontWeight.Normal),
    Font(googleFont = InterFontName, fontProvider = GoogleFontsProvider, weight = FontWeight.Medium),
    Font(googleFont = InterFontName, fontProvider = GoogleFontsProvider, weight = FontWeight.SemiBold),
    Font(googleFont = InterFontName, fontProvider = GoogleFontsProvider, weight = FontWeight.Bold),
    Font(googleFont = InterFontName, fontProvider = GoogleFontsProvider, weight = FontWeight.ExtraBold),
)

// ── Custom typography using Inter ────────────────────────────────────────────
private val PhishGuardTypography = Typography(
    displayLarge   = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.ExtraBold, fontSize = 57.sp, lineHeight = 64.sp),
    displayMedium  = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Bold,      fontSize = 45.sp, lineHeight = 52.sp),
    displaySmall   = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Bold,      fontSize = 36.sp, lineHeight = 44.sp),
    headlineLarge  = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.SemiBold,  fontSize = 32.sp, lineHeight = 40.sp),
    headlineMedium = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.SemiBold,  fontSize = 28.sp, lineHeight = 36.sp),
    headlineSmall  = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.SemiBold,  fontSize = 24.sp, lineHeight = 32.sp),
    titleLarge     = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Bold,      fontSize = 22.sp, lineHeight = 28.sp),
    titleMedium    = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.SemiBold,  fontSize = 16.sp, lineHeight = 24.sp, letterSpacing = 0.15.sp),
    titleSmall     = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Medium,    fontSize = 14.sp, lineHeight = 20.sp, letterSpacing = 0.1.sp),
    bodyLarge      = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Normal,    fontSize = 16.sp, lineHeight = 24.sp, letterSpacing = 0.5.sp),
    bodyMedium     = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Normal,    fontSize = 14.sp, lineHeight = 20.sp, letterSpacing = 0.25.sp),
    bodySmall      = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Normal,    fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.4.sp),
    labelLarge     = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.SemiBold,  fontSize = 14.sp, lineHeight = 20.sp, letterSpacing = 0.1.sp),
    labelMedium    = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Medium,    fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.5.sp),
    labelSmall     = TextStyle(fontFamily = InterFontFamily, fontWeight = FontWeight.Medium,    fontSize = 11.sp, lineHeight = 16.sp, letterSpacing = 0.5.sp),
)

// ── Risk level colours ───────────────────────────────────────────────────────
/** Safe / Low risk — green (Neon Emerald). */
val RiskSafe = Color(0xFF00E676)
/** Medium risk — amber/yellow (Neon Amber). */
val RiskMedium = Color(0xFFFFA726)
/** High risk — orange (Neon Orange/Amber). */
val RiskHigh = Color(0xFFFF9100)
/** Critical risk — red (Neon Crimson). */
val RiskCritical = Color(0xFFFF1744)

// Neon Blue for traffic/information/secondary elements
val NeonBlue = Color(0xFF00E5FF)

// ── Light colour scheme ──────────────────────────────────────────────────────
private val LightColorScheme = lightColorScheme(
    primary = Color(0xFF1E3A8A),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFDBEAFE),
    onPrimaryContainer = Color(0xFF1E3A8A),
    secondary = Color(0xFF475569),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFF1F5F9),
    onSecondaryContainer = Color(0xFF1E293B),
    tertiary = Color(0xFF0F172A),
    onTertiary = Color.White,
    error = Color(0xFFDC2626),
    onError = Color.White,
    errorContainer = Color(0xFFFEE2E2),
    onErrorContainer = Color(0xFF991B1B),
    background = Color(0xFFF8FAFC),
    onBackground = Color(0xFF0F172A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFE2E8F0),
    onSurfaceVariant = Color(0xFF64748B),
    outline = Color(0xFFCBD5E1),
)

// ── Dark colour scheme ───────────────────────────────────────────────────────
// Obsidian Black and Card Charcoal themed with Neon Emerald and Neon Blue accents
private val DarkColorScheme = darkColorScheme(
    primary = Color(0xFF00E5FF),          // Neon Blue
    onPrimary = Color(0xFF0B0D0F),        // Obsidian Black
    primaryContainer = Color(0xFF12161A),  // Card Charcoal
    onPrimaryContainer = Color(0xFF00E5FF),
    secondary = Color(0xFF00E676),        // Neon Emerald
    onSecondary = Color(0xFF0B0D0F),
    secondaryContainer = Color(0xFF12161A),
    onSecondaryContainer = Color(0xFF00E676),
    tertiary = Color(0xFFFFA726),         // Neon Amber
    onTertiary = Color(0xFF0B0D0F),
    error = Color(0xFFFF1744),            // Neon Crimson
    onError = Color(0xFF0B0D0F),
    errorContainer = Color(0xFF12161A),
    onErrorContainer = Color(0xFFFF1744),
    background = Color(0xFF0B0D0F),      // Obsidian Black primary background
    onBackground = Color(0xFFECEFF1),     // Crisp off-white text
    surface = Color(0xFF12161A),         // Card Charcoal dark surface
    onSurface = Color(0xFFECEFF1),
    surfaceVariant = Color(0xFF1C232A),
    onSurfaceVariant = Color(0xFFB0BEC5),
    outline = Color(0xFF263238),
)

/**
 * PhishGuard Material3 theme.
 *
 * Dynamic colour is intentionally disabled so the curated PhishGuard blue
 * brand palette is always shown regardless of the user's wallpaper.
 * A security app with random wallpaper-derived colours looks unreliable.
 */
@Composable
fun PhishGuardTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    // UI Enhancement: dynamic color disabled — keeps brand blue consistent.
    @Suppress("UNUSED_PARAMETER")
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    MaterialTheme(
        colorScheme = colorScheme,
        typography = PhishGuardTypography,
        content = content
    )
}
