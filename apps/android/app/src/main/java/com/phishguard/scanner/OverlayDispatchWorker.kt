package com.phishguard.scanner

import android.content.Context
import android.content.Intent
import android.graphics.Rect
import android.view.accessibility.AccessibilityNodeInfo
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
        // Filter out URLs that are no longer visible on screen or whose app is no longer in the foreground
        val filteredUrls = mutableListOf<ScreenUrlPosition>()
        val filteredResults = mutableListOf<ScannerService.ScanResult?>()

        var rootNode: AccessibilityNodeInfo? = null
        val activePackage = if (context is android.accessibilityservice.AccessibilityService) {
            try {
                rootNode = context.rootInActiveWindow
                rootNode?.packageName?.toString()
            } catch (e: Exception) {
                null
            }
        } else {
            null
        }

        urls.forEachIndexed { index, position ->
            val node = position.nodeReference
            val packageMatches = activePackage == null || activePackage == position.sourcePackage
            val isNodeVisible = node == null || !node.refresh() || node.isVisibleToUser

            if (packageMatches && isNodeVisible) {
                filteredUrls.add(position)
                filteredResults.add(results.getOrNull(index))
            }
        }

        val insideChat = rootNode?.let { hasComposeMessageField(it) } ?: false
        rootNode?.recycle()

        val urlsToUse = mutableListOf<ScreenUrlPosition>()
        val resultsToUse = mutableListOf<ScannerService.ScanResult?>()

        if (!insideChat && filteredUrls.isNotEmpty()) {
            val groupedIndices = mutableMapOf<String, MutableList<Int>>()
            filteredUrls.forEachIndexed { idx, pos ->
                val key = getListItemKey(pos)
                groupedIndices.computeIfAbsent(key) { mutableListOf() }.add(idx)
            }

            groupedIndices.values.forEach { indices ->
                var bestIdx = indices.first()
                var bestRiskPriority = -1

                for (idx in indices) {
                    val result = filteredResults.getOrNull(idx)
                    val riskLevel = result?.riskLevel?.uppercase() ?: ""
                    val priority = when (riskLevel) {
                        "BLOCKED" -> 5
                        "CRITICAL", "DANGEROUS" -> 4
                        "HIGH" -> 3
                        "MEDIUM", "SUSPICIOUS" -> 2
                        "LOW" -> 1
                        else -> 0
                    }
                    if (priority > bestRiskPriority) {
                        bestRiskPriority = priority
                        bestIdx = idx
                    }
                }

                urlsToUse.add(filteredUrls[bestIdx])
                resultsToUse.add(filteredResults[bestIdx])
            }
        } else {
            urlsToUse.addAll(filteredUrls)
            resultsToUse.addAll(filteredResults)
        }

        val overlayService = ThreatBadgeOverlayService.instance
        if (overlayService != null && overlayService.isRunning) {
            val manager = overlayService.badgePositionManager
            if (manager != null) {
                if (urlsToUse.isEmpty()) {
                    if (force || urls.isNotEmpty()) {
                        overlayService.handleClearAll()
                    }
                    return
                }

                val displayMetrics = context.resources.displayMetrics
                val screenWidth = displayMetrics.widthPixels.coerceAtLeast(1)
                val screenHeight = displayMetrics.heightPixels.coerceAtLeast(1)
                manager.setScreenDimensions(screenWidth, screenHeight)

                val currentPositions = mutableSetOf<String>()
                val firstPkg = urlsToUse.firstOrNull()?.sourcePackage

                urlsToUse.forEachIndexed { index, position ->
                    val positionId = buildBadgePositionId(position, index)
                    currentPositions.add(positionId)
                    val riskLevel = mapRiskLevelToBadgeLevel(resultsToUse.getOrNull(index)?.riskLevel)

                    if (position.sourcePackage != "com.android.systemui" && position.sourcePackage != context.packageName) {
                        val badge = manager.createOrUpdateBadge(
                            positionId = positionId,
                            url = position.url,
                            urlBounds = position.bounds,
                            sourcePackage = position.sourcePackage,
                            riskLevel = riskLevel.ifBlank { BadgePositionManager.RISK_PENDING }
                        )
                        badge.nodeReference = position.nodeReference
                    }
                }

                if (firstPkg != null) {
                    val allBadges = manager.getAllBadges()
                    for (b in allBadges) {
                        if (b.sourcePackage != firstPkg || b.positionId !in currentPositions) {
                            manager.removeBadge(b.positionId)
                        }
                    }
                }

                overlayService.updateOverlayState()
                overlayService.invalidateOverlay()
                return
            }
        }

        if (urlsToUse.isEmpty()) {
            if (force || urls.isNotEmpty()) {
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

        urlsToUse.forEachIndexed { index, position ->
            positionIds.add(buildBadgePositionId(position, index))
            urlsList.add(position.url)
            packagesList.add(position.sourcePackage)
            leftsList.add(position.bounds.left)
            topsList.add(position.bounds.top)
            rightsList.add(position.bounds.right)
            bottomsList.add(position.bounds.bottom)
            riskLevelsList.add(mapRiskLevelToBadgeLevel(resultsToUse.getOrNull(index)?.riskLevel))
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

    private fun hasComposeMessageField(node: AccessibilityNodeInfo?): Boolean {
        if (node == null) return false
        
        val isEditable = try { node.isEditable } catch (e: Exception) { false }
        if (isEditable) {
            val className = node.className?.toString() ?: ""
            val viewId = node.viewIdResourceName ?: ""
            val text = node.text?.toString() ?: ""
            val desc = node.contentDescription?.toString() ?: ""
            val combined = "$viewId $text $desc".lowercase()
            
            val isSearch = combined.contains("search") || className.contains("SearchView")
            if (!isSearch) {
                return true
            }
        }
        
        val childCount = try { node.childCount } catch (e: Exception) { 0 }
        for (i in 0 until childCount) {
            val child = try { node.getChild(i) } catch (e: Exception) { null } ?: continue
            val found = hasComposeMessageField(child)
            child.recycle()
            if (found) return true
        }
        return false
    }

    private fun getListItemKey(position: ScreenUrlPosition): String {
        val node = position.nodeReference ?: return position.url
        val listItemNode = findListItemNode(node) ?: return position.url
        
        val bounds = Rect()
        listItemNode.getBoundsInScreen(bounds)
        val key = "${position.sourcePackage}:${bounds.left},${bounds.top},${bounds.right},${bounds.bottom}"
        
        if (listItemNode != node) {
            listItemNode.recycle()
        }
        return key
    }

    private fun findListItemNode(node: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
        val nonNullNode = node ?: return null
        
        // 1. Try by scrollable parent
        var current: AccessibilityNodeInfo = nonNullNode
        while (true) {
            val parent = try { current.parent } catch (e: Exception) { null }
            if (parent == null) {
                break
            }
            
            val parentClass = parent.className?.toString() ?: ""
            val parentId = parent.viewIdResourceName ?: ""
            val isScrollable = try { parent.isScrollable } catch (e: Exception) { false }
            
            if (isScrollable || 
                parentClass.contains("RecyclerView") || 
                parentClass.contains("ListView") || 
                parentClass.contains("GridView") || 
                parentClass.contains("ScrollView") ||
                parentId.contains("list", ignoreCase = true) ||
                parentId.contains("recyclerview", ignoreCase = true)
            ) {
                parent.recycle()
                return current
            }
            
            if (current != nonNullNode) {
                current.recycle()
            }
            current = parent
        }
        if (current != nonNullNode) {
            current.recycle()
        }
        
        // 2. Fallback: Search for container, item, row, swipeable View IDs
        current = nonNullNode
        while (true) {
            val parent = try { current.parent } catch (e: Exception) { null }
            if (parent == null) {
                break
            }
            
            val parentId = parent.viewIdResourceName ?: ""
            if (parentId.contains("container", ignoreCase = true) ||
                parentId.contains("item", ignoreCase = true) ||
                parentId.contains("row", ignoreCase = true) ||
                parentId.contains("swipeable", ignoreCase = true)
            ) {
                if (current != nonNullNode) {
                    current.recycle()
                }
                return parent
            }
            
            if (current != nonNullNode) {
                current.recycle()
            }
            current = parent
        }
        if (current != nonNullNode) {
            current.recycle()
        }
        
        // If no match, return the original node reference itself
        return nonNullNode
    }
}
