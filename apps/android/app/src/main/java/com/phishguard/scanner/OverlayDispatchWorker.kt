package com.phishguard.scanner

import android.content.Context
import android.content.Intent
import com.phishguard.scanner.BadgePositionManager
import java.util.*

/**
 * Handles dispatching badge updates to the overlay service.
 * Zero-latency path for visual updates.
 * 
 * AGENT_ANDROID — Sprint 18: Architectural Split (Issue 7)
 */
class OverlayDispatchWorker(private val context: Context) {
    private val TAG = "OverlayDispatchWorker"

    fun dispatch(urls: List<ScreenUrlPosition>, results: List<ScannerService.ScanResult?>, force: Boolean = false) {
        if (urls.isEmpty()) {
            if (force) {
                context.startService(Intent(context, ThreatBadgeOverlayService::class.java).apply {
                    action = ThreatBadgeOverlayService.ACTION_CLEAR_ALL
                })
            }
            return
        }

        val displayMetrics = context.resources.displayMetrics
        val screenWidth = displayMetrics.widthPixels.coerceAtLeast(1)
        val screenHeight = displayMetrics.heightPixels.coerceAtLeast(1)

        val positionIds = ArrayList<String>()
        val urlsList = ArrayList<String>()
        val packagesList = ArrayList<String>()
        val leftsList = ArrayList<Int>()
        val topsList = ArrayList<Int>()
        val rightsList = ArrayList<Int>()
        val bottomsList = ArrayList<Int>()
        val riskLevelsList = ArrayList<String>()

        urls.forEachIndexed { index, position ->
            positionIds.add(buildBadgePositionId(position, index))
            urlsList.add(position.url)
            packagesList.add(position.sourcePackage)
            leftsList.add(position.bounds.left)
            topsList.add(position.bounds.top)
            rightsList.add(position.bounds.right)
            bottomsList.add(position.bounds.bottom)
            riskLevelsList.add(mapRiskLevelToBadgeLevel(results.getOrNull(index)?.riskLevel))
        }

        context.startService(Intent(context, ThreatBadgeOverlayService::class.java).apply {
            action = ThreatBadgeOverlayService.ACTION_BATCH_UPDATE
            putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_WIDTH, screenWidth)
            putExtra(ThreatBadgeOverlayService.EXTRA_SCREEN_HEIGHT, screenHeight)
            putStringArrayListExtra(ThreatBadgeOverlayService.EXTRA_POSITION_IDS, positionIds)
            putStringArrayListExtra(ThreatBadgeOverlayService.EXTRA_URLS, urlsList)
            putStringArrayListExtra(ThreatBadgeOverlayService.EXTRA_PACKAGES, packagesList)
            putIntegerArrayListExtra(ThreatBadgeOverlayService.EXTRA_LEFTS, leftsList)
            putIntegerArrayListExtra(ThreatBadgeOverlayService.EXTRA_TOPS, topsList)
            putIntegerArrayListExtra(ThreatBadgeOverlayService.EXTRA_RIGHTS, rightsList)
            putIntegerArrayListExtra(ThreatBadgeOverlayService.EXTRA_BOTTOMS, bottomsList)
            putStringArrayListExtra(ThreatBadgeOverlayService.EXTRA_RISK_LEVELS, riskLevelsList)
        })
    }

    private fun buildBadgePositionId(position: ScreenUrlPosition, index: Int): String {
        return "${position.sourcePackage}:${position.url}:$index"
    }

    private fun mapRiskLevelToBadgeLevel(riskLevel: String?): String {
        return when (riskLevel?.uppercase()) {
            "SAFE", "ALLOWED" -> BadgePositionManager.RISK_SAFE
            "LOW" -> BadgePositionManager.RISK_LOW
            "MEDIUM", "SUSPICIOUS" -> BadgePositionManager.RISK_MEDIUM
            "HIGH" -> BadgePositionManager.RISK_HIGH
            "CRITICAL", "DANGEROUS" -> BadgePositionManager.RISK_CRITICAL
            "BLOCKED" -> BadgePositionManager.RISK_BLOCKED
            else -> BadgePositionManager.RISK_PENDING
        }
    }
}
