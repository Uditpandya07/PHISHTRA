package com.phishguard.e2e

import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.util.UUID

/**
 * Mock accessibility event helper for E2E testing.
 * Creates mock AccessibilityEvent and AccessibilityNodeInfo objects
 * to simulate screen content changes for testing the Accessibility Service.
 */
object MockAccessibilityEventHelper {

    /**
     * Creates a mock TYPE_WINDOW_CONTENT_CHANGED event with text nodes containing URLs.
     */
    fun createWindowContentChangedEvent(
        packageName: String = "com.whatsapp",
        textNodes: List<String> = listOf(
            "Hey, check this out: http://phishing.example.com/login"
        ),
        className: String = "android.widget.TextView"
    ): AccessibilityEvent {
        val event = AccessibilityEvent.obtain(
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
        )
        event.packageName = packageName
        event.source = createMockRootNode(packageName, textNodes, className)
        event.eventTime = System.currentTimeMillis()
        return event
    }

    /**
     * Creates a mock TYPE_WINDOW_STATE_CHANGED event (app switch).
     */
    fun createWindowStateChangedEvent(
        packageName: String = "com.whatsapp",
        textNodes: List<String> = emptyList()
    ): AccessibilityEvent {
        val event = AccessibilityEvent.obtain(
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
        )
        event.packageName = packageName
        if (textNodes.isNotEmpty()) {
            event.source = createMockRootNode(packageName, textNodes)
        }
        event.eventTime = System.currentTimeMillis()
        return event
    }

    /**
     * Creates a mock TYPE_VIEW_TEXT_CHANGED event (user typing).
     */
    fun createViewTextChangedEvent(
        packageName: String = "com.whatsapp",
        text: String = "http://phishing.example.com/login"
    ): AccessibilityEvent {
        val event = AccessibilityEvent.obtain(
            AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED
        )
        event.packageName = packageName
        event.text.add(text)
        event.eventTime = System.currentTimeMillis()
        return event
    }

    /**
     * Creates a mock root AccessibilityNodeInfo with child text nodes.
     */
    private fun createMockRootNode(
        packageName: String,
        textNodes: List<String>,
        className: String = "android.widget.TextView"
    ): AccessibilityNodeInfo {
        val rootNode = AccessibilityNodeInfo.obtain()
        rootNode.packageName = packageName
        rootNode.className = "android.widget.FrameLayout"
        rootNode.isVisibleToUser = true
        rootNode.isScrollable = false

        // Add a unique view ID to the root
        val rootViewIdResourceName = "com.phishguard.test:id/root_${UUID.randomUUID().toString().take(8)}"
        rootNode.viewIdResourceName = rootViewIdResourceName

        textNodes.forEachIndexed { index, text ->
            val childNode = AccessibilityNodeInfo.obtain()
            childNode.packageName = packageName
            childNode.className = className
            childNode.text = text
            childNode.isVisibleToUser = true
            childNode.isClickable = true
            childNode.isEnabled = true

            val viewIdResourceName = "com.phishguard.test:id/text_${index}_${UUID.randomUUID().toString().take(8)}"
            childNode.viewIdResourceName = viewIdResourceName

            // Set bounds on screen (simulating visible position)
            val bounds = android.graphics.Rect(0, 100 * index, 1080, 100 * index + 80)
            childNode.setBoundsInScreen(bounds)

            rootNode.addChild(childNode)
        }

        return rootNode
    }

    /**
     * Creates a mock AccessibilityNodeInfo tree with multiple text nodes
     * simulating a chat screen with multiple messages.
     */
    fun createChatScreenNode(
        packageName: String = "com.whatsapp",
        messages: List<Pair<String, String>> = listOf(
            "Friend" to "How are you?",
            "Me" to "I'm good!",
            "Friend" to "Check this: http://phishing.example.com/login"
        )
    ): AccessibilityNodeInfo {
        val rootNode = AccessibilityNodeInfo.obtain()
        rootNode.packageName = packageName
        rootNode.className = "android.widget.FrameLayout"
        rootNode.isVisibleToUser = true
        rootNode.isScrollable = true

        messages.forEachIndexed { index, (sender, message) ->
            // Sender name node
            val senderNode = AccessibilityNodeInfo.obtain()
            senderNode.packageName = packageName
            senderNode.className = "android.widget.TextView"
            senderNode.text = sender
            senderNode.isVisibleToUser = true
            senderNode.viewIdResourceName = "com.whatsapp:id/sender_$index"
            rootNode.addChild(senderNode)

            // Message text node
            val messageNode = AccessibilityNodeInfo.obtain()
            messageNode.packageName = packageName
            messageNode.className = "android.widget.TextView"
            messageNode.text = message
            messageNode.isVisibleToUser = true
            messageNode.viewIdResourceName = "com.whatsapp:id/message_$index"

            val bounds = android.graphics.Rect(0, 200 * index, 1080, 200 * index + 150)
            messageNode.setBoundsInScreen(bounds)

            rootNode.addChild(messageNode)
        }

        return rootNode
    }

    /**
     * Creates a mock AccessibilityNodeInfo with mixed-language text and emoji.
     */
    fun createMixedLanguageNode(
        packageName: String = "com.whatsapp",
        text: String = "Check this: http://phishing.example.com/login 🔗 यहाँ क्लिक करें"
    ): AccessibilityNodeInfo {
        val rootNode = AccessibilityNodeInfo.obtain()
        rootNode.packageName = packageName
        rootNode.className = "android.widget.FrameLayout"
        rootNode.isVisibleToUser = true

        val textNode = AccessibilityNodeInfo.obtain()
        textNode.packageName = packageName
        textNode.className = "android.widget.TextView"
        textNode.text = text
        textNode.isVisibleToUser = true
        textNode.viewIdResourceName = "com.whatsapp:id/mixed_text"

        val bounds = android.graphics.Rect(0, 0, 1080, 200)
        textNode.setBoundsInScreen(bounds)

        rootNode.addChild(textNode)
        return rootNode
    }

    /**
     * Creates a mock AccessibilityNodeInfo with no URLs (non-URL content).
     */
    fun createNonUrlNode(
        packageName: String = "com.whatsapp",
        text: String = "Hello, how are you?"
    ): AccessibilityNodeInfo {
        val rootNode = AccessibilityNodeInfo.obtain()
        rootNode.packageName = packageName
        rootNode.className = "android.widget.FrameLayout"
        rootNode.isVisibleToUser = true

        val textNode = AccessibilityNodeInfo.obtain()
        textNode.packageName = packageName
        textNode.className = "android.widget.TextView"
        textNode.text = text
        textNode.isVisibleToUser = true
        textNode.viewIdResourceName = "com.whatsapp:id/non_url_text"

        rootNode.addChild(textNode)
        return rootNode
    }

    /**
     * Creates a mock AccessibilityNodeInfo with multiple URLs in a single text node.
     */
    fun createMultipleUrlsNode(
        packageName: String = "com.whatsapp",
        text: String = "Check http://evil.com and http://phishing.example.com/login"
    ): AccessibilityNodeInfo {
        val rootNode = AccessibilityNodeInfo.obtain()
        rootNode.packageName = packageName
        rootNode.className = "android.widget.FrameLayout"
        rootNode.isVisibleToUser = true

        val textNode = AccessibilityNodeInfo.obtain()
        textNode.packageName = packageName
        textNode.className = "android.widget.TextView"
        textNode.text = text
        textNode.isVisibleToUser = true
        textNode.viewIdResourceName = "com.whatsapp:id/multi_url_text"

        val bounds = android.graphics.Rect(0, 0, 1080, 100)
        textNode.setBoundsInScreen(bounds)

        rootNode.addChild(textNode)
        return rootNode
    }
}
