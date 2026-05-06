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

    // ── Layout Constants ───────────────────────────────────────────────────────

    companion object {
        /** Popup width in pixels. */
        const val POPUP_WIDTH = 280

        /** Popup height in pixels. */
        const val POPUP_HEIGHT = 180

        /** Padding inside the popup. */
        private const val PADDING = 12f

        /** Corner radius for the popup background. */
        private const val CORNER_RADIUS = 12f

        /** Badge size in the popup. */
        private const val POPUP_BADGE_SIZE = 32

        /** Button height. */
        private const val BUTTON_HEIGHT = 36f

        /** Button corner radius. */
        private const val BUTTON_CORNER_RADIUS = 6f

        /** Auto-dismiss timeout in milliseconds. */
        private const val AUTO_DISMISS_MS = 15_000L

        /** Fade animation duration in milliseconds. */
        private const val FADE_DURATION_MS = 200L

        /** Maximum domain characters to display. */
        private const val MAX_DOMAIN_CHARS = 40
    }

    // ── State ──────────────────────────────────────────────────────────────────

    /** The popup bounds on screen. */
    private var popupBounds = Rect()

    /** The popup position (top-left corner). */
    private var popupX: Int = 0
    private var popupY: Int = 0

    /** Current alpha for fade animation. */
    private var currentAlpha: Float = 1.0f

    /** Whether the popup is currently visible. */
    var isVisible: Boolean = false
        private set

    /** Whether the popup is in the process of being dismissed. */
    private var isDismissing: Boolean = false

    /** The current badge data being displayed. */
    private var currentBadge: BadgePositionManager.BadgeState? = null

    /** Handler for auto-dismiss. */
    private val autoDismissHandler = Handler(Looper.getMainLooper())

    /** Auto-dismiss runnable. */
    private val autoDismissRunnable = Runnable { dismiss() }

    // ── Paint Objects ──────────────────────────────────────────────────────────

    private val backgroundPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0xF0FFFFFF.toInt()  // White with slight transparency
    }

    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = 0xFFCCCCCC.toInt()
        strokeWidth = 1f
    }

    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0x22000000.toInt()
    }

    private val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF333333.toInt()
        textSize = 14f
        typeface = Typeface.DEFAULT_BOLD
    }

    private val domainPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF666666.toInt()
        textSize = 12f
    }

    private val explanationPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF444444.toInt()
        textSize = 11f
    }

    private val buttonPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val buttonTextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 12f
        typeface = Typeface.DEFAULT_BOLD
        textAlign = Paint.Align.CENTER
    }

    private val dismissButtonPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0xFFEEEEEE.toInt()
    }

    private val dismissButtonTextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF666666.toInt()
        textSize = 12f
        textAlign = Paint.Align.CENTER
    }

    // ── Button Bounds ──────────────────────────────────────────────────────────

    private var viewDetailsButtonBounds = RectF()
    private var allowDomainButtonBounds = RectF()
    private var dismissButtonBounds = RectF()

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    /**
     * Show the popup at the given position with the given badge data.
     *
     * @param badge The badge state to display.
     * @param screenWidth The screen width for positioning.
     * @param screenHeight The screen height for positioning.
     */
    fun show(
        badge: BadgePositionManager.BadgeState,
        screenWidth: Int,
        screenHeight: Int
    ) {
        currentBadge = badge
        isVisible = true
        isDismissing = false
        currentAlpha = 1.0f

        // Position the popup near the badge
        positionPopup(badge, screenWidth, screenHeight)

        // Calculate button positions
        calculateButtonBounds()

        // Start auto-dismiss timer
        autoDismissHandler.removeCallbacks(autoDismissRunnable)
        autoDismissHandler.postDelayed(autoDismissRunnable, AUTO_DISMISS_MS)

        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Showing popup for ${badge.url} at ($popupX, $popupY)")
        }
    }

    /**
     * Dismiss the popup with a fade animation.
     */
    fun dismiss() {
        if (!isVisible || isDismissing) return

        isDismissing = true
        autoDismissHandler.removeCallbacks(autoDismissRunnable)

        // Fade out animation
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

    /**
     * Handle a touch event on the popup.
     *
     * @param event The touch event.
     * @return true if the touch was handled by the popup.
     */
    fun handleTouchEvent(event: MotionEvent): Boolean {
        if (!isVisible || currentBadge == null) return false

        if (event.action == MotionEvent.ACTION_UP) {
            val x = event.x
            val y = event.y

            // Check if touch is within popup bounds
            if (!popupBounds.contains(x.toInt(), y.toInt())) {
                dismiss()
                return true
            }

            // Check button taps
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

        return true  // Consume all touch events while visible
    }

    // ── Rendering ──────────────────────────────────────────────────────────────

    /**
     * Render the popup on the given canvas.
     *
     * @param canvas The canvas to render on.
     */
    fun render(canvas: Canvas) {
        if (!isVisible || currentBadge == null) return

        val badge = currentBadge!!
        val alpha = currentAlpha

        // Save canvas state for alpha
        canvas.saveLayerAlpha(
            popupBounds.left.toFloat(),
            popupBounds.top.toFloat(),
            popupBounds.right.toFloat(),
            popupBounds.bottom.toFloat(),
            (alpha * 255).toInt()
        )

        // Draw shadow
        shadowPaint.alpha = (alpha * 0x22).toInt()
        canvas.drawRoundRect(
            (popupX + 2).toFloat(),
            (popupY + 2).toFloat(),
            (popupX + POPUP_WIDTH + 2).toFloat(),
            (popupY + POPUP_HEIGHT + 2).toFloat(),
            CORNER_RADIUS, CORNER_RADIUS,
            shadowPaint
        )

        // Draw background
        backgroundPaint.alpha = (alpha * 0xF0).toInt()
        canvas.drawRoundRect(
            popupX.toFloat(), popupY.toFloat(),
            (popupX + POPUP_WIDTH).toFloat(),
            (popupY + POPUP_HEIGHT).toFloat(),
            CORNER_RADIUS, CORNER_RADIUS,
            backgroundPaint
        )

        // Draw border
        borderPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawRoundRect(
            popupX.toFloat(), popupY.toFloat(),
            (popupX + POPUP_WIDTH).toFloat(),
            (popupY + POPUP_HEIGHT).toFloat(),
            CORNER_RADIUS, CORNER_RADIUS,
            borderPaint
        )

        // Draw risk level badge
        val badgeLeft = popupX + PADDING.toInt()
        val badgeTop = popupY + PADDING.toInt()
        val badgeRect = Rect(
            badgeLeft, badgeTop,
            badgeLeft + POPUP_BADGE_SIZE,
            badgeTop + POPUP_BADGE_SIZE
        )
        badgeRenderer.renderBadge(canvas, badgeRect, badge.riskLevel)

        // Draw title (risk level text)
        val titleX = badgeRect.right + PADDING.toInt()
        val titleY = badgeTop + titlePaint.textSize.toInt()
        titlePaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawText(
            getRiskLevelTitle(badge.riskLevel),
            titleX.toFloat(),
            titleY.toFloat(),
            titlePaint
        )

        // Draw domain (truncated)
        val domainText = truncateDomain(badge.url, MAX_DOMAIN_CHARS)
        val domainY = titleY + domainPaint.textSize.toInt() + 2
        domainPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawText(
            domainText,
            titleX.toFloat(),
            domainY.toFloat(),
            domainPaint
        )

        // Draw explanation summary (1 line)
        val explanationText = getExplanationSummary(badge.riskLevel)
        val explanationY = domainY + explanationPaint.textSize.toInt() + 4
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

    /**
     * Position the popup near the badge.
     *
     * The popup is positioned below the badge by default, but may be
     * repositioned if it would go off screen.
     *
     * @param badge The badge state to position near.
     * @param screenWidth The screen width.
     * @param screenHeight The screen height.
     */
    private fun positionPopup(
        badge: BadgePositionManager.BadgeState,
        screenWidth: Int,
        screenHeight: Int
    ) {
        // Default: position below and to the right of the badge
        var x = badge.badgeBounds.right + 8
        var y = badge.badgeBounds.bottom + 8

        // Right edge: shift left if popup would go off screen
        if (x + POPUP_WIDTH > screenWidth) {
            x = badge.badgeBounds.left - POPUP_WIDTH - 8
        }

        // Left edge: if still off screen, center on badge
        if (x < 0) {
            x = maxOf(4, (badge.badgeBounds.centerX() - POPUP_WIDTH / 2))
        }

        // Bottom edge: shift up if popup would go off screen bottom
        if (y + POPUP_HEIGHT > screenHeight) {
            y = badge.badgeBounds.top - POPUP_HEIGHT - 8
        }

        // Top edge: if still off screen, place at top
        if (y < 0) {
            y = 4
        }

        popupX = x
        popupY = y
        popupBounds = Rect(x, y, x + POPUP_WIDTH, y + POPUP_HEIGHT)
    }

    /**
     * Calculate button bounds within the popup.
     */
    private fun calculateButtonBounds() {
        val buttonY = popupY + POPUP_HEIGHT - PADDING.toInt() - BUTTON_HEIGHT.toInt()
        val buttonWidth = (POPUP_WIDTH - PADDING.toInt() * 3) / 2

        // View Details button (left)
        viewDetailsButtonBounds = RectF(
            popupX + PADDING,
            buttonY.toFloat(),
            popupX + PADDING + buttonWidth,
            buttonY + BUTTON_HEIGHT
        )

        // Allow Domain button (right)
        allowDomainButtonBounds = RectF(
            popupX + PADDING + buttonWidth + PADDING,
            buttonY.toFloat(),
            popupX + PADDING + buttonWidth * 2 + PADDING,
            buttonY + BUTTON_HEIGHT
        )

        // Dismiss button (small X in top-right corner)
        val dismissSize = 24f
        dismissButtonBounds = RectF(
            popupX + POPUP_WIDTH - dismissSize - 4f,
            popupY + 4f,
            popupX + POPUP_WIDTH - 4f,
            popupY + dismissSize + 4f
        )
    }

    // ── Button Drawing ─────────────────────────────────────────────────────────

    /**
     * Draw a button with text.
     */
    private fun drawButton(
        canvas: Canvas,
        bounds: RectF,
        text: String,
        color: Int,
        alpha: Float
    ) {
        buttonPaint.color = color
        buttonPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawRoundRect(bounds, BUTTON_CORNER_RADIUS, BUTTON_CORNER_RADIUS, buttonPaint)

        buttonTextPaint.alpha = (alpha * 0xFF).toInt()
        val textX = bounds.centerX()
        val textY = bounds.centerY() + buttonTextPaint.textSize / 3
        canvas.drawText(text, textX, textY, buttonTextPaint)
    }

    /**
     * Draw the dismiss button (X).
     */
    private fun drawDismissButton(
        canvas: Canvas,
        bounds: RectF,
        alpha: Float
    ) {
        dismissButtonPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawRoundRect(bounds, 4f, 4f, dismissButtonPaint)

        dismissButtonTextPaint.alpha = (alpha * 0xFF).toInt()
        canvas.drawText(
            "✕",
            bounds.centerX(),
            bounds.centerY() + dismissButtonTextPaint.textSize / 3,
            dismissButtonTextPaint
        )
    }

    // ── Helpers ────────────────────────────────────────────────────────────────

    /**
     * Get the title text for a risk level.
     */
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

    /**
     * Get the current popup bounding box on screen.
     *
     * Used by the overlay view for dirty-region clipping so that only
     * the popup area is redrawn, not the full screen.
     *
     * @return The popup bounds Rect, or null if the popup is not visible.
     */
    fun getBounds(): Rect? {
        return if (isVisible) Rect(popupBounds) else null
    }

    /**
     * Get a one-line explanation summary for a risk level.
     */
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

    /**
     * Truncate a domain for display.
     *
     * Extracts the domain from a URL and truncates it to maxChars.
     *
     * @param url The URL to extract and truncate the domain from.
     * @param maxChars Maximum characters to display.
     * @return Truncated domain string.
     */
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
