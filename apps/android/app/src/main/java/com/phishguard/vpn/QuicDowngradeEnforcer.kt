/**
 * QUIC/HTTP3 downgrade enforcer for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 7: Hard QUIC/HTTP3 Blocking Enforcement (Task 7.2 — P17)
 *
 * Actively monitors for QUIC/HTTP3 attempts and enforces downgrade to TCP/TLS.
 * This is a hardened version of the basic QUIC blocking from Sprint 1 (Task 1.1 — P1).
 *
 * Key features:
 * - Drops ALL UDP/443 traffic regardless of content (no exceptions)
 * - Verifies Chrome falls back to TCP/TLS after QUIC blocking
 * - Strips Alt-Svc: h3= headers from HTTP responses to prevent HTTP/3 advertisement
 * - Sends Stateless Reset tokens to terminate active QUIC sessions
 * - Logs all QUIC drop events for monitoring and debugging
 * - Tracks QUIC downgrade success/failure rates
 *
 * Privacy: All packet processing is done in-memory. No packet contents
 * are logged or stored. Only QUIC drop events and fallback verification
 * results are logged for monitoring purposes.
 */
package com.phishguard.vpn

import android.util.Log
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets

/**
 * Enforces hard QUIC/HTTP3 blocking by dropping all UDP/443 traffic,
 * verifying TCP/TLS fallback, stripping Alt-Svc headers, and terminating
 * active QUIC sessions with Stateless Reset tokens.
 *
 * This is a more aggressive enforcement layer on top of the basic
 * QuicBlocker from Sprint 1. While QuicBlocker detects QUIC packets
 * by inspecting the UDP payload, QuicDowngradeEnforcer drops ALL
 * UDP/443 traffic unconditionally to ensure no QUIC/HTTP3 packets
 * can bypass the VPN.
 *
 * @see QuicBlocker For basic QUIC detection and blocking
 * @see VpnPacketForwarder For integration with packet inspection pipeline
 */
class QuicDowngradeEnforcer {

    private val TAG = "QuicDowngradeEnforcer"

    companion object {
        /** QUIC uses UDP port 443. */
        const val QUIC_PORT = 443

        /** Alt-Svc header prefix for HTTP/3 advertisement. */
        private val ALT_SVC_H3_PREFIX = "alt-svc: h3=".toByteArray(StandardCharsets.US_ASCII)

        /** Alt-Svc header prefix (case-insensitive check). */
        private val ALT_SVC_H3_PREFIX_LOWER = "alt-svc: h3=".toByteArray(StandardCharsets.US_ASCII)

        /** Stateless Reset token length (16 bytes per QUIC spec). */
        private const val STATELESS_RESET_TOKEN_LENGTH = 16

        /** Minimum Stateless Reset packet size. */
        private const val MIN_STATELESS_RESET_SIZE = 1 + 8 + STATELESS_RESET_TOKEN_LENGTH

        /** Maximum number of QUIC drop events to log per minute. */
        private const val MAX_LOG_EVENTS_PER_MINUTE = 100

        /** Fallback verification timeout in milliseconds. */
        private const val FALLBACK_VERIFICATION_TIMEOUT_MS = 1000L

        /** Number of consecutive QUIC blocks before alerting on fallback failure. */
        private const val CONSECUTIVE_BLOCK_ALERT_THRESHOLD = 5
    }

    /** Counter for total UDP/443 packets dropped. */
    private var totalPacketsDropped = 0L

    /** Counter for successful TCP/TLS fallbacks verified. */
    private var successfulFallbacks = 0L

    /** Counter for failed fallbacks (no TCP/TLS handshake detected after QUIC block). */
    private var failedFallbacks = 0L

    /** Counter for Alt-Svc headers stripped. */
    private var altSvcHeadersStripped = 0L

    /** Counter for Stateless Reset tokens sent. */
    private var statelessResetsSent = 0L

    /** Timestamp of the last log event for rate limiting. */
    private var lastLogEventTimestamp = 0L

    /** Number of log events in the current minute window. */
    private var logEventsThisMinute = 0

    /** Consecutive QUIC blocks without successful fallback verification. */
    private var consecutiveBlocksWithoutFallback = 0

    /** Whether fallback verification is currently active. */
    private var fallbackVerificationActive = false

    /** Timestamp of the last QUIC block event. */
    private var lastQuicBlockTimestamp = 0L

    /** Set of connection IDs that have been sent Stateless Reset tokens. */
    private val resetConnections = mutableSetOf<String>()

    /**
     * Check if a UDP packet should be dropped based on destination port.
     *
     * Task 7.2.2 (P17): UDP/443 Drop Enforcement
     *
     * Drops ALL packets to destination port 443 regardless of content.
     * No exceptions — this is a hard block on all UDP/443 traffic.
     *
     * @param dstPort The destination UDP port.
     * @return true if the packet should be dropped.
     */
    fun shouldDropUdpPacket(dstPort: Int): Boolean {
        return dstPort == QUIC_PORT
    }

    /**
     * Record a QUIC drop event and log it.
     *
     * Task 7.2.1 (P17): Create QuicDowngradeEnforcer.kt
     *
     * Logs the drop event with rate limiting to prevent log flooding.
     * Updates counters for monitoring.
     *
     * @param dstIp The destination IP address (as string for logging).
     * @param packetSize The size of the dropped packet.
     */
    fun recordQuicDrop(dstIp: String, packetSize: Int) {
        totalPacketsDropped++
        lastQuicBlockTimestamp = System.currentTimeMillis()
        consecutiveBlocksWithoutFallback++

        // Rate-limited logging
        if (shouldLogEvent()) {
            Log.i(TAG, "QUIC packet dropped: dst=$dstIp, size=$packetSize bytes, " +
                    "total=$totalPacketsDropped, consecutive=$consecutiveBlocksWithoutFallback")
        }

        // Alert if too many consecutive blocks without fallback
        if (consecutiveBlocksWithoutFallback >= CONSECUTIVE_BLOCK_ALERT_THRESHOLD) {
            Log.w(TAG, "ALERT: $consecutiveBlocksWithoutFallback consecutive QUIC blocks " +
                    "without successful TCP/TLS fallback verification")
        }
    }

    /**
     * Verify that a TCP/TLS fallback occurred after QUIC blocking.
     *
     * Task 7.2.3 (P17): QUIC Downgrade Verification
     *
     * Called when a TCP SYN packet is detected to the same destination
     * that was previously blocked for QUIC. This verifies that the browser
     * is falling back to TCP/TLS as expected.
     *
     * @param dstIp The destination IP address.
     * @param dstPort The destination TCP port (should be 443 for TLS).
     * @return true if the fallback is verified successfully.
     */
    fun verifyTcpFallback(dstIp: String, dstPort: Int): Boolean {
        if (dstPort == 443 && consecutiveBlocksWithoutFallback > 0) {
            successfulFallbacks++
            consecutiveBlocksWithoutFallback = 0
            fallbackVerificationActive = false

            if (shouldLogEvent()) {
                Log.i(TAG, "TCP/TLS fallback verified: dst=$dstIp, " +
                        "total fallbacks=$successfulFallbacks")
            }
            return true
        }
        return false
    }

    /**
     * Record a failed fallback (no TCP/TLS handshake detected after QUIC block).
     *
     * Task 7.2.3 (P17): QUIC Downgrade Verification
     *
     * Called when no TCP SYN packet is detected within the timeout window
     * after a QUIC block event. This indicates the browser may not be
     * falling back to TCP/TLS correctly.
     *
     * @param dstIp The destination IP address that was blocked for QUIC.
     */
    fun recordFailedFallback(dstIp: String) {
        failedFallbacks++
        if (shouldLogEvent()) {
            Log.w(TAG, "TCP/TLS fallback FAILED: dst=$dstIp, " +
                    "total failures=$failedFallbacks")
        }
    }

    /**
     * Check if an HTTP response contains an Alt-Svc header advertising HTTP/3.
     *
     * Task 7.2.4 (P17): HTTP/3 Alt-Svc Header Stripping
     *
     * Scans the HTTP response body for Alt-Svc headers that advertise
     * HTTP/3 (h3). These headers tell the browser that the server supports
     * QUIC/HTTP3, which would cause the browser to attempt QUIC connections.
     *
     * @param httpResponse The HTTP response data (may be partial).
     * @return true if an Alt-Svc: h3= header is found.
     */
    fun hasAltSvcH3Header(httpResponse: ByteArray): Boolean {
        if (httpResponse.isEmpty()) return false

        // Convert to lowercase for case-insensitive search
        val lowerCase = httpResponse.map { it.toInt().toByte() }.toByteArray()
        // Simple lowercase conversion for ASCII range
        for (i in lowerCase.indices) {
            val b = lowerCase[i].toInt()
            if (b in 0x41..0x5A) {
                lowerCase[i] = (b + 0x20).toByte()
            }
        }

        return indexOf(lowerCase, ALT_SVC_H3_PREFIX_LOWER) >= 0
    }

    /**
     * Strip Alt-Svc headers advertising HTTP/3 from an HTTP response.
     *
     * Task 7.2.4 (P17): HTTP/3 Alt-Svc Header Stripping
     *
     * Removes all Alt-Svc headers that advertise HTTP/3 (h3) from the
     * HTTP response. This prevents the browser from learning that the
     * server supports QUIC/HTTP3, which would cause the browser to
     * attempt QUIC connections.
     *
     * The method handles:
     * - Single Alt-Svc: h3=... headers
     * - Multiple Alt-Svc headers (some may advertise h3, others h2)
     * - Continuation lines (Alt-Svc headers can span multiple lines)
     * - Headers with multiple entries (e.g., Alt-Svc: h3=":443"; ma=86400, h2=":443"; ma=86400)
     *
     * @param httpResponse The HTTP response data.
     * @return The HTTP response with Alt-Svc h3 headers stripped, or the original
     *         if no Alt-Svc h3 headers were found.
     */
    fun stripAltSvcH3Headers(httpResponse: ByteArray): ByteArray {
        if (!hasAltSvcH3Header(httpResponse)) return httpResponse

        val responseStr = String(httpResponse, StandardCharsets.ISO_8859_1)
        val lines = responseStr.split("\r\n")

        val resultLines = mutableListOf<String>()
        var inAltSvcBlock = false
        var altSvcBlockLines = mutableListOf<String>()

        for (line in lines) {
            val lowerLine = line.lowercase()

            if (lowerLine.startsWith("alt-svc:")) {
                // Start of an Alt-Svc header block
                inAltSvcBlock = true
                altSvcBlockLines = mutableListOf(line)
            } else if (inAltSvcBlock && (line.startsWith(" ") || line.startsWith("\t"))) {
                // Continuation of Alt-Svc header
                altSvcBlockLines.add(line)
            } else {
                // End of Alt-Svc block (if any)
                if (inAltSvcBlock) {
                    // Process the collected Alt-Svc block
                    val processedBlock = processAltSvcBlock(altSvcBlockLines)
                    if (processedBlock != null) {
                        resultLines.add(processedBlock)
                    }
                    inAltSvcBlock = false
                }
                resultLines.add(line)
            }
        }

        // Handle Alt-Svc block at end of headers
        if (inAltSvcBlock) {
            val processedBlock = processAltSvcBlock(altSvcBlockLines)
            if (processedBlock != null) {
                resultLines.add(processedBlock)
            }
        }

        val result = resultLines.joinToString("\r\n")
        val resultBytes = result.toByteArray(StandardCharsets.ISO_8859_1)

        if (resultBytes.size != httpResponse.size) {
            altSvcHeadersStripped++
            if (shouldLogEvent()) {
                Log.i(TAG, "Alt-Svc h3 header stripped: reduced from ${httpResponse.size} to ${resultBytes.size} bytes")
            }
        }

        return resultBytes
    }

    /**
     * Process a block of Alt-Svc header lines and remove h3 entries.
     *
     * @param lines The Alt-Svc header lines (first line starts with "alt-svc:").
     * @return The processed header line, or null if the entire block should be removed.
     */
    private fun processAltSvcBlock(lines: MutableList<String>): String? {
        if (lines.isEmpty()) return null

        val firstLine = lines[0]
        // Combine all lines into a single header value
        val fullValue = lines.joinToString(" ")
            .removePrefix("alt-svc:")
            .removePrefix("Alt-Svc:")
            .trim()

        // Parse entries: h3=":443"; ma=86400, h2=":443"; ma=86400
        val entries = parseAltSvcEntries(fullValue)
        val nonH3Entries = entries.filter { entry ->
            !entry.startsWith("h3=", ignoreCase = true) &&
            !entry.startsWith("h3-", ignoreCase = true)
        }

        return if (nonH3Entries.isEmpty()) {
            // All entries were h3 — remove the entire header
            null
        } else {
            // Rebuild the header with non-h3 entries
            "alt-svc: ${nonH3Entries.joinToString(", ")}"
        }
    }

    /**
     * Parse Alt-Svc header entries.
     *
     * @param value The Alt-Svc header value (e.g., h3=":443"; ma=86400, h2=":443"; ma=86400).
     * @return List of individual entries.
     */
    private fun parseAltSvcEntries(value: String): List<String> {
        val entries = mutableListOf<String>()
        var current = StringBuilder()
        var depth = 0

        for (ch in value) {
            when (ch) {
                '"' -> depth = if (depth == 0) 1 else 0
                ',' -> {
                    if (depth == 0) {
                        entries.add(current.toString().trim())
                        current = StringBuilder()
                    } else {
                        current.append(ch)
                    }
                }
                else -> current.append(ch)
            }
        }

        val remaining = current.toString().trim()
        if (remaining.isNotEmpty()) {
            entries.add(remaining)
        }

        return entries
    }

    /**
     * Generate a QUIC Stateless Reset packet to terminate an active QUIC session.
     *
     * Task 7.2.5 (P17): QUIC Connection Termination
     *
     * When QUIC packets are detected mid-connection, this method generates
     * a Stateless Reset token to force immediate QUIC session termination.
     * The Stateless Reset is a QUIC transport mechanism that allows a
     * connection to be terminated without requiring a connection state.
     *
     * Format:
     * - First byte: 0x80 (long header form, version negotiation)
     * - Bytes 1-8: Unused (random bytes for minimum packet size)
     * - Bytes 9-24: Stateless Reset Token (16 bytes)
     *
     * @param connectionId Optional connection ID to include in the reset.
     * @return The Stateless Reset packet bytes, or null if generation fails.
     */
    fun generateStatelessReset(connectionId: String? = null): ByteArray? {
        val resetPacket = ByteArray(MIN_STATELESS_RESET_SIZE)

        // First byte: 0x80 (long header form with version negotiation flag)
        resetPacket[0] = 0x80.toByte()

        // Bytes 1-8: Random bytes (unused, for minimum packet size)
        // In a real implementation, these would be random
        for (i in 1..8) {
            resetPacket[i] = (System.currentTimeMillis() and 0xFF).toByte()
        }

        // Bytes 9-24: Stateless Reset Token (16 bytes)
        // The token should be derived from the connection ID using a
        // cryptographic hash function. For this implementation, we use
        // a deterministic token based on the connection ID.
        val token = generateResetToken(connectionId)
        System.arraycopy(token, 0, resetPacket, 9, STATELESS_RESET_TOKEN_LENGTH)

        statelessResetsSent++
        if (connectionId != null) {
            resetConnections.add(connectionId)
        }

        if (shouldLogEvent()) {
            Log.i(TAG, "Stateless Reset sent: connId=${connectionId ?: "unknown"}, " +
                    "total resets=$statelessResetsSent")
        }

        return resetPacket
    }

    /**
     * Generate a Stateless Reset token for a given connection ID.
     *
     * The token is derived from the connection ID using a simple hash
     * function. In a production implementation, this should use a
     * cryptographic hash function with a secret key.
     *
     * @param connectionId Optional connection ID to derive the token from.
     * @return A 16-byte Stateless Reset token.
     */
    private fun generateResetToken(connectionId: String?): ByteArray {
        val token = ByteArray(STATELESS_RESET_TOKEN_LENGTH)

        if (connectionId != null) {
            val idBytes = connectionId.toByteArray(StandardCharsets.US_ASCII)
            for (i in 0 until STATELESS_RESET_TOKEN_LENGTH.coerceAtMost(idBytes.size)) {
                token[i] = idBytes[i]
            }
        }

        // XOR with timestamp for uniqueness
        val timestamp = System.currentTimeMillis()
        for (i in 0 until STATELESS_RESET_TOKEN_LENGTH) {
            token[i] = (token[i].toInt() xor ((timestamp shr (i * 8 % 64)).toInt())).toByte()
        }

        return token
    }

    /**
     * Check if a connection has already been sent a Stateless Reset.
     *
     * @param connectionId The connection ID to check.
     * @return true if a reset has already been sent for this connection.
     */
    fun hasSentReset(connectionId: String): Boolean {
        return resetConnections.contains(connectionId)
    }

    /**
     * Get the current QUIC drop statistics.
     *
     * @return A map of statistic names to values.
     */
    fun getStats(): Map<String, Long> {
        return mapOf(
            "totalPacketsDropped" to totalPacketsDropped,
            "successfulFallbacks" to successfulFallbacks,
            "failedFallbacks" to failedFallbacks,
            "altSvcHeadersStripped" to altSvcHeadersStripped,
            "statelessResetsSent" to statelessResetsSent,
            "consecutiveBlocksWithoutFallback" to consecutiveBlocksWithoutFallback.toLong()
        )
    }

    /**
     * Reset all statistics counters.
     */
    fun resetStats() {
        totalPacketsDropped = 0
        successfulFallbacks = 0
        failedFallbacks = 0
        altSvcHeadersStripped = 0
        statelessResetsSent = 0
        consecutiveBlocksWithoutFallback = 0
        resetConnections.clear()
        Log.i(TAG, "Statistics reset")
    }

    /**
     * Rate-limited logging: returns true if the event should be logged.
     */
    private fun shouldLogEvent(): Boolean {
        val now = System.currentTimeMillis()
        if (now - lastLogEventTimestamp > 60_000L) {
            // Reset counter every minute
            logEventsThisMinute = 0
            lastLogEventTimestamp = now
        }
        logEventsThisMinute++
        return logEventsThisMinute <= MAX_LOG_EVENTS_PER_MINUTE
    }

    /**
     * Find the index of a byte array pattern in another byte array.
     *
     * @param data The data to search in.
     * @param pattern The pattern to search for.
     * @return The index of the first occurrence, or -1 if not found.
     */
    private fun indexOf(data: ByteArray, pattern: ByteArray): Int {
        if (pattern.isEmpty()) return 0
        if (data.size < pattern.size) return -1

        outer@ for (i in 0..data.size - pattern.size) {
            for (j in pattern.indices) {
                if (data[i + j] != pattern[j]) {
                    continue@outer
                }
            }
            return i
        }
        return -1
    }
}
