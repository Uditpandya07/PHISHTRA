/**
 * Canvas-based badge renderer for the threat badge overlay system.
 *
 * AGENT_ANDROID — Sprint 15: Threat badge overlay system (S15-T3)
 * PG-B5: Badge size now scales with display density (24dp * density).
 *
 * Renders threat badges using Android Canvas API for optimal performance.
 * Canvas-based rendering is used instead of Compose for overlay badges
 * to minimize overhead and ensure smooth rendering at < 2ms per badge.
 *
 * # Badge Designs
 *
 * - SAFE/LOW: Green shield icon with checkmark (optional — only shown if user prefers)
 * - MEDIUM: Yellow/orange shield icon with exclamation mark
 * - HIGH/CRITICAL: Red shield icon with X mark
 * - PENDING: Grey hourglass icon
 * - BLOCKED: Red shield with lock icon
 *
 * Each badge is 24dp x 24dp with a semi-transparent background circle
 * and a shield icon in the center. The actual pixel size is calculated
 * as 24 * displayMetrics.density for proper scaling on high-DPI screens.
 *
 * # Privacy
 *
 * - Badges only display risk level and domain (truncated).
 * - No raw URLs or screen content is rendered in badges.
 * - Badge rendering is purely visual — no data is logged or stored.
 */
package com.phishguard.scanner

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface

/**
 * Renders threat badges using Android Canvas API.
 *
 * This class provides efficient rendering of shield icons with
 * color-coded risk levels. All rendering is done via Canvas
 * primitives for maximum performance.
 *
 * @param context Android context for resource access.
 * @param density Display density scale factor (from displayMetrics.density).
 *                 Used to scale badge dimensions for high-DPI screens.
 */
class CanvasBadgeRenderer(
    private val context: Context,
    private val density: Float = context.resources.displayMetrics.density
) {

    private val TAG = "CanvasBadgeRenderer"

    // ── Paint Objects (initialised once for performance) ───────────────────────

    /** Paint for the badge background circle. */
    private val backgroundPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    /** Paint for the badge border. */
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.5f
    }

    /** Paint for the shield icon. */
    private val shieldPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    /** Paint for the shield border. */
    private val shieldBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.0f
    }

    /** Paint for the icon symbol (checkmark, exclamation, X, hourglass). */
    private val symbolPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2.0f
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    /** Paint for the pending hourglass. */
    private val hourglassPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.5f
        strokeCap = Paint.Cap.ROUND
    }

    /** Paint for compact warning banner backgrounds. */
    private val bannerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    /** Paint for compact warning banner text. */
    private val bannerTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 14f * density
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }

    // ── Color Definitions ──────────────────────────────────────────────────────

    companion object {
        // Safe/Low — Green
        private const val SAFE_BG = 0x3322AA22.toInt()  // Semi-transparent green
        private const val SAFE_SHIELD = 0xFF22AA22.toInt()
        private const val SAFE_BORDER = 0xFF22AA22.toInt()
        private const val SAFE_SYMBOL = Color.WHITE

        // Medium — Yellow/Orange
        private const val MEDIUM_BG = 0x33FF8800.toInt()  // Semi-transparent orange
        private const val MEDIUM_SHIELD = 0xFFFF8800.toInt()
        private const val MEDIUM_BORDER = 0xFFFF8800.toInt()
        private const val MEDIUM_SYMBOL = Color.WHITE

        // High/Critical — Red
        private const val HIGH_BG = 0x33DD2222.toInt()  // Semi-transparent red
        private const val HIGH_SHIELD = 0xFFDD2222.toInt()
        private const val HIGH_BORDER = 0xFFDD2222.toInt()
        private const val HIGH_SYMBOL = Color.WHITE

        // Pending — Grey
        private const val PENDING_BG = 0x33999999.toInt()  // Semi-transparent grey
        private const val PENDING_SHIELD = 0xFF999999.toInt()
        private const val PENDING_BORDER = 0xFF999999.toInt()
        private const val PENDING_SYMBOL = Color.WHITE

        // Blocked — Dark Red
        private const val BLOCKED_BG = 0x33CC0000.toInt()  // Semi-transparent dark red
        private const val BLOCKED_SHIELD = 0xFFCC0000.toInt()
        private const val BLOCKED_BORDER = 0xFFCC0000.toInt()
        private const val BLOCKED_SYMBOL = Color.WHITE

        // Badge dimensions
        private const val BADGE_PADDING = 2f  // Padding inside badge circle
        private const val SHIELD_SCALE = 0.55f  // Shield size relative to badge
        private const val SYMBOL_SCALE = 0.35f  // Symbol size relative to badge
    }

    // ── Rendering ──────────────────────────────────────────────────────────────

    /**
     * Render a threat badge on the given canvas.
     *
     * @param canvas The canvas to render on.
     * @param badgeBounds The bounding box for the badge.
     * @param riskLevel The risk level of the URL.
     */
    fun renderBadge(
        canvas: Canvas,
        badgeBounds: Rect,
        riskLevel: String
    ) {
        val cx = badgeBounds.centerX().toFloat()
        val cy = badgeBounds.centerY().toFloat()
        val radius = minOf(badgeBounds.width(), badgeBounds.height()) / 2f

        // Select colors based on risk level
        val (bgColor, shieldColor, borderColor, symbolColor) = when (riskLevel) {
            BadgePositionManager.RISK_SAFE,
            BadgePositionManager.RISK_LOW -> Colors(SAFE_BG, SAFE_SHIELD, SAFE_BORDER, SAFE_SYMBOL)

            BadgePositionManager.RISK_MEDIUM -> Colors(MEDIUM_BG, MEDIUM_SHIELD, MEDIUM_BORDER, MEDIUM_SYMBOL)

            BadgePositionManager.RISK_HIGH,
            BadgePositionManager.RISK_CRITICAL -> Colors(HIGH_BG, HIGH_SHIELD, HIGH_BORDER, HIGH_SYMBOL)

            BadgePositionManager.RISK_BLOCKED -> Colors(BLOCKED_BG, BLOCKED_SHIELD, BLOCKED_BORDER, BLOCKED_SYMBOL)

            else -> Colors(PENDING_BG, PENDING_SHIELD, PENDING_BORDER, PENDING_SYMBOL)
        }

        // Draw background circle
        backgroundPaint.color = bgColor
        canvas.drawCircle(cx, cy, radius, backgroundPaint)

        // Draw border circle
        borderPaint.color = borderColor
        canvas.drawCircle(cx, cy, radius - 1f, borderPaint)

        // Draw shield icon
        val shieldRadius = radius * SHIELD_SCALE
        drawShield(canvas, cx, cy, shieldRadius, shieldColor, borderColor)

        // Draw symbol based on risk level
        val symbolRadius = radius * SYMBOL_SCALE
        symbolPaint.color = symbolColor

        when (riskLevel) {
            BadgePositionManager.RISK_SAFE,
            BadgePositionManager.RISK_LOW -> drawCheckmark(canvas, cx, cy, symbolRadius)

            BadgePositionManager.RISK_MEDIUM -> drawExclamation(canvas, cx, cy, symbolRadius)

            BadgePositionManager.RISK_HIGH,
            BadgePositionManager.RISK_CRITICAL -> drawX(canvas, cx, cy, symbolRadius)

            BadgePositionManager.RISK_BLOCKED -> drawLock(canvas, cx, cy, symbolRadius)

            else -> drawHourglass(canvas, cx, cy, symbolRadius)
        }
    }

    /**
     * Render a compact screen-level warning strip. This avoids fragile
     * pixel-perfect URL alignment while still giving immediate context.
     */
    fun renderWarningBanner(
        canvas: Canvas,
        bounds: Rect,
        riskLevel: String,
        visibleThreatCount: Int
    ) {
        // High-visibility background
        val color = when (riskLevel) {
            BadgePositionManager.RISK_PENDING -> 0xFF37474F.toInt() // Blue Grey 800
            else -> 0xFFE65100.toInt() // Deep Orange 900
        }

        bannerPaint.color = color
        bannerPaint.style = android.graphics.Paint.Style.FILL
        canvas.drawRect(bounds, bannerPaint)

        // Bottom border
        bannerPaint.color = 0x40FFFFFF.toInt()
        canvas.drawRect(bounds.left.toFloat(), bounds.bottom - 2f, bounds.right.toFloat(), bounds.bottom.toFloat(), bannerPaint)

        val label = when (riskLevel) {
            BadgePositionManager.RISK_CRITICAL,
            BadgePositionManager.RISK_HIGH,
            BadgePositionManager.RISK_BLOCKED -> "PhishGuard: dangerous link detected"
            BadgePositionManager.RISK_MEDIUM -> "PhishGuard: suspicious link detected"
            else -> "PhishGuard: checking visible links..."
        }
        val countSuffix = if (visibleThreatCount > 1) " ($visibleThreatCount)" else ""
        val text = label + countSuffix
        
        bannerTextPaint.color = android.graphics.Color.WHITE
        bannerTextPaint.isFakeBoldText = true
        
        val x = bounds.left + (16f * density)
        val baseline = bounds.centerY() - ((bannerTextPaint.descent() + bannerTextPaint.ascent()) / 2f)
        canvas.drawText(text, x, baseline, bannerTextPaint)
    }

    // ── Shield Drawing ─────────────────────────────────────────────────────────

    /**
     * Draw a shield icon shape.
     *
     * The shield is drawn as a path with a curved top and pointed bottom.
     *
     * @param canvas The canvas to draw on.
     * @param cx Center x coordinate.
     * @param cy Center y coordinate.
     * @param radius Radius of the shield.
     * @param fillColor Color to fill the shield.
     * @param borderColor Color for the shield border.
     */
    private fun drawShield(
        canvas: Canvas,
        cx: Float,
        cy: Float,
        radius: Float,
        fillColor: Int,
        borderColor: Int
    ) {
        val path = Path()
        val halfWidth = radius * 0.8f
        val topY = cy - radius * 0.7f
        val bottomY = cy + radius * 0.7f
        val midY = cy

        // Shield shape: curved top, straight sides, pointed bottom
        path.moveTo(cx - halfWidth, topY)
        path.quadTo(cx, topY - radius * 0.3f, cx + halfWidth, topY)
        path.lineTo(cx + halfWidth, midY)
        path.quadTo(cx + halfWidth, bottomY, cx, bottomY + radius * 0.2f)
        path.quadTo(cx - halfWidth, bottomY, cx - halfWidth, midY)
        path.close()

        shieldPaint.color = fillColor
        canvas.drawPath(path, shieldPaint)

        shieldBorderPaint.color = borderColor
        canvas.drawPath(path, shieldBorderPaint)
    }

    // ── Symbol Drawing ─────────────────────────────────────────────────────────

    /**
     * Draw a checkmark symbol (for safe/low risk).
     */
    private fun drawCheckmark(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val startX = cx - radius * 0.5f
        val startY = cy
        val midX = cx - radius * 0.1f
        val midY = cy + radius * 0.4f
        val endX = cx + radius * 0.6f
        val endY = cy - radius * 0.3f

        val path = Path()
        path.moveTo(startX, startY)
        path.lineTo(midX, midY)
        path.lineTo(endX, endY)

        canvas.drawPath(path, symbolPaint)
    }

    /**
     * Draw an exclamation mark (for medium risk).
     */
    private fun drawExclamation(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val topY = cy - radius * 0.5f
        val bottomY = cy + radius * 0.3f
        val dotY = cy + radius * 0.6f

        // Vertical line
        canvas.drawLine(cx, topY, cx, bottomY, symbolPaint)

        // Dot at bottom
        canvas.drawCircle(cx, dotY, radius * 0.12f, symbolPaint)
    }

    /**
     * Draw an X symbol (for high/critical risk).
     */
    private fun drawX(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val offset = radius * 0.4f

        canvas.drawLine(cx - offset, cy - offset, cx + offset, cy + offset, symbolPaint)
        canvas.drawLine(cx + offset, cy - offset, cx - offset, cy + offset, symbolPaint)
    }

    /**
     * Draw a lock symbol (for blocked).
     */
    private fun drawLock(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val lockWidth = radius * 0.5f
        val lockHeight = radius * 0.4f
        val shackleWidth = radius * 0.3f
        val shackleHeight = radius * 0.3f

        val left = cx - lockWidth / 2f
        val top = cy - lockHeight / 2f + radius * 0.1f
        val right = cx + lockWidth / 2f
        val bottom = cy + lockHeight / 2f + radius * 0.1f

        // Lock body (rectangle)
        val lockRect = RectF(left, top, right, bottom)
        canvas.drawRoundRect(lockRect, 2f, 2f, symbolPaint)

        // Shackle (U-shape above lock body)
        val shackleLeft = cx - shackleWidth / 2f
        val shackleTop = top - shackleHeight
        val shackleRight = cx + shackleWidth / 2f

        val shacklePath = Path()
        shacklePath.moveTo(shackleLeft, top)
        shacklePath.lineTo(shackleLeft, shackleTop)
        shacklePath.quadTo(cx, shackleTop - radius * 0.15f, shackleRight, shackleTop)
        shacklePath.lineTo(shackleRight, top)

        canvas.drawPath(shacklePath, symbolPaint)

        // Keyhole (small circle in lock body)
        canvas.drawCircle(cx, top + lockHeight * 0.4f, radius * 0.08f, symbolPaint)
    }

    /**
     * Draw an hourglass symbol (for pending scan).
     */
    private fun drawHourglass(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val halfWidth = radius * 0.35f
        val topY = cy - radius * 0.5f
        val bottomY = cy + radius * 0.5f
        val midY = cy

        // Top triangle
        val topPath = Path()
        topPath.moveTo(cx - halfWidth, topY)
        topPath.lineTo(cx + halfWidth, topY)
        topPath.lineTo(cx, midY)
        topPath.close()
        canvas.drawPath(topPath, hourglassPaint)

        // Bottom triangle
        val bottomPath = Path()
        bottomPath.moveTo(cx - halfWidth, bottomY)
        bottomPath.lineTo(cx + halfWidth, bottomY)
        bottomPath.lineTo(cx, midY)
        bottomPath.close()
        canvas.drawPath(bottomPath, hourglassPaint)
    }

    /**
     * Data class for color tuples.
     */
    private data class Colors(
        val background: Int,
        val shield: Int,
        val border: Int,
        val symbol: Int
    )
}
