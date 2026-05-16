/**
 * Compact threat summary popup overlay for the threat badge overlay system.
 *
 * AGENT_ANDROID — Sprint 15: Threat badge overlay system (S15-T3)
 *
 * Displays a compact threat summary popup when the user taps on a threat badge.
 * The popup shows:
 * - Risk level badge (color-coded)
 * - Domain display (truncated, max 40 chars)
 * - Explanation summary (1 line)
 * - Action buttons: "View Details", "Allow Domain", "Dismiss"
 *
 * The popup auto-dismisses after 15 seconds.
 *
 * # Privacy
 *
 * - Only domain (truncated) and risk level are displayed.
 * - No raw URLs or screen content is shown in the popup.
 * - Popup data is in-memory only — never persisted.
 */
package com.phishguard.scanner

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.text.TextPaint
import android.util.Log
import android.view.MotionEvent
import com.phishguard.BuildConfig

/**
 * A compact popup view that displays threat summary information.
 *
 * This popup is drawn on a Canvas overlay and handles its own touch events
 * for the action buttons. It auto-dismisses after 15 seconds.
 *
 * @param context Android context.
 * @param badgeRenderer The badge renderer for drawing the risk level badge.
 * @param onDismiss Callback when the popup is dismissed.
 * @param onViewDetails Callback when "View Details" is tapped.
 * @param onAllowDomain Callback when "Allow Domain" is tapped.
 */
class ThreatSummaryPopup(
    private val context: Context,
    private val badgeRenderer: CanvasBadgeRenderer,
    private val onDismiss: () -> Unit,
    private val onViewDetails: () -> Unit,
    private val onAllowDomain: () -> Unit
) {

    private val TAG = "ThreatSummaryPopup"
    private val density: Float = context.resources.displayMetrics.density

    // ── Layout Properties (Scaled by Density) ──────────────────────────────────

    private val popupWidth: Int get() = (320 * density).toInt()
    private val popupHeight: Int get() = (220 * density).toInt()
    private val padding: Float get() = 16f * density
    private val cornerRadius: Float get() = 16f * density
    private val popupBadgeSize: Int get() = (36 * density).toInt()
    private val buttonHeight: Float get() = 42f * density
    private val buttonCornerRadius: Float get() = 8f * density
    private val dismissSize: Float get() = 36f * density

    companion object {
        private const val AUTO_DISMISS_MS = 15_000L
        private const val FADE_DURATION_MS = 200L
        private const val MAX_DOMAIN_CHARS = 40
    }

    // ── State ──────────────────────────────────────────────────────────────────

    private var popupBounds = Rect()
    private var popupX: Int = 0
    private var popupY: Int = 0
    private var currentAlpha: Float = 1.0f

    var isVisible: Boolean = false
        private set

    private var isDismissing: Boolean = false
    private var currentBadge: BadgePositionManager.BadgeState? = null

    private val autoDismissHandler = Handler(Looper.getMainLooper())
    private val autoDismissRunnable = Runnable { dismiss() }

    // ── Paint Objects ──────────────────────────────────────────────────────────

    private val backgroundPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0xF8FFFFFF.toInt()  // Bright white with very slight transparency
    }

    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = 0xFFDDDDDD.toInt()
        strokeWidth = 2f
    }

    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0x33000000.toInt()
    }

    private val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF222222.toInt()
        textSize = 18f * density
        typeface = Typeface.DEFAULT_BOLD
    }

    private val domainPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF555555.toInt()
        textSize = 14f * density
    }

    private val explanationPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF333333.toInt()
        textSize = 13f * density
    }

    private val buttonPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val buttonTextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 14f * density
        typeface = Typeface.DEFAULT_BOLD
        textAlign = Paint.Align.CENTER
    }

    private val dismissButtonPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0xFFE0E0E0.toInt()
    }

    private val dismissButtonTextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF444444.toInt()
        textSize = 18f * density
        typeface = Typeface.DEFAULT_BOLD
        textAlign = Paint.Align.CENTER
    }

    // ── Button Bounds ──────────────────────────────────────────────────────────

    private var viewDetailsButtonBounds = RectF()
    private var allowDomainButtonBounds = RectF()
    private var dismissButtonBounds = RectF()

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    fun show(
        badge: BadgePositionManager.BadgeState,
        screenWidth: Int,
        screenHeight: Int
    ) {
        currentBadge = badge
        isVisible = true
        isDismissing = false
        currentAlpha = 1.0f

        positionPopup(badge, screenWidth, screenHeight)
        calculateButtonBounds()

        autoDismissHandler.removeCallbacks(autoDismissRunnable)
        autoDismissHandler.postDelayed(autoDismissRunnable, AUTO_DISMISS_MS)

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Showing popup for ${badge.url} at ($popupX, $popupY)")
        }
    }

    fun dismiss() {
        if (!isVisible || isDismissing) return

        isDismissing = true
        autoDismissHandler.removeCallbacks(autoDismissRunnable)

        val animator = ValueAnimator.ofFloat(1.0f, 0.0f)
        animator.duration = FADE_DURATION_MS
        animator.addUpdateListener { animation ->
            currentAlpha = animation.animatedValue as Float
        }
        animator.addListener(object : AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: Animator) {
                isVisible = false
                isDismissing = false
                currentBadge = null
                onDismiss()
            }
        })
        animator.start()
    }

    fun handleTouchEvent(event: MotionEvent): Boolean {
        if (!isVisible || currentBadge == null) return false

        if (event.action == MotionEvent.ACTION_UP) {
            val x = event.x
            val y = event.y

            if (!popupBounds.contains(x.toInt(), y.toInt())) {
                dismiss()
                return true
            }

            if (viewDetailsButtonBounds.contains(x, y)) {
                autoDismissHandler.removeCallbacks(autoDismissRunnable)
                isVisible = false
                currentBadge = null
                onViewDetails()
                return true
            }

            if (allowDomainButtonBounds.contains(x, y)) {
                autoDismissHandler.removeCallbacks(autoDismissRunnable)
                isVisible = false
                currentBadge = null
                onAllowDomain()
                return true
            }

            if (dismissButtonBounds.contains(x, y)) {
                dismiss()
                return true
            }
        }

        return true
    }

    // ── Rendering ──────────────────────────────────────────────────────────────

    fun render(canvas: Canvas) {
        if (!isVisible || currentBadge == null) return

        val badge = currentBadge!!
        val alpha = currentAlpha

        canvas.saveLayerAlpha(
            popupBounds.left.toFloat(),
            popupBounds.top.toFloat(),
            popupBounds.right.toFloat(),
            popupBounds.bottom.toFloat(),
            (alpha * 255).toInt()
        )

        // Draw shadow
        shadowPaint.alpha = (alpha * 0x33).toInt()
        canvas.drawRoundRect(
            (popupX + 4).toFloat(),
            (popupY + 4).toFloat(),
            (popupX + popupWidth + 4).toFloat(),
            (popupY + popupHeight + 4).toFloat(),
            cornerRadius, cornerRadius,
            shadowPaint
        )

        // Draw background
        backgroundPaint.alpha = (alpha * 0xF8).toInt()
        canvas.drawRoundRect(
            popupX.toFloat(), popupY.toFloat(),
            (popupX + popupWidth).toFloat(),
            (popupY + popupHeight).toFloat(),
            cornerRadius, cornerRadius,
            backgroundPaint
        )

        // Draw border
        borderPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawRoundRect(
            popupX.toFloat(), popupY.toFloat(),
            (popupX + popupWidth).toFloat(),
            (popupY + popupHeight).toFloat(),
            cornerRadius, cornerRadius,
            borderPaint
        )

        // Draw risk level badge
        val badgeLeft = popupX + padding.toInt()
        val badgeTop = popupY + padding.toInt()
        val badgeRect = Rect(
            badgeLeft, badgeTop,
            badgeLeft + popupBadgeSize,
            badgeTop + popupBadgeSize
        )
        badgeRenderer.renderBadge(canvas, badgeRect, badge.riskLevel)

        // Draw title
        val titleX = badgeRect.right + padding.toInt()
        val titleY = badgeTop + titlePaint.textSize.toInt()
        titlePaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawText(
            getRiskLevelTitle(badge.riskLevel),
            titleX.toFloat(),
            titleY.toFloat(),
            titlePaint
        )

        // Draw domain
        val domainText = truncateDomain(badge.url, MAX_DOMAIN_CHARS)
        val domainY = titleY + domainPaint.textSize.toInt() + 4
        domainPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawText(
            domainText,
            titleX.toFloat(),
            domainY.toFloat(),
            domainPaint
        )

        // Draw explanation summary
        val explanationText = getExplanationSummary(badge.riskLevel)
        val explanationY = domainY + explanationPaint.textSize.toInt() + 8
        explanationPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawText(
            explanationText,
            titleX.toFloat(),
            explanationY.toFloat(),
            explanationPaint
        )

        // Draw buttons
        drawButton(
            canvas, viewDetailsButtonBounds, "View Details",
            0xFF22AA22.toInt(), alpha
        )
        drawButton(
            canvas, allowDomainButtonBounds, "Allow Domain",
            0xFFFF8800.toInt(), alpha
        )
        drawDismissButton(canvas, dismissButtonBounds, alpha)

        canvas.restore()
    }

    // ── Positioning ────────────────────────────────────────────────────────────

    private fun positionPopup(
        badge: BadgePositionManager.BadgeState,
        screenWidth: Int,
        screenHeight: Int
    ) {
        var x = badge.badgeBounds.right + 12
        var y = badge.badgeBounds.bottom + 12

        if (x + popupWidth > screenWidth) {
            x = badge.badgeBounds.left - popupWidth - 12
        }

        if (x < 0) {
            x = maxOf(8, (badge.badgeBounds.centerX() - popupWidth / 2))
        }

        if (y + popupHeight > screenHeight) {
            y = badge.badgeBounds.top - popupHeight - 12
        }

        if (y < 0) {
            y = 8
        }

        popupX = x
        popupY = y
        popupBounds = Rect(x, y, x + popupWidth, y + popupHeight)
    }

    private fun calculateButtonBounds() {
        val buttonY = popupY + popupHeight - padding - buttonHeight
        val buttonWidth = (popupWidth - padding * 3) / 2

        viewDetailsButtonBounds = RectF(
            popupX + padding,
            buttonY,
            popupX + padding + buttonWidth,
            buttonY + buttonHeight
        )

        allowDomainButtonBounds = RectF(
            popupX + padding + buttonWidth + padding,
            buttonY,
            popupX + padding + buttonWidth * 2 + padding,
            buttonY + buttonHeight
        )

        dismissButtonBounds = RectF(
            popupX + popupWidth - dismissSize - 8f,
            popupY + 8f,
            popupX + popupWidth - 8f,
            popupY + dismissSize + 8f
        )
    }

    // ── Button Drawing ─────────────────────────────────────────────────────────

    private fun drawButton(
        canvas: Canvas,
        bounds: RectF,
        text: String,
        color: Int,
        alpha: Float
    ) {
        buttonPaint.color = color
        buttonPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawRoundRect(bounds, buttonCornerRadius, buttonCornerRadius, buttonPaint)

        buttonTextPaint.alpha = (alpha * 0xFF).toInt()
        val textX = bounds.centerX()
        val textY = bounds.centerY() + buttonTextPaint.textSize / 3
        canvas.drawText(text, textX, textY, buttonTextPaint)
    }

    private fun drawDismissButton(
        canvas: Canvas,
        bounds: RectF,
        alpha: Float
    ) {
        dismissButtonPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawRoundRect(bounds, 8f, 8f, dismissButtonPaint)

        dismissButtonTextPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawText(
            "✕",
            bounds.centerX(),
            bounds.centerY() + dismissButtonTextPaint.textSize / 3,
            dismissButtonTextPaint
        )
    }

    // ── Helpers ────────────────────────────────────────────────────────────────

    private fun getRiskLevelTitle(riskLevel: String): String {
        return when (riskLevel) {
            BadgePositionManager.RISK_SAFE -> "Safe URL"
            BadgePositionManager.RISK_LOW -> "Low Risk"
            BadgePositionManager.RISK_MEDIUM -> "Suspicious URL"
            BadgePositionManager.RISK_HIGH -> "Dangerous URL"
            BadgePositionManager.RISK_CRITICAL -> "Critical Threat"
            BadgePositionManager.RISK_PENDING -> "Scanning..."
            BadgePositionManager.RISK_BLOCKED -> "Blocked URL"
            else -> "Unknown"
        }
    }

    fun getBounds(): Rect? {
        return if (isVisible) Rect(popupBounds) else null
    }

    private fun getExplanationSummary(riskLevel: String): String {
        return when (riskLevel) {
            BadgePositionManager.RISK_SAFE -> "This URL appears to be safe"
            BadgePositionManager.RISK_LOW -> "Minor risk indicators detected"
            BadgePositionManager.RISK_MEDIUM -> "Multiple suspicious signals found"
            BadgePositionManager.RISK_HIGH -> "High confidence phishing URL"
            BadgePositionManager.RISK_CRITICAL -> "Critical threat — do not open"
            BadgePositionManager.RISK_PENDING -> "Scanning this URL..."
            BadgePositionManager.RISK_BLOCKED -> "This URL has been blocked"
            else -> "Unknown risk level"
        }
    }

    private fun truncateDomain(url: String, maxChars: Int): String {
        val domain = try {
            val uri = java.net.URI(url.trim())
            uri.host?.lowercase() ?: url
        } catch (e: Exception) {
            url
        }

        return if (domain.length > maxChars) {
            domain.take(maxChars - 3) + "..."
        } else {
            domain
        }
    }
}
