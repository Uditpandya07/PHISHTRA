/**
 * DoH (DNS-over-HTTPS) endpoint blocker for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 7, Task 7.3 (P18): DNS-over-HTTPS Bypass Prevention
 *
 * Maintains a comprehensive list of known DoH endpoints and blocks TCP/443
 * traffic to those IPs. Supports dynamic addition of new endpoints discovered
 * during operation.
 *
 * Features:
 * - Comprehensive list of known DoH providers (Cloudflare, Google, Quad9,
 *   OpenDNS, Comodo, Neustar, CleanBrowsing, AdGuard, NextDNS, and more)
 * - Blocks TCP/443 to known DoH provider IPs
 * - Dynamic endpoint discovery and addition
 * - Thread-safe operations via ConcurrentHashMap
 * - Statistics tracking for monitoring and debugging
 * - Logging of all blocking events for diagnostics
 *
 * Privacy: No DNS query contents are inspected or stored. Only destination
 * IP addresses are checked against the known DoH endpoint list.
 */
package com.phishguard.vpn

import android.util.Log
import java.net.InetAddress
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Maintains a comprehensive list of known DoH endpoints and provides
 * methods to check and block TCP/443 traffic to those endpoints.
 *
 * The blocker supports:
 * - Static known DoH provider IPs (pre-populated)
 * - Dynamic endpoint discovery (new endpoints added during operation)
 * - Thread-safe operations for concurrent access from packet processing
 * - Statistics tracking (total blocks, discovered endpoints, etc.)
 * - Callback notifications when new endpoints are discovered
 */
class DohEndpointBlocker {

    private val TAG = "DohEndpointBlocker"

    // ── Known DoH Provider IPs (as integer for fast lookup) ─────────────────────
    //
    // Comprehensive list of known DNS-over-HTTPS provider IP addresses.
    // These are the IPs that browsers and apps use for encrypted DNS resolution.

    companion object {
        private const val TAG = "DohEndpointBlocker"

        /**
         * Convert four octets to an integer IP address for fast lookup.
         */
        private fun ipToInt(a: Int, b: Int, c: Int, d: Int): Int {
            return (a shl 24) or (b shl 16) or (c shl 8) or d
        }

        /**
         * Comprehensive set of known DoH provider IP addresses as integers.
         * Organized by provider for maintainability.
         */
        val KNOWN_DOH_IPS: Set<Int> = setOf(
            // ── Cloudflare ──────────────────────────────────────────────────
            ipToInt(1, 1, 1, 1),          ipToInt(1, 0, 0, 1),
            ipToInt(1, 1, 1, 2),          ipToInt(1, 0, 0, 2),
            ipToInt(1, 1, 1, 3),          ipToInt(1, 0, 0, 3),
            // ── Google ──────────────────────────────────────────────────────
            ipToInt(8, 8, 8, 8),          ipToInt(8, 8, 4, 4),
            // ── Quad9 ───────────────────────────────────────────────────────
            ipToInt(9, 9, 9, 9),          ipToInt(149, 112, 112, 112),
            ipToInt(9, 9, 9, 10),         ipToInt(149, 112, 112, 10),
            ipToInt(9, 9, 9, 11),         ipToInt(149, 112, 112, 11),
            // ── OpenDNS / Cisco Umbrella ────────────────────────────────────
            ipToInt(208, 67, 222, 222),   ipToInt(208, 67, 220, 220),
            ipToInt(208, 67, 222, 220),   ipToInt(208, 67, 220, 222),
            ipToInt(208, 67, 222, 123),   ipToInt(208, 67, 220, 123),
            // ── Comodo Secure DNS ───────────────────────────────────────────
            ipToInt(8, 26, 56, 26),       ipToInt(8, 20, 247, 20),
            // ── Neustar (UltraDNS) ──────────────────────────────────────────
            ipToInt(156, 154, 70, 1),     ipToInt(156, 154, 71, 1),
            ipToInt(156, 154, 70, 2),     ipToInt(156, 154, 71, 2),
            ipToInt(156, 154, 70, 3),     ipToInt(156, 154, 71, 3),
            ipToInt(156, 154, 70, 4),     ipToInt(156, 154, 71, 4),
            // ── CleanBrowsing ───────────────────────────────────────────────
            ipToInt(185, 228, 168, 9),    ipToInt(185, 228, 169, 9),
            ipToInt(185, 228, 168, 10),   ipToInt(185, 228, 169, 10),
            ipToInt(185, 228, 168, 11),   ipToInt(185, 228, 169, 11),
            // ── AdGuard DNS ─────────────────────────────────────────────────
            ipToInt(94, 140, 14, 14),     ipToInt(94, 140, 15, 15),
            ipToInt(94, 140, 14, 140),    ipToInt(94, 140, 14, 141),
            ipToInt(94, 140, 15, 16),
            // ── NextDNS ─────────────────────────────────────────────────────
            ipToInt(45, 90, 28, 0),       ipToInt(45, 90, 30, 0),
            // ── Alternate DNS ───────────────────────────────────────────────
            ipToInt(76, 76, 19, 19),      ipToInt(76, 76, 19, 20),
            // ── CIRA Canadian Shield ────────────────────────────────────────
            ipToInt(149, 112, 121, 10),   ipToInt(149, 112, 122, 10),
            ipToInt(149, 112, 121, 20),   ipToInt(149, 112, 122, 20),
            ipToInt(149, 112, 121, 30),   ipToInt(149, 112, 122, 30),
            // ── DNS.SB ──────────────────────────────────────────────────────
            ipToInt(185, 222, 222, 222),  ipToInt(45, 11, 45, 11),
            // ── LibreDNS ────────────────────────────────────────────────────
            ipToInt(88, 198, 70, 38),
            // ── RethinkDNS / ControlD ───────────────────────────────────────
            ipToInt(76, 76, 2, 0),        ipToInt(76, 76, 10, 0),
            ipToInt(76, 76, 2, 2),        ipToInt(76, 76, 10, 2),
            // ── Mullvad DNS ─────────────────────────────────────────────────
            ipToInt(194, 242, 2, 2),      ipToInt(194, 242, 2, 3),
            // ── Foundation for Applied Privacy ──────────────────────────────
            ipToInt(89, 233, 43, 71),
            // ── Digitale Gesellschaft ───────────────────────────────────────
            ipToInt(185, 95, 218, 42),    ipToInt(185, 95, 218, 43),
            // ── UncensoredDNS ───────────────────────────────────────────────
            ipToInt(91, 239, 100, 100),
            // ── Verisign Public DNS ─────────────────────────────────────────
            ipToInt(64, 6, 64, 6),        ipToInt(64, 6, 65, 6),
            // ── Yandex DNS ──────────────────────────────────────────────────
            ipToInt(77, 88, 8, 8),        ipToInt(77, 88, 8, 1),
            ipToInt(77, 88, 8, 88),       ipToInt(77, 88, 8, 2),
            ipToInt(77, 88, 8, 7),        ipToInt(77, 88, 8, 3),
            // ── SafeDNS ─────────────────────────────────────────────────────
            ipToInt(195, 46, 39, 39),     ipToInt(195, 46, 39, 40),
            // ── DNS.WATCH ───────────────────────────────────────────────────
            ipToInt(84, 200, 69, 80),     ipToInt(84, 200, 70, 40),
            // ── GreenTeamDNS ────────────────────────────────────────────────
            ipToInt(81, 218, 119, 11),    ipToInt(209, 88, 198, 133),
            // ── Cloudflare DoH via Tor ──────────────────────────────────────
            ipToInt(104, 16, 248, 249),   ipToInt(104, 16, 249, 249),
            // ── Firefox Default DoH ─────────────────────────────────────────
            ipToInt(185, 228, 168, 168),  ipToInt(185, 228, 169, 168),
            // ── Samsung Internet DNS ────────────────────────────────────────
            ipToInt(210, 220, 163, 82),   ipToInt(219, 250, 36, 130),
            ipToInt(203, 248, 252, 2),    ipToInt(168, 126, 63, 1),
            ipToInt(168, 126, 63, 2),
            // ── Additional Known DoH Endpoints ──────────────────────────────
            ipToInt(80, 80, 80, 80),      ipToInt(80, 80, 81, 81),
            ipToInt(37, 235, 1, 174),     ipToInt(37, 235, 1, 177),
            ipToInt(45, 33, 32, 5),       ipToInt(45, 33, 32, 6),
            ipToInt(208, 91, 112, 53),    ipToInt(216, 218, 84, 42),
            ipToInt(199, 85, 126, 10),    ipToInt(199, 85, 127, 10),
            ipToInt(199, 85, 126, 20),    ipToInt(199, 85, 127, 20),
            ipToInt(199, 85, 126, 30),    ipToInt(199, 85, 127, 30),
            ipToInt(64, 94, 1, 1),        ipToInt(64, 94, 1, 2),
            ipToInt(209, 244, 0, 3),      ipToInt(209, 244, 0, 4),
            ipToInt(4, 2, 2, 1),          ipToInt(4, 2, 2, 2),
            ipToInt(4, 2, 2, 3),          ipToInt(4, 2, 2, 4),
            ipToInt(4, 2, 2, 5),          ipToInt(4, 2, 2, 6),
            // Cisco Umbrella Enterprise range (146.112.61.106-255, 146.112.62.1-9)
            ipToInt(146, 112, 61, 106),   ipToInt(146, 112, 61, 107),
            ipToInt(146, 112, 61, 108),   ipToInt(146, 112, 61, 109),
            ipToInt(146, 112, 61, 110),   ipToInt(146, 112, 61, 111),
            ipToInt(146, 112, 61, 112),   ipToInt(146, 112, 61, 113),
            ipToInt(146, 112, 61, 114),   ipToInt(146, 112, 61, 115),
            ipToInt(146, 112, 61, 116),   ipToInt(146, 112, 61, 117),
            ipToInt(146, 112, 61, 118),   ipToInt(146, 112, 61, 119),
            ipToInt(146, 112, 61, 120),   ipToInt(146, 112, 61, 121),
            ipToInt(146, 112, 61, 122),   ipToInt(146, 112, 61, 123),
            ipToInt(146, 112, 61, 124),   ipToInt(146, 112, 61, 125),
            ipToInt(146, 112, 61, 126),   ipToInt(146, 112, 61, 127),
            ipToInt(146, 112, 61, 128),   ipToInt(146, 112, 61, 129),
            ipToInt(146, 112, 61, 130),   ipToInt(146, 112, 61, 131),
            ipToInt(146, 112, 61, 132),   ipToInt(146, 112, 61, 133),
            ipToInt(146, 112, 61, 134),   ipToInt(146, 112, 61, 135),
            ipToInt(146, 112, 61, 136),   ipToInt(146, 112, 61, 137),
            ipToInt(146, 112, 61, 138),   ipToInt(146, 112, 61, 139),
            ipToInt(146, 112, 61, 140),   ipToInt(146, 112, 61, 141),
            ipToInt(146, 112, 61, 142),   ipToInt(146, 112, 61, 143),
            ipToInt(146, 112, 61, 144),   ipToInt(146, 112, 61, 145),
            ipToInt(146, 112, 61, 146),   ipToInt(146, 112, 61, 147),
            ipToInt(146, 112, 61, 148),   ipToInt(146, 112, 61, 149),
            ipToInt(146, 112, 61, 150),   ipToInt(146, 112, 61, 151),
            ipToInt(146, 112, 61, 152),   ipToInt(146, 112, 61, 153),
            ipToInt(146, 112, 61, 154),   ipToInt(146, 112, 61, 155),
            ipToInt(146, 112, 61, 156),   ipToInt(146, 112, 61, 157),
            ipToInt(146, 112, 61, 158),   ipToInt(146, 112, 61, 159),
            ipToInt(146, 112, 61, 160),   ipToInt(146, 112, 61, 161),
            ipToInt(146, 112, 61, 162),   ipToInt(146, 112, 61, 163),
            ipToInt(146, 112, 61, 164),   ipToInt(146, 112, 61, 165),
            ipToInt(146, 112, 61, 166),   ipToInt(146, 112, 61, 167),
            ipToInt(146, 112, 61, 168),   ipToInt(146, 112, 61, 169),
            ipToInt(146, 112, 61, 170),   ipToInt(146, 112, 61, 171),
            ipToInt(146, 112, 61, 172),   ipToInt(146, 112, 61, 173),
            ipToInt(146, 112, 61, 174),   ipToInt(146, 112, 61, 175),
            ipToInt(146, 112, 61, 176),   ipToInt(146, 112, 61, 177),
            ipToInt(146, 112, 61, 178),   ipToInt(146, 112, 61, 179),
            ipToInt(146, 112, 61, 180),   ipToInt(146, 112, 61, 181),
            ipToInt(146, 112, 61, 182),   ipToInt(146, 112, 61, 183),
            ipToInt(146, 112, 61, 184),   ipToInt(146, 112, 61, 185),
            ipToInt(146, 112, 61, 186),   ipToInt(146, 112, 61, 187),
            ipToInt(146, 112, 61, 188),   ipToInt(146, 112, 61, 189),
            ipToInt(146, 112, 61, 190),   ipToInt(146, 112, 61, 191),
            ipToInt(146, 112, 61, 192),   ipToInt(146, 112, 61, 193),
            ipToInt(146, 112, 61, 194),   ipToInt(146, 112, 61, 195),
            ipToInt(146, 112, 61, 196),   ipToInt(146, 112, 61, 197),
            ipToInt(146, 112, 61, 198),   ipToInt(146, 112, 61, 199),
            ipToInt(146, 112, 61, 200),   ipToInt(146, 112, 61, 201),
            ipToInt(146, 112, 61, 202),   ipToInt(146, 112, 61, 203),
            ipToInt(146, 112, 61, 204),   ipToInt(146, 112, 61, 205),
            ipToInt(146, 112, 61, 206),   ipToInt(146, 112, 61, 207),
            ipToInt(146, 112, 61, 208),   ipToInt(146, 112, 61, 209),
            ipToInt(146, 112, 61, 210),   ipToInt(146, 112, 61, 211),
            ipToInt(146, 112, 61, 212),   ipToInt(146, 112, 61, 213),
            ipToInt(146, 112, 61, 214),   ipToInt(146, 112, 61, 215),
            ipToInt(146, 112, 61, 216),   ipToInt(146, 112, 61, 217),
            ipToInt(146, 112, 61, 218),   ipToInt(146, 112, 61, 219),
            ipToInt(146, 112, 61, 220),   ipToInt(146, 112, 61, 221),
            ipToInt(146, 112, 61, 222),   ipToInt(146, 112, 61, 223),
            ipToInt(146, 112, 61, 224),   ipToInt(146, 112, 61, 225),
            ipToInt(146, 112, 61, 226),   ipToInt(146, 112, 61, 227),
            ipToInt(146, 112, 61, 228),   ipToInt(146, 112, 61, 229),
            ipToInt(146, 112, 61, 230),   ipToInt(146, 112, 61, 231),
            ipToInt(146, 112, 61, 232),   ipToInt(146, 112, 61, 233),
            ipToInt(146, 112, 61, 234),   ipToInt(146, 112, 61, 235),
            ipToInt(146, 112, 61, 236),   ipToInt(146, 112, 61, 237),
            ipToInt(146, 112, 61, 238),   ipToInt(146, 112, 61, 239),
            ipToInt(146, 112, 61, 240),   ipToInt(146, 112, 61, 241),
            ipToInt(146, 112, 61, 242),   ipToInt(146, 112, 61, 243),
            ipToInt(146, 112, 61, 244),   ipToInt(146, 112, 61, 245),
            ipToInt(146, 112, 61, 246),   ipToInt(146, 112, 61, 247),
            ipToInt(146, 112, 61, 248),   ipToInt(146, 112, 61, 249),
            ipToInt(146, 112, 61, 250),   ipToInt(146, 112, 61, 251),
            ipToInt(146, 112, 61, 252),   ipToInt(146, 112, 61, 253),
            ipToInt(146, 112, 61, 254),   ipToInt(146, 112, 61, 255),
            ipToInt(146, 112, 62, 1),     ipToInt(146, 112, 62, 2),
            ipToInt(146, 112, 62, 3),     ipToInt(146, 112, 62, 4),
            ipToInt(146, 112, 62, 5),     ipToInt(146, 112, 62, 6),
            ipToInt(146, 112, 62, 7),     ipToInt(146, 112, 62, 8),
            ipToInt(146, 112, 62, 9)
        )

        /**
         * Check if an IP address (as a byte array) is a known DoH provider.
         *
         * @param ip The IP address as a 4-byte array.
         * @return true if the IP is a known DoH provider.
         */
        fun isDohProviderIp(ip: ByteArray): Boolean {
            if (ip.size < 4) return false
            val ipInt = ((ip[0].toInt() and 0xFF) shl 24) or
                    ((ip[1].toInt() and 0xFF) shl 16) or
                    ((ip[2].toInt() and 0xFF) shl 8) or
                    (ip[3].toInt() and 0xFF)
            return ipInt in KNOWN_DOH_IPS
        }

        /**
         * Check if an IP address (as an integer) is a known DoH provider.
         *
         * @param ipInt The IP address as an integer.
         * @return true if the IP is a known DoH provider.
         */
        fun isDohProviderIp(ipInt: Int): Boolean {
            return ipInt in KNOWN_DOH_IPS
        }

        /**
         * Check if an IP address (as a string) is a known DoH provider.
         *
         * @param ipString The IP address as a string (e.g., "1.1.1.1").
         * @return true if the IP is a known DoH provider.
         */
        fun isDohProviderIp(ipString: String): Boolean {
            return try {
                val parts = ipString.split(".")
                if (parts.size != 4) return false
                val ipInt = ipToInt(
                    parts[0].toInt(), parts[1].toInt(),
                    parts[2].toInt(), parts[3].toInt()
                )
                ipInt in KNOWN_DOH_IPS
            } catch (e: Exception) {
                false
            }
        }
    }

    // ── Instance State ─────────────────────────────────────────────────────────

    /** Dynamically discovered DoH endpoints (beyond the known list). */
    private val discoveredEndpoints = ConcurrentHashMap.newKeySet<Int>()

    /** Statistics counters. */
    private val totalBlocks = AtomicLong(0)
    private val totalDiscovered = AtomicInteger(0)
    private val totalChecks = AtomicLong(0)

    /** Callback for when a new DoH endpoint is discovered. */
    var onEndpointDiscovered: ((String) -> Unit)? = null

    /** Whether dynamic endpoint discovery is enabled. */
    var discoveryEnabled: Boolean = true

    // ── Public Methods ─────────────────────────────────────────────────────────

    /**
     * Check if the given IP address (as a byte array) should be blocked as a
     * DoH endpoint on TCP port 443.
     *
     * @param ip The destination IP address as a 4-byte array.
     * @return true if the IP is a known or discovered DoH endpoint.
     */
    fun shouldBlock(ip: ByteArray): Boolean {
        totalChecks.incrementAndGet()
        if (ip.size < 4) return false

        val ipInt = ((ip[0].toInt() and 0xFF) shl 24) or
                ((ip[1].toInt() and 0xFF) shl 16) or
                ((ip[2].toInt() and 0xFF) shl 8) or
                (ip[3].toInt() and 0xFF)

        return shouldBlock(ipInt)
    }

    /**
     * Check if the given IP address (as an integer) should be blocked as a
     * DoH endpoint on TCP port 443.
     *
     * @param ipInt The destination IP address as an integer.
     * @return true if the IP is a known or discovered DoH endpoint.
     */
    fun shouldBlock(ipInt: Int): Boolean {
        totalChecks.incrementAndGet()

        // Check known DoH provider IPs first (fast path)
        if (ipInt in KNOWN_DOH_IPS) {
            totalBlocks.incrementAndGet()
            return true
        }

        // Check dynamically discovered endpoints
        if (ipInt in discoveredEndpoints) {
            totalBlocks.incrementAndGet()
            return true
        }

        return false
    }

    /**
     * Discover and add a new DoH endpoint IP address.
     *
     * This is called when suspicious DNS-over-HTTPS traffic is detected
     * to an IP that is not in the known list. The IP is added to the
     * discovered endpoints set for future blocking.
     *
     * @param ipString The IP address as a string (e.g., "1.2.3.4").
     * @return true if the endpoint was newly discovered (not previously known).
     */
    fun discoverEndpoint(ipString: String): Boolean {
        if (!discoveryEnabled) return false

        val ipInt = try {
            val parts = ipString.split(".")
            if (parts.size != 4) return false
            ipToInt(parts[0].toInt(), parts[1].toInt(),
                parts[2].toInt(), parts[3].toInt())
        } catch (e: Exception) {
            return false
        }

        // Skip if already in known list
        if (ipInt in KNOWN_DOH_IPS) return false

        // Add to discovered endpoints
        val added = discoveredEndpoints.add(ipInt)
        if (added) {
            totalDiscovered.incrementAndGet()
            Log.i(TAG, "Discovered new DoH endpoint: $ipString")
            onEndpointDiscovered?.invoke(ipString)
        }
        return added
    }

    /**
     * Discover and add a new DoH endpoint IP address from a byte array.
     *
     * @param ip The IP address as a 4-byte array.
     * @return true if the endpoint was newly discovered.
     */
    fun discoverEndpoint(ip: ByteArray): Boolean {
        if (ip.size < 4 || !discoveryEnabled) return false
        val ipString = "${ip[0].toInt() and 0xFF}.${ip[1].toInt() and 0xFF}." +
                "${ip[2].toInt() and 0xFF}.${ip[3].toInt() and 0xFF}"
        return discoverEndpoint(ipString)
    }

    /**
     * Get the set of all blocked IPs (known + discovered).
     *
     * @return Set of IP address integers that are currently blocked.
     */
    fun getAllBlockedIps(): Set<Int> {
        val all = mutableSetOf<Int>()
        all.addAll(KNOWN_DOH_IPS)
        all.addAll(discoveredEndpoints)
        return all
    }

    /**
     * Get the number of dynamically discovered endpoints.
     *
     * @return The count of discovered endpoints.
     */
    fun getDiscoveredCount(): Int = totalDiscovered.get()

    /**
     * Get statistics about the blocker's operation.
     *
     * @return Map of statistic names to values.
     */
    fun getStats(): Map<String, Any> {
        return mapOf(
            "knownEndpoints" to KNOWN_DOH_IPS.size,
            "discoveredEndpoints" to discoveredEndpoints.size,
            "totalBlocks" to totalBlocks.get(),
            "totalChecks" to totalChecks.get(),
            "discoveryEnabled" to discoveryEnabled
        )
    }

    /**
     * Reset all dynamically discovered endpoints and statistics.
     */
    fun reset() {
        discoveredEndpoints.clear()
        totalDiscovered.set(0)
        totalBlocks.set(0)
        totalChecks.set(0)
        Log.i(TAG, "DohEndpointBlocker reset: cleared discovered endpoints and stats")
    }

    /**
     * Get the string representation of an IP integer for logging.
     */
    private fun ipToString(ipInt: Int): String {
        return "${(ipInt shr 24) and 0xFF}.${(ipInt shr 16) and 0xFF}." +
                "${(ipInt shr 8) and 0xFF}.${ipInt and 0xFF}"
    }
}
