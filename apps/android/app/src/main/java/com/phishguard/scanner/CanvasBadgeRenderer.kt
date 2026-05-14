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
 * Canvas-based badge renderer for the threat badge overlay system.
 *
 * AGENT_ANDROID — Sprint 15: Threat badge overlay system (S15-T3)
 * PG-B5: Badge size now scales with display density (24dp * density).
 *
 * Renders threat badges using Android Canvas API for optimal performance.
 * Canvas-based rendering is used instead of Compose for overlay badges
 * to minimize overhead and ensure smooth rendering at < 2ms per badge.
 */
class CanvasBadgeRenderer(
    private val context: Context,
    private val density: Float = context.resources.displayMetrics.density
) {

    // ── Paint Objects (initialised once for performance) ───────────────────────

    private val backgroundPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.5f
    }

    private val shieldPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val shieldBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.0f
    }

    private val symbolPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2.0f
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    private val hourglassPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.5f
        strokeCap = Paint.Cap.ROUND
    }

    private val bannerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val bannerTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 14f * density
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }

    // Reusable objects for drawing to avoid allocation churn
    private val shieldPath = Path()
    private val symbolPath = Path()
    private val shacklePath = Path()
    private val lockRect = RectF()
    private val topPath = Path()
    private val bottomPath = Path()

    companion object {
        private const val SAFE_BG = 0x3322AA22.toInt()
        private const val SAFE_SHIELD = 0xFF22AA22.toInt()
        private const val SAFE_BORDER = 0xFF22AA22.toInt()
        private const val SAFE_SYMBOL = Color.WHITE

        private const val MEDIUM_BG = 0x33FF8800.toInt()
        private const val MEDIUM_SHIELD = 0xFFFF8800.toInt()
        private const val MEDIUM_BORDER = 0xFFFF8800.toInt()
        private const val MEDIUM_SYMBOL = Color.WHITE

        private const val HIGH_BG = 0x33DD2222.toInt()
        private const val HIGH_SHIELD = 0xFFDD2222.toInt()
        private const val HIGH_BORDER = 0xFFDD2222.toInt()
        private const val HIGH_SYMBOL = Color.WHITE

        private const val PENDING_BG = 0x33999999.toInt()
        private const val PENDING_SHIELD = 0xFF999999.toInt()
        private const val PENDING_BORDER = 0xFF999999.toInt()
        private const val PENDING_SYMBOL = Color.WHITE

        private const val BLOCKED_BG = 0x33CC0000.toInt()
        private const val BLOCKED_SHIELD = 0xFFCC0000.toInt()
        private const val BLOCKED_BORDER = 0xFFCC0000.toInt()
        private const val BLOCKED_SYMBOL = Color.WHITE

        private const val SHIELD_SCALE = 0.55f
        private const val SYMBOL_SCALE = 0.35f
    }

    fun renderBadge(canvas: Canvas, badgeBounds: Rect, riskLevel: String) {
        val cx = badgeBounds.centerX().toFloat()
        val cy = badgeBounds.centerY().toFloat()
        val radius = minOf(badgeBounds.width(), badgeBounds.height()) / 2f

        var bgColor = PENDING_BG
        var shieldColor = PENDING_SHIELD
        var borderColor = PENDING_BORDER
        var symbolColor = PENDING_SYMBOL

        when (riskLevel) {
            BadgePositionManager.RISK_SAFE,
            BadgePositionManager.RISK_LOW -> {
                bgColor = SAFE_BG; shieldColor = SAFE_SHIELD; borderColor = SAFE_BORDER; symbolColor = SAFE_SYMBOL
            }
            BadgePositionManager.RISK_MEDIUM -> {
                bgColor = MEDIUM_BG; shieldColor = MEDIUM_SHIELD; borderColor = MEDIUM_BORDER; symbolColor = MEDIUM_SYMBOL
            }
            BadgePositionManager.RISK_HIGH,
            BadgePositionManager.RISK_CRITICAL -> {
                bgColor = HIGH_BG; shieldColor = HIGH_SHIELD; borderColor = HIGH_BORDER; symbolColor = HIGH_SYMBOL
            }
            BadgePositionManager.RISK_BLOCKED -> {
                bgColor = BLOCKED_BG; shieldColor = BLOCKED_SHIELD; borderColor = BLOCKED_BORDER; symbolColor = BLOCKED_SYMBOL
            }
        }

        backgroundPaint.color = bgColor
        canvas.drawCircle(cx, cy, radius, backgroundPaint)

        borderPaint.color = borderColor
        canvas.drawCircle(cx, cy, radius - 1f, borderPaint)

        val shieldRadius = radius * SHIELD_SCALE
        drawShield(canvas, cx, cy, shieldRadius, shieldColor, borderColor)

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

    fun renderWarningBanner(canvas: Canvas, bounds: Rect, riskLevel: String, visibleThreatCount: Int) {
        val color = when (riskLevel) {
            BadgePositionManager.RISK_PENDING -> 0xFF37474F.toInt()
            else -> 0xFFE65100.toInt()
        }
        bannerPaint.color = color
        canvas.drawRect(bounds, bannerPaint)

        val label = when (riskLevel) {
            BadgePositionManager.RISK_CRITICAL,
            BadgePositionManager.RISK_HIGH,
            BadgePositionManager.RISK_BLOCKED -> "PhishGuard: dangerous link detected"
            BadgePositionManager.RISK_MEDIUM -> "PhishGuard: suspicious link detected"
            else -> "PhishGuard: checking visible links..."
        }
        val text = if (visibleThreatCount > 1) "$label ($visibleThreatCount)" else label
        val x = bounds.left + (16f * density)
        val baseline = bounds.centerY() - ((bannerTextPaint.descent() + bannerTextPaint.ascent()) / 2f)
        canvas.drawText(text, x, baseline, bannerTextPaint)
    }

    private fun drawShield(canvas: Canvas, cx: Float, cy: Float, radius: Float, fillColor: Int, borderColor: Int) {
        shieldPath.reset()
        val halfWidth = radius * 0.8f
        val topY = cy - radius * 0.7f
        val bottomY = cy + radius * 0.7f
        val midY = cy

        shieldPath.moveTo(cx - halfWidth, topY)
        shieldPath.quadTo(cx, topY - radius * 0.3f, cx + halfWidth, topY)
        shieldPath.lineTo(cx + halfWidth, midY)
        shieldPath.quadTo(cx + halfWidth, bottomY, cx, bottomY + radius * 0.2f)
        shieldPath.quadTo(cx - halfWidth, bottomY, cx - halfWidth, midY)
        shieldPath.close()

        shieldPaint.color = fillColor
        canvas.drawPath(shieldPath, shieldPaint)
        shieldBorderPaint.color = borderColor
        canvas.drawPath(shieldPath, shieldBorderPaint)
    }

    private fun drawCheckmark(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        symbolPath.reset()
        symbolPath.moveTo(cx - radius * 0.5f, cy)
        symbolPath.lineTo(cx - radius * 0.1f, cy + radius * 0.4f)
        symbolPath.lineTo(cx + radius * 0.6f, cy - radius * 0.3f)
        canvas.drawPath(symbolPath, symbolPaint)
    }

    private fun drawExclamation(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        canvas.drawLine(cx, cy - radius * 0.5f, cx, cy + radius * 0.3f, symbolPaint)
        canvas.drawCircle(cx, cy + radius * 0.6f, radius * 0.12f, symbolPaint)
    }

    private fun drawX(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val offset = radius * 0.4f
        canvas.drawLine(cx - offset, cy - offset, cx + offset, cy + offset, symbolPaint)
        canvas.drawLine(cx + offset, cy - offset, cx - offset, cy + offset, symbolPaint)
    }

    private fun drawLock(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val lockWidth = radius * 0.5f
        val lockHeight = radius * 0.4f
        val shackleWidth = radius * 0.3f
        val shackleHeight = radius * 0.3f
        val top = cy - lockHeight / 2f + radius * 0.1f

        lockRect.set(cx - lockWidth / 2f, top, cx + lockWidth / 2f, top + lockHeight)
        canvas.drawRoundRect(lockRect, 2f, 2f, symbolPaint)

        shacklePath.reset()
        shacklePath.moveTo(cx - shackleWidth / 2f, top)
        shacklePath.lineTo(cx - shackleWidth / 2f, top - shackleHeight)
        shacklePath.quadTo(cx, top - shackleHeight - radius * 0.15f, cx + shackleWidth / 2f, top - shackleHeight)
        shacklePath.lineTo(cx + shackleWidth / 2f, top)
        canvas.drawPath(shacklePath, symbolPaint)
        canvas.drawCircle(cx, top + lockHeight * 0.4f, radius * 0.08f, symbolPaint)
    }

    private fun drawHourglass(canvas: Canvas, cx: Float, cy: Float, radius: Float) {
        val halfWidth = radius * 0.35f
        val topY = cy - radius * 0.5f
        val bottomY = cy + radius * 0.5f
        val midY = cy

        topPath.reset()
        topPath.moveTo(cx - halfWidth, topY); topPath.lineTo(cx + halfWidth, topY); topPath.lineTo(cx, midY); topPath.close()
        canvas.drawPath(topPath, hourglassPaint)

        bottomPath.reset()
        bottomPath.moveTo(cx - halfWidth, bottomY); bottomPath.lineTo(cx + halfWidth, bottomY); bottomPath.lineTo(cx, midY); bottomPath.close()
        canvas.drawPath(bottomPath, hourglassPaint)
    }
}
