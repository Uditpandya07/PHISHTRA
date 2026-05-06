/**
 * App-specific URL extraction from encrypted chat app notifications.
 *
 * AGENT_ANDROID — Sprint 16: Enhanced notification listener for encrypted chat apps (S16-T1)
 *
 * Provides per-app notification parsing logic for end-to-end encrypted messaging
 * apps (WhatsApp, Signal, Telegram, Facebook Messenger, SMS/Messages). Each app
 * formats notifications differently, and this extractor handles the unique
 * structure of each app's notification payload.
 *
 * # Supported Apps
 *
 * - WhatsApp: URLs in notification body (message preview), title (sender name)
 * - Signal: URLs in notification body (message preview)
 * - Telegram: URLs in notification title and body
 * - Facebook Messenger: URLs in notification body
 * - SMS/Messages: URLs in notification body
 *
 * # Privacy
 *
 * - Raw notification content is NEVER stored in the database, logs, or
 *   shared preferences (RULE-P3, RULE-P5).
 * - Extracted URLs are immediately discarded from memory after the scan
 *   result is received.
 * - Debug logging of notification content is only enabled in debug builds.
 * - Release builds never log notification content.
 */
package com.phishguard.scanner

import android.app.Notification
import android.service.notification.StatusBarNotification
import android.util.Log
import com.phishguard.BuildConfig
import java.util.regex.Pattern

/**
 * Extracts URLs from encrypted chat app notifications with app-specific parsing.
 *
 * Each messaging app formats notifications differently:
 * - WhatsApp uses MessagingStyle with title=sender, text=message preview
 * - Signal uses MessagingStyle with title=sender, text=message preview
 * - Telegram uses BigTextStyle with title=app name, text=message preview
 * - Messenger uses MessagingStyle with title=sender, text=message preview
 * - SMS/Messages uses MessagingStyle with title=sender, text=message preview
 *
 * This class handles all these formats and extracts URLs from the appropriate
 * notification fields for each app.
 */
class EncryptedChatUrlExtractor {

    private val TAG = "EncryptedChatUrlExtractor"

    /**
     * URL regex pattern optimized for notification text.
     *
     * Handles:
     * - Standard http/https URLs
     * - URLs with query parameters, fragments, ports
     * - URLs with authentication
     * - URLs with special characters
     * - Internationalized domain names (Unicode characters)
     * - URLs in non-Latin scripts
     *
     * The pattern is case-insensitive and matches URLs that may be
     * surrounded by punctuation, whitespace, emoji, or other text.
     */
    private val urlPattern: Pattern = Pattern.compile(
        "https?://[\\w\\-._~:/?#\\[\\]@!$&'()*+,;=%\\p{L}]+[\\w\\-~\\p{L}]",
        Pattern.CASE_INSENSITIVE
    )

    /**
     * Known encrypted chat app package names.
     */
    companion object {
        /** Characters that are likely trailing punctuation, not part of the URL. */
        private val TRAILING_PUNCTUATION = setOf(
            '.', ',', '!', '?', ';', ':',
            ')', ']', '}', '>',
            '\'', '"', '`',
            '\uD83C'..'\uDFFF' // Emoji range start characters
        )

        val WHATSAPP_PACKAGES = setOf("com.whatsapp", "com.whatsapp.w4b")
        val SIGNAL_PACKAGES = setOf("org.thoughtcrime.securesms", "org.signal.signal")
        val TELEGRAM_PACKAGES = setOf("org.telegram.messenger", "org.telegram.plus")
        val MESSENGER_PACKAGES = setOf("com.facebook.orca", "com.facebook.mlite")
        val SMS_PACKAGES = setOf(
            "com.google.android.apps.messaging",
            "com.android.mms",
            "com.android.messaging",
            "com.samsung.android.messaging",
            "com.microsoft.android.smsorganizer"
        )

        /** All known encrypted chat and messaging app packages. */
        val ALL_ENCRYPTED_CHAT_PACKAGES = WHATSAPP_PACKAGES +
                SIGNAL_PACKAGES +
                TELEGRAM_PACKAGES +
                MESSENGER_PACKAGES +
                SMS_PACKAGES

        /**
         * Check if a package name belongs to a known encrypted chat app.
         */
        fun isEncryptedChatApp(packageName: String): Boolean {
            return packageName in ALL_ENCRYPTED_CHAT_PACKAGES
        }

        /**
         * Get a human-readable display name for a package.
         */
        fun getAppDisplayName(packageName: String): String = when (packageName) {
            in WHATSAPP_PACKAGES -> "WhatsApp"
            in SIGNAL_PACKAGES -> "Signal"
            in TELEGRAM_PACKAGES -> "Telegram"
            in MESSENGER_PACKAGES -> "Messenger"
            in SMS_PACKAGES -> "Messages"
            else -> packageName
        }
    }

    /**
     * Extract URLs from a notification with app-specific parsing.
     *
     * Uses the appropriate extraction strategy based on the source app.
     * Falls back to generic extraction for unknown apps.
     *
     * @param sbn The StatusBarNotification to extract URLs from.
     * @return A set of unique URLs found in the notification.
     */
    fun extractUrls(sbn: StatusBarNotification): Set<String> {
        val packageName = sbn.packageName
        val urls = mutableSetOf<String>()

        when {
            packageName in WHATSAPP_PACKAGES -> urls.addAll(extractFromWhatsApp(sbn))
            packageName in SIGNAL_PACKAGES -> urls.addAll(extractFromSignal(sbn))
            packageName in TELEGRAM_PACKAGES -> urls.addAll(extractFromTelegram(sbn))
            packageName in MESSENGER_PACKAGES -> urls.addAll(extractFromMessenger(sbn))
            packageName in SMS_PACKAGES -> urls.addAll(extractFromSms(sbn))
            else -> urls.addAll(extractGeneric(sbn))
        }

        // Debug-only logging (never log notification content in release)
        if (BuildConfig.DEBUG) {
            Log.d(TAG, "Extracted ${urls.size} unique URL(s) from " +
                    "${getAppDisplayName(packageName)} notification " +
                    "(pkg=$packageName, id=${sbn.id})")
        }

        return urls
    }

    /**
     * Extract URLs from a WhatsApp notification.
     *
     * WhatsApp uses MessagingStyle notifications with:
     * - EXTRA_TITLE: sender name (e.g., "John Doe")
     * - EXTRA_TEXT: message preview (may contain URL)
     * - MessagingStyle messages: individual messages in a group
     *
     * URLs are typically in the message preview text. Group chat
     * notifications may have the format "[Sender]: Message text".
     */
    private fun extractFromWhatsApp(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from body text (message preview) — primary source
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        if (text != null) {
            urls.addAll(findUrlsInText(text))
        }

        // Extract from MessagingStyle messages
        urls.addAll(extractFromMessagingStyle(sbn))

        // Extract from title (may contain sender name with URL in group chats)
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        if (title != null) {
            urls.addAll(findUrlsInText(title))
        }

        // Extract from big text (expanded notification)
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        if (bigText != null) {
            urls.addAll(findUrlsInText(bigText))
        }

        return urls
    }

    /**
     * Extract URLs from a Signal notification.
     *
     * Signal uses MessagingStyle notifications with:
     * - EXTRA_TITLE: sender name
     * - EXTRA_TEXT: message preview (may contain URL)
     * - MessagingStyle messages: individual messages
     *
     * Signal notifications may also include:
     * - EXTRA_SUB_TEXT: additional context
     * - EXTRA_INFO_TEXT: reply information
     */
    private fun extractFromSignal(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from body text (message preview) — primary source
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        if (text != null) {
            urls.addAll(findUrlsInText(text))
        }

        // Extract from MessagingStyle messages
        urls.addAll(extractFromMessagingStyle(sbn))

        // Extract from sub text
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()
        if (subText != null) {
            urls.addAll(findUrlsInText(subText))
        }

        // Extract from info text
        val infoText = extras.getCharSequence(Notification.EXTRA_INFO_TEXT)?.toString()
        if (infoText != null) {
            urls.addAll(findUrlsInText(infoText))
        }

        return urls
    }

    /**
     * Extract URLs from a Telegram notification.
     *
     * Telegram uses BigTextStyle notifications with:
     * - EXTRA_TITLE: app name or chat name
     * - EXTRA_TEXT: message preview (may contain URL)
     * - EXTRA_BIG_TEXT: full message content (may contain URL)
     *
     * Telegram group chat notifications may have format:
     * "[Chat Name]\n[Sender]: Message text with URL"
     */
    private fun extractFromTelegram(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from body text (message preview) — primary source
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        if (text != null) {
            urls.addAll(findUrlsInText(text))
        }

        // Extract from big text (expanded notification — full message)
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        if (bigText != null) {
            urls.addAll(findUrlsInText(bigText))
        }

        // Extract from title (chat name — may contain URL in some cases)
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        if (title != null) {
            urls.addAll(findUrlsInText(title))
        }

        // Extract from MessagingStyle messages (Telegram may use this on some versions)
        urls.addAll(extractFromMessagingStyle(sbn))

        return urls
    }

    /**
     * Extract URLs from a Facebook Messenger notification.
     *
     * Messenger uses MessagingStyle notifications with:
     * - EXTRA_TITLE: sender name
     * - EXTRA_TEXT: message preview (may contain URL)
     * - MessagingStyle messages: individual messages
     *
     * Messenger may also include:
     * - EXTRA_SUB_TEXT: "X new messages" summary
     * - EXTRA_BIG_TEXT: multiple messages concatenated
     */
    private fun extractFromMessenger(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from body text (message preview) — primary source
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        if (text != null) {
            urls.addAll(findUrlsInText(text))
        }

        // Extract from MessagingStyle messages
        urls.addAll(extractFromMessagingStyle(sbn))

        // Extract from big text (multiple messages)
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        if (bigText != null) {
            urls.addAll(findUrlsInText(bigText))
        }

        // Extract from sub text (summary)
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()
        if (subText != null) {
            urls.addAll(findUrlsInText(subText))
        }

        return urls
    }

    /**
     * Extract URLs from an SMS/Messages notification.
     *
     * SMS apps use MessagingStyle notifications with:
     * - EXTRA_TITLE: sender name or phone number
     * - EXTRA_TEXT: message preview (may contain URL)
     * - MessagingStyle messages: individual messages
     *
     * SMS notifications may also include:
     * - EXTRA_SUB_TEXT: "X new messages" summary
     * - Messages from unknown senders may have phone numbers as title
     */
    private fun extractFromSms(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from body text (message preview) — primary source
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        if (text != null) {
            urls.addAll(findUrlsInText(text))
        }

        // Extract from MessagingStyle messages
        urls.addAll(extractFromMessagingStyle(sbn))

        // Extract from big text (full message)
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        if (bigText != null) {
            urls.addAll(findUrlsInText(bigText))
        }

        // Extract from sub text (summary)
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()
        if (subText != null) {
            urls.addAll(findUrlsInText(subText))
        }

        return urls
    }

    /**
     * Extract URLs from MessagingStyle notification messages.
     *
     * Android's MessagingStyle allows multiple messages in a single
     * notification. Each message has its own text content that may
     * contain URLs. This method extracts URLs from all messages
     * in a MessagingStyle notification.
     *
     * @param sbn The StatusBarNotification to extract from.
     * @return A set of unique URLs found in MessagingStyle messages.
     */
    private fun extractFromMessagingStyle(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()

        try {
            val extras = sbn.notification.extras

            // Check for MessagingStyle messages
            val messages = extras.getParcelableArray(
                Notification.EXTRA_MESSAGES
            )

            if (messages != null) {
                for (message in messages) {
                    if (message is android.app.Notification.MessagingStyle.Message) {
                        val messageText = message.text?.toString()
                        if (messageText != null) {
                            urls.addAll(findUrlsInText(messageText))
                        }
                    }
                }
            }

            // Also check for conversation title
            val conversationTitle = extras.getCharSequence(
                Notification.EXTRA_CONVERSATION_TITLE
            )?.toString()
            if (conversationTitle != null) {
                urls.addAll(findUrlsInText(conversationTitle))
            }
        } catch (e: Exception) {
            // MessagingStyle extraction is best-effort
            if (BuildConfig.DEBUG) {
                Log.w(TAG, "Failed to extract from MessagingStyle: ${e.message}")
            }
        }

        return urls
    }

    /**
     * Generic URL extraction for unknown apps.
     *
     * Falls back to extracting from standard notification fields:
     * title, body text, sub text, info text, and big text.
     *
     * @param sbn The StatusBarNotification to extract from.
     * @return A set of unique URLs found in the notification.
     */
    private fun extractGeneric(sbn: StatusBarNotification): Set<String> {
        val urls = mutableSetOf<String>()
        val extras = sbn.notification.extras

        // Extract from title
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        if (title != null) {
            urls.addAll(findUrlsInText(title))
        }

        // Extract from body text
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        if (text != null) {
            urls.addAll(findUrlsInText(text))
        }

        // Extract from sub text
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()
        if (subText != null) {
            urls.addAll(findUrlsInText(subText))
        }

        // Extract from info text
        val infoText = extras.getCharSequence(Notification.EXTRA_INFO_TEXT)?.toString()
        if (infoText != null) {
            urls.addAll(findUrlsInText(infoText))
        }

        // Extract from big text (expanded notification style)
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        if (bigText != null) {
            urls.addAll(findUrlsInText(bigText))
        }

        // Extract from MessagingStyle messages
        urls.addAll(extractFromMessagingStyle(sbn))

        return urls
    }

    /**
     * Find all http/https URLs in a text string.
     *
     * Handles:
     * - Multiple URLs in a single text
     * - URLs with trailing punctuation (periods, parentheses, etc.)
     * - URLs in mixed-language text with emoji
     * - URLs with special characters
     * - Truncated URLs (common in notification previews)
     *
     * @param text The text to search for URLs.
     * @return A list of unique URLs found in the text.
     */
    fun findUrlsInText(text: String): List<String> {
        if (text.isBlank()) return emptyList()

        val urls = mutableListOf<String>()
        val matcher = urlPattern.matcher(text)

        while (matcher.find()) {
            val url = matcher.group()

            // Clean trailing punctuation that might be part of surrounding text
            val cleanedUrl = cleanTrailingPunctuation(url)

            // Validate the extracted URL
            if (isValidUrl(cleanedUrl)) {
                urls.add(cleanedUrl)
            }
        }

        return urls.distinct()
    }

    /**
     * Validate that a string is a valid http/https URL.
     *
     * @param url The URL to validate.
     * @return true if the URL starts with http:// or https://.
     */
    private fun isValidUrl(url: String): Boolean {
        return url.startsWith("http://") || url.startsWith("https://")
    }

    /**
     * Clean trailing punctuation from a URL.
     *
     * Common trailing punctuation that should be removed:
     * - Periods (.) at end of sentence
     * - Commas (,) in lists
     * - Parentheses, brackets, angle brackets
     * - Exclamation/question marks
     * - Semicolons, colons
     * - Emoji and special characters
     *
     * @param url The URL to clean.
     * @return The URL with trailing punctuation removed.
     */
    private fun cleanTrailingPunctuation(url: String): String {
        var cleaned = url
        while (cleaned.isNotEmpty() && cleaned.last() in TRAILING_PUNCTUATION) {
            cleaned = cleaned.dropLast(1)
        }
        return cleaned
    }

}
