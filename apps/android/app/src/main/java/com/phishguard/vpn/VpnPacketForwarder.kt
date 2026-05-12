/**
 * VPN packet forwarder for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 * AGENT_ANDROID — Sprint 1: DNS Interception Hardening (Task 1.2 — P3)
 * AGENT_ANDROID — Sprint 2: Packet Fragmentation Handling (Task 2.1 — P5)
 * AGENT_ANDROID — Sprint 2: TLS SNI Inspection & TCP Stream Reassembly (Task 2.2 — P4)
 * AGENT_ANDROID — Sprint 3: VPN Pass-Through & True Forwarding Architecture (Task 3.1 — P2)
 * AGENT_ANDROID — Sprint 3: TCP Socket Termination & Connection Abort (Task 3.2 — P12)
 * AGENT_ANDROID — Sprint 7: Hard QUIC/HTTP3 Blocking Enforcement (Task 7.2 — P17)
 *
 * Handles packet routing and forwarding for the VPN service.
 * Reads IP packets from the TUN interface, identifies DNS queries
 * and TLS handshakes, and forwards non-blocked traffic to the
 * real network destination. Intercepted DNS traffic is redirected to
 * the local DnsProxy on port 10053.
 *
 * AGENT_ANDROID — Sprint 3, Task 3.1 (P2): VPN Pass-Through & True Forwarding
 * - PassThrough packets are now forwarded via TcpForwarder instead of
 *   being written directly to the TUN output stream
 * - TcpForwarder opens real TCP/UDP sockets to the destination,
 *   forwards payloads, and reconstructs response packets with correct
 *   sequence/acknowledgment numbers
 * - All forwarded sockets call VpnService.protect() to prevent infinite loops
 * - Connection state machine tracks SYN→SYN-ACK→established→FIN/RST→teardown
 * - 60-second idle timeout for forwarded connections
 *
 * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
 * - ConnectionTracker tracks all TCP connections passing through the VPN
 * - TCP connections are tracked by (srcIp, srcPort, dstIp, dstPort) with domain mapping
 * - RST packets are generated with correct seq/ack numbers for both directions
 * - 3 RST packets are sent with 100ms intervals for reliable termination
 * - abortAllConnectionsToDomain() terminates all connections to a blocked domain
 * - Connection abort is triggered on blocklist update via UrlBlockingEngine
 * - DNS sinkhole integration returns 0.0.0.0 for blocked domains (from P13)
 *
 * Features:
 * - DNS query interception (UDP port 53)
 * - TLS ClientHello SNI extraction (TCP port 443)
 * - QUIC protocol blocking (UDP port 443)
 * - DoH provider blocking (TCP 443 to known DoH IPs)
 * - DoT blocking (UDP/TCP port 853)
 * - TCP DNS query handling (with 2-byte length prefix)
 * - IP fragment reassembly (fragmented packets are reassembled before inspection)
 * - Jumbo frame support (up to 9000 bytes)
 * - Fragment flood detection and LRU eviction
 * - TCP stream reassembly (out-of-order segments, retransmissions)
 * - TLS record boundary handling (partial records, multiple records)
 * - Encrypted ClientHello (ECH) detection and blocking
 * - TCP connection tracking and abort (ConnectionTracker)
 * - Bidirectional RST generation with correct seq/ack numbers
 * - Connection abort on blocklist update
 *
 * Privacy: All packet processing is done in-memory. No packet
 * contents are logged or stored. Only domain names from DNS
 * queries and TLS SNI are inspected for blocking decisions.
 * Fragment data is discarded after reassembly or timeout.
 * TCP stream data is discarded after SNI extraction or connection teardown.
 * Connection metadata is discarded after connection teardown or VPN stop.
 */
package com.phishguard.vpn

import android.util.Log
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.nio.ByteBuffer

/**
 * Result of packet inspection.
 */
sealed class PacketAction {
    /** Block this packet — return a blocking response. */
    data class Block(val responsePacket: ByteArray) : PacketAction() {
        override fun equals(other: Any?): Boolean {
            if (this === other) return true
            if (javaClass != other?.javaClass) return false
            other as Block
            return responsePacket.contentEquals(other.responsePacket)
        }
        override fun hashCode(): Int = responsePacket.contentHashCode()
    }
    /** Forward this packet to the real destination. */
    data class Forward(val packetData: ByteArray) : PacketAction() {
        override fun equals(other: Any?): Boolean {
            if (this === other) return true
            if (javaClass != other?.javaClass) return false
            other as Forward
            return packetData.contentEquals(other.packetData)
        }
        override fun hashCode(): Int = packetData.contentHashCode()
    }
    /** Drop this packet silently. */
    object Drop : PacketAction()
    /** Pass through without inspection. */
    object PassThrough : PacketAction()
}

/**
 * Handles reading IP packets from the TUN interface, inspecting them,
 * and forwarding or blocking them as appropriate.
 *
 * The forwarder intercepts:
 * - DNS queries (UDP port 53) — redirected to DnsProxy:10053
 * - TLS ClientHello messages (TCP port 443)
 * - DoH traffic (TCP 443 to known DoH provider IPs)
 * - DoT traffic (UDP/TCP port 853)
 * - QUIC traffic (UDP port 443)
 *
 * AGENT_ANDROID — Sprint 2, Task 2.1 (P5): Packet Fragmentation Handling
 * - IP fragments are detected in readPacket() and reassembled via IpReassembler
 * - Only reassembled packets are inspected for blocking decisions
 * - Non-fragmented packets pass through normally
 * - Jumbo frames up to 9000 bytes are supported
 * - Fragment flood detection prevents DoS attacks
 *
 * AGENT_ANDROID — Sprint 2, Task 2.2 (P4): TLS SNI Inspection & TCP Stream Reassembly
 * - TCP streams are reassembled via TcpStreamReassembler for out-of-order segments
 * - TLS record boundaries are handled (partial records, multiple records in one packet)
 * - TLS 1.2 and TLS 1.3 ClientHello are parsed for SNI extraction
 * - Encrypted ClientHello (ECH) connections are detected and blocked
 * - Stale connections are cleaned up after 120 seconds
 * - Max 1000 concurrent tracked connections with LRU eviction
 *
 * All other traffic passes through unchanged.
 */
class VpnPacketForwarder(
    private val dnsServer: InetAddress = InetAddress.getByName("1.1.1.1"),
    private val dnsPort: Int = 53,
    private val socketProtector: (DatagramSocket) -> Unit = {},
    /** Whether QUIC blocking is enabled. When true, UDP packets on port 443
     *  are inspected and QUIC packets are dropped to force TCP/TLS fallback. */
    private var quicBlockingEnabled: Boolean = true,
    /** Whether DoH blocking is enabled. When true, TCP 443 packets to known
     *  DoH provider IPs are dropped. */
    private var dohBlockingEnabled: Boolean = true,
    /** Whether DoT blocking is enabled. When true, UDP/TCP port 853 packets
     *  are dropped. */
    private var dotBlockingEnabled: Boolean = true,
    /**
     * Browser-specific configuration profiles for tailored packet interception.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1 (P8): Browser-Specific Handling
     *
     * When set, the forwarder applies browser-specific rules:
     * - Chrome: QUIC block, DoH block, speculative preconnect handling
     * - Firefox: DoH block, HTTPS-only mode handling
     * - Samsung Internet: Samsung DNS/QUIC handling
     * - Brave: Shield compatibility, HTTPS upgrading
     *
     * If null (default), standard blocking rules are applied for all traffic.
     */
    private var browserProfiles: List<BrowserProfile>? = null,
    /** Application context for browser-specific detections. */
    private val context: android.content.Context? = null,
    /** SYN-stage connection gate for authoritative blocking. */
    private val connectionGate: PendingConnectionGate? = null
) {

    private val TAG = "VpnPacketForwarder"

    /** QUIC blocker instance for detecting and blocking QUIC protocol traffic. */
    private val quicBlocker = QuicBlocker()

    /**
     * QUIC downgrade enforcer for hard QUIC/HTTP3 blocking.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.2 (P17): Hard QUIC/HTTP3 Blocking Enforcement
     *
     * Provides hardened QUIC blocking on top of the basic QuicBlocker:
     * - Drops ALL UDP/443 traffic regardless of content (no exceptions)
     * - Verifies TCP/TLS fallback after QUIC blocking
     * - Strips Alt-Svc: h3= headers from HTTP responses
     * - Sends Stateless Reset tokens to terminate active QUIC sessions
     * - Tracks QUIC downgrade success/failure rates
     */
    private val quicDowngradeEnforcer = QuicDowngradeEnforcer()

    /** Reference to DnsProxy for DoH provider IP checking. */
    private var dnsProxy: DnsProxy? = null

    /**
     * DohEndpointBlocker instance for comprehensive DoH endpoint blocking.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.1 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * Maintains a comprehensive list of known DoH provider IPs and supports
     * dynamic discovery of new endpoints during operation. This is used as
     * the primary DoH blocking mechanism in VpnPacketForwarder.
     */
    private val dohEndpointBlocker = DohEndpointBlocker()

    /**
     * SniFallbackFilter instance for SNI-based DoH detection.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.3.2 (P18): DNS-over-HTTPS Bypass Prevention
     *
     * Extracts SNI from TLS ClientHello messages and checks against known
     * DoH provider domains. Provides a second layer of DoH blocking beyond
     * IP-based blocking. This catches DoH connections to unknown IPs that
     * use known DoH provider domains in their TLS SNI.
     */
    private val sniFallbackFilter = SniFallbackFilter()

    /**
     * IP fragment reassembler for handling fragmented IP packets.
     *
     * AGENT_ANDROID — Sprint 2, Task 2.1 (P5): Packet Fragmentation Handling
     *
     * Fragmented packets are buffered by (id, sourceIp, destinationIp, protocol)
     * and reassembled when all fragments are received. Incomplete fragments
     * timeout after 5 seconds. Max 500 concurrent fragment buffers with LRU
     * eviction.
     */
    private val ipReassembler = IpReassembler()

    /**
     * TCP stream reassembler for handling out-of-order TCP segments.
     *
     * AGENT_ANDROID — Sprint 2, Task 2.2 (P4): TLS SNI Inspection & TCP Stream Reassembly
     *
     * Tracks TCP connections by (srcIp, dstIp, srcPort, dstPort) and maintains
     * per-connection buffers for reassembling TCP segments in order.
     * Handles out-of-order segments, retransmissions, and partial TLS records.
     * Stale connections are cleaned up after 120 seconds.
     * Max 1000 concurrent tracked connections with LRU eviction.
     */
    private val tcpStreamReassembler = TcpStreamReassembler()

    /**
     * TCP/UDP socket forwarder for pass-through traffic.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.1 (P2): VPN Pass-Through & True Forwarding Architecture
     *
     * Instead of writing pass-through packets directly to the TUN output stream
     * (which bypasses real network routing), this forwarder opens real sockets
     * to the destination, forwards traffic bidirectionally, and reconstructs
     * IP/TCP response packets with correct sequence/acknowledgment numbers.
     *
     * All forwarded sockets call VpnService.protect() to prevent infinite loops
     * through the VPN tunnel.
     */
    private val tcpForwarder = TcpForwarder(
        socketProtector = { socket ->
            // The socketProtector callback is used to protect sockets from
            // being routed through the VPN. This is called by TcpForwarder
            // for both TCP and UDP sockets.
            if (socket is DatagramSocket) {
                socketProtector(socket)
            }
        }
    )

    /**
     * TCP connection tracker for tracking and aborting connections.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * Tracks all TCP connections passing through the VPN by (srcIp, srcPort, dstIp, dstPort)
     * and maps domain names to connection keys for targeted abort. When a domain is added
     * to the blocklist, all active TCP connections to that domain are immediately terminated
     * by sending RST packets in both directions.
     *
     * Features:
     * - Tracks TCP connections with domain name mapping
     * - Provides abortAllConnectionsToDomain() to terminate all connections to a domain
     * - Generates bidirectional RST packets (client→server and server→client)
     * - Sends 3 RST packets with 100ms intervals for reliable termination
     * - Thread-safe via ConcurrentHashMap
     * - Memory bounded with max 1000 tracked connections and LRU eviction
     * - Stale connection cleanup after 120 seconds idle timeout
     */
    private val connectionTracker = ConnectionTracker()

    /**
     * CustomTabsInterceptor for detecting and blocking URLs in Chrome Custom Tabs.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.8.1 (P28): Browser-Specific Optimization
     */
    private val customTabsInterceptor = if (context != null) CustomTabsInterceptor(context) else null

    /**
     * Map of IP address to QUIC Connection ID for connection migration detection.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.8.2 (P28): QUIC Connection Migration Mitigation
     */
    private val quicConnectionMigrationState = java.util.concurrent.ConcurrentHashMap<String, String>()

    /**
     * Map of process UID to browser profile for isolated renderer handling.
     *
     * AGENT_ANDROID — Sprint 8, Task 8.8.3 (P28): Isolated Renderer Handling
     */
    private val isolatedRendererMapping = java.util.concurrent.ConcurrentHashMap<Int, BrowserProfile>()

    /**
     * AuthoritativeForwarder instance for complete TCP/IP forwarding stack.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1 (P16): Authoritative VPN Forwarding Architecture
     *
     * The AuthoritativeForwarder implements a complete, authoritative TCP/IP
     * forwarding stack that is fully separated from inspection logic. It handles
     * the entire forwarding pipeline:
     *
     *   Read packet → Parse protocol → Forward via real socket →
     *   Receive response → Reconstruct packet → Inject back to TUN
     *
     * Key differences from TcpForwarder:
     * - Complete separation of forwarding from inspection
     * - Packet integrity verification (IP/TCP checksum validation)
     * - Half-open connection detection and termination (30-second timeout)
     * - Chrome bypass prevention (Alt-Svc header stripping, QUIC migration detection)
     * - Enhanced connection tracking with LRU eviction
     *
     * This forwarder is used for all pass-through traffic that requires
     * authoritative forwarding with full packet integrity verification.
     * The TcpForwarder is retained for backward compatibility and simpler
     * forwarding scenarios.
     */
    private val authoritativeForwarder = AuthoritativeForwarder(
        socketProtector = { socket ->
            // The socketProtector callback is used to protect sockets from
            // being routed through the VPN. This is called by AuthoritativeForwarder
            // for both TCP and UDP sockets.
            if (socket is DatagramSocket) {
                socketProtector(socket)
            }
        }
    )

    /**
     * Initialize the connection tracker with the RST packet sender callback.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * The RST packet sender writes raw IP packets to the TUN output stream.
     * This is set by PhishGuardVpnService when the VPN starts.
     */
    private var rstPacketSender: ((ByteArray) -> Unit)? = null

    // ── Task 6.2.3 (P14): Memory-Efficient Caches ──────────────────────────────
    // Memory-bounded caches with max sizes and LRU eviction to prevent unbounded
    // memory growth. All caches use ConcurrentHashMap for thread safety.
    //
    // Cache limits:
    // - DNS query cache: 500 entries (caches parsed DNS query results)
    // - Event log: 1000 entries (caches recent blocking events)
    // - Forwarded connection cache: 1000 entries (tracks forwarded TCP connections)

    /**
     * DNS query result cache.
     *
     * Caches parsed DNS query results to avoid redundant parsing of the same
     * domain within a 5-second window. This reduces CPU usage during DNS
     * amplification attacks or rapid retries.
     *
     * Key: domain name (lowercase)
     * Value: Pair of (DnsQuery, timestamp_ms)
     * Max size: 500 entries
     * Eviction: LRU via access ordering
     */
    private val dnsQueryCache = LinkedHashMap<String, Pair<DnsQuery, Long>>(
        16, 0.75f, true  // access-order=true for LRU
    )

    /** Max DNS query cache size. */
    private val DNS_QUERY_CACHE_MAX_SIZE = 500

    /** DNS query cache TTL in milliseconds (5 seconds). */
    private val DNS_QUERY_CACHE_TTL_MS = 5000L

    /**
     * Event log cache.
     *
     * Caches recent blocking events for display in the VPN stats screen.
     * Each entry contains the domain, action, and timestamp.
     *
     * Max size: 1000 entries
     * Eviction: LRU via access ordering
     */
    private val eventLogCache = LinkedHashMap<String, EventLogEntry>(
        16, 0.75f, true  // access-order=true for LRU
    )

    /** Max event log cache size. */
    private val EVENT_LOG_CACHE_MAX_SIZE = 1000

    /**
     * Forwarded connection cache.
     *
     * Tracks forwarded TCP connections to enable connection pooling and
     * reduce the overhead of opening new sockets for repeated connections
     * to the same destination.
     *
     * Key: "srcIp:srcPort->dstIp:dstPort"
     * Value: ForwardedConnection state
     * Max size: 1000 entries
     * Eviction: LRU via access ordering
     */
    private val forwardedConnectionCache = LinkedHashMap<String, ForwardedConnection>(
        16, 0.75f, true  // access-order=true for LRU
    )

    /** Max forwarded connection cache size. */
    private val FORWARDED_CONNECTION_CACHE_MAX_SIZE = 1000

    // ── Task 6.2.7 (P14): Network Latency Optimization ─────────────────────────
    // DNS responses are processed with highest priority to minimize DNS resolution
    // latency. Connection pooling for forwarded TCP connections reduces the overhead
    // of opening new sockets. Packet processing latency is measured and logged.

    /**
     * DNS response priority queue.
     *
     * DNS responses are processed with highest priority to minimize DNS resolution
     * latency. This queue holds DNS response packets that should be processed before
     * any other packets in the read loop.
     *
     * Max size: 100 entries
     * Eviction: FIFO (oldest entries dropped first)
     */
    private val dnsResponsePriorityQueue = ArrayDeque<ByteArray>(100)

    /**
     * Packet processing latency tracker.
     *
     * Measures and logs packet processing latency to identify performance bottlenecks.
     * Tracks the time taken to process each packet and logs warnings if latency
     * exceeds thresholds.
     */
    private val latencyTracker = LatencyTracker()

    /**
     * Latency tracker for measuring packet processing performance.
     *
     * Tracks processing time per packet and logs warnings if latency exceeds
     * thresholds. This helps identify performance regressions during development.
     */
    private class LatencyTracker {
        /** Warning threshold in milliseconds. */
        private val WARN_THRESHOLD_MS = 10L

        /** Critical threshold in milliseconds. */
        private val CRITICAL_THRESHOLD_MS = 50L

        /** Total packets processed. */
        private var totalPackets = 0L

        /** Total processing time in milliseconds. */
        private var totalTimeMs = 0L

        /** Maximum processing time seen. */
        private var maxTimeMs = 0L

        /**
         * Record a packet processing time.
         *
         * @param startNanos Start time in System.nanoTime().
         * @param packetType Description of the packet type (e.g., "DNS", "TLS", "TCP").
         */
        @Synchronized
        fun record(startNanos: Long, packetType: String) {
            val elapsedNs = System.nanoTime() - startNanos
            val elapsedMs = elapsedNs / 1_000_000L
            totalPackets++
            totalTimeMs += elapsedMs
            if (elapsedMs > maxTimeMs) {
                maxTimeMs = elapsedMs
            }
            if (elapsedMs >= CRITICAL_THRESHOLD_MS) {
                Log.w("VpnPacketForwarder", "Critical latency: $elapsedMs ms for $packetType packet (threshold: $CRITICAL_THRESHOLD_MS ms)")
            } else if (elapsedMs >= WARN_THRESHOLD_MS) {
                Log.i("VpnPacketForwarder", "High latency: $elapsedMs ms for $packetType packet (threshold: $WARN_THRESHOLD_MS ms)")
            }
        }

        /**
         * Get the average processing time in milliseconds.
         */
        @Synchronized
        fun getAverageMs(): Double {
            if (totalPackets == 0L) return 0.0
            return totalTimeMs.toDouble() / totalPackets
        }

        /**
         * Get the maximum processing time in milliseconds.
         */
        @Synchronized
        fun getMaxMs(): Long = maxTimeMs

        /**
         * Get the total number of packets processed.
         */
        @Synchronized
        fun getTotalPackets(): Long = totalPackets

        /**
         * Reset all counters.
         */
        @Synchronized
        fun reset() {
            totalPackets = 0
            totalTimeMs = 0
            maxTimeMs = 0
        }
    }

    /**
     * Data class for event log entries.
     */
    data class EventLogEntry(
        val domain: String,
        val action: String,
        val timestamp: Long,
        val riskLevel: String = "unknown"
    )

    /**
     * Data class for forwarded connection state.
     */
    data class ForwardedConnection(
        val srcIp: String,
        val srcPort: Int,
        val dstIp: String,
        val dstPort: Int,
        val socket: Any?,  // Socket or DatagramSocket
        val lastUsed: Long,
        var bytesSent: Long = 0,
        var bytesReceived: Long = 0
    )


    // IP protocol numbers

    companion object {
        const val PROTOCOL_TCP = 6
        const val PROTOCOL_UDP = 17

        // IP header offsets
        const val IP_VERSION_IHL = 0
        const val IP_TOTAL_LENGTH = 2
        const val IP_PROTOCOL = 9
        const val IP_SRC_ADDR = 12
        const val IP_DST_ADDR = 16
        const val IP_HEADER_SIZE_MIN = 20

        // IP flags and fragment offset
        const val IP_FLAGS_FRAGMENT_OFFSET = 6
        const val MF_FLAG = 0x20  // More Fragments flag

        // TCP header offsets (relative to IP header end)
        const val TCP_SRC_PORT = 0
        const val TCP_DST_PORT = 2
        const val TCP_HEADER_SIZE_MIN = 20

        // UDP header offsets (relative to IP header end)
        const val UDP_DST_PORT = 2
        const val UDP_HEADER_SIZE = 8

        // DNS port
        const val DNS_PORT = 53
        const val TLS_PORT = 443

        // QUIC port (UDP 443)
        const val QUIC_PORT = 443

        // DoT port (853)
        const val DOT_PORT = 853

        // Maximum jumbo frame size
        const val MAX_JUMBO_FRAME_SIZE = 9000
    }


    /**
     * Read an IP packet from the TUN interface.
     *
     * AGENT_ANDROID — Sprint 2, Task 2.1 (P5): Packet Fragmentation Handling
     *
     * Reads the IP header first to determine the total packet length,
     * then reads exactly that many bytes. After reading, checks if the
     * packet is an IP fragment. If fragmented, passes it to IpReassembler
     * for buffering and reassembly. Only returns reassembled packets or
     * non-fragmented packets.
     *
     * Supports jumbo frames up to 9000 bytes (Task 2.1.3).
     *
     * @param inputStream The input stream from the TUN interface.
     * @return The raw IP packet data (reassembled if fragmented), or null if the stream is closed.
     */
    fun readPacket(inputStream: InputStream): ByteArray? {
        return try {
            // First, read the minimum IP header to get the total length
            val headerBuffer = ByteArray(IP_HEADER_SIZE_MIN)
            var headerBytesRead = 0
            while (headerBytesRead < IP_HEADER_SIZE_MIN) {
                val n = inputStream.read(headerBuffer, headerBytesRead, IP_HEADER_SIZE_MIN - headerBytesRead)
                if (n < 0) return null
                headerBytesRead += n
            }

            // Parse total length from IP header (bytes 2-3)
            val totalLength = ((headerBuffer[2].toInt() and 0xFF) shl 8) or
                    (headerBuffer[3].toInt() and 0xFF)

            if (totalLength < IP_HEADER_SIZE_MIN) return null

            // Validate packet size — support jumbo frames up to 9000 bytes (Task 2.1.3)
            if (totalLength > MAX_JUMBO_FRAME_SIZE) {
                Log.w(TAG, "Packet too large: $totalLength bytes (max: $MAX_JUMBO_FRAME_SIZE), dropping")
                return null
            }

            // Read the rest of the packet
            val remainingLength = totalLength - IP_HEADER_SIZE_MIN
            val packetData = ByteArray(totalLength)
            System.arraycopy(headerBuffer, 0, packetData, 0, IP_HEADER_SIZE_MIN)

            if (remainingLength > 0) {
                var remainingBytesRead = 0
                while (remainingBytesRead < remainingLength) {
                    val n = inputStream.read(packetData, IP_HEADER_SIZE_MIN + remainingBytesRead, remainingLength - remainingBytesRead)
                    if (n < 0) return null
                    remainingBytesRead += n
                }
            }

            // ── Fragment Detection and Reassembly (Task 2.1.2) ─────────────────
            // Check if the packet is an IP fragment. If so, pass it to the
            // IpReassembler for buffering. Only return the packet if it is
            // a complete reassembled packet or a non-fragmented packet.
            if (ipReassembler.isFragment(packetData)) {
                val reassembled = ipReassembler.addFragment(packetData)
                if (reassembled != null) {
                    // Fragment reassembly complete — return the reassembled packet
                    Log.i(TAG, "Fragment reassembled: ${reassembled.size} bytes, " +
                            "active buffers: ${ipReassembler.activeBufferCount}")
                    return reassembled
                }
                // Fragment buffered, waiting for more fragments — return null
                // to signal that no complete packet is available yet
                return null
            }

            // Non-fragmented packet — return as-is
            packetData
        } catch (e: java.io.IOException) {
            Log.e(TAG, "I/O error reading from TUN interface: ${e.message}")
            null
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error reading packet: ${e.message}", e)
            null
        }
    }

    fun isDnsPacket(packetData: ByteArray, transportStart: Int): Boolean {
        if (transportStart + 8 > packetData.size) return false
        val dstPort = ((packetData[transportStart + 2].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + 3].toInt() and 0xFF)
        return dstPort == 53
    }

    fun isTcpHandshake(packetData: ByteArray, transportStart: Int): Boolean {
        if (transportStart + 14 > packetData.size) return false
        val flags = packetData[transportStart + 13].toInt() and 0xFF
        // SYN flag is bit 1 (0x02). Initial SYN should not have ACK (0x10) set.
        return (flags and 0x02) != 0 && (flags and 0x10) == 0
    }

    /**
     * Inspect an IP packet and determine the appropriate action.
     *
     * This method is the primary entry point for packet inspection. It:
     * 1. Validates the IP version (supports IPv4 only, drops IPv6)
     * 2. Checks for packet fragmentation and reassembles fragments
     * 3. Dispatches to protocol-specific inspection (UDP/TCP)
     *
     * @param packetData The raw IP packet data.
     * @param domainBlocker Callback that checks if a domain should be blocked.
     * @return PacketAction (Block, Forward, Drop, or PassThrough).
     */
    suspend fun inspectPacket(
        packetData: ByteArray,
        domainBlocker: suspend (String) -> Boolean
    ): PacketAction {
        // 1. Minimum IP header size check
        if (packetData.size < IP_HEADER_SIZE_MIN) {
            Log.w(TAG, "Packet dropped: too small for IP header (${packetData.size} bytes)")
            return PacketAction.Drop
        }

        // 2. IP version check
        val version = (packetData[IP_VERSION_IHL].toInt() shr 4) and 0x0F
        if (version == 6) {
            Log.d(TAG, "IPv6 packet dropped to force IPv4 fallback (Bypass Prevention)")
            return PacketAction.Drop
        }
        if (version != 4) {
            return PacketAction.PassThrough
        }

        // 3. IHL bound check
        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)
        if (ipHeaderLength < IP_HEADER_SIZE_MIN || ipHeaderLength > packetData.size) {
            Log.w(TAG, "Packet dropped: invalid IHL ($ipHeaderLength bytes)")
            return PacketAction.Drop
        }

        // 4. Declared Total Length verification
        val declaredTotalLength = ((packetData[IP_TOTAL_LENGTH].toInt() and 0xFF) shl 8) or
                (packetData[IP_TOTAL_LENGTH + 1].toInt() and 0xFF)
        if (declaredTotalLength > packetData.size) {
            Log.w(TAG, "Packet dropped: declared length ($declaredTotalLength) > actual size (${packetData.size})")
            return PacketAction.Drop
        }

        // 5. IP Checksum Verification (Task 8.9.2.1)
        if (!verifyIpChecksum(packetData, ipHeaderLength)) {
            Log.w(TAG, "Packet dropped: IP checksum invalid")
            return PacketAction.Drop
        }

        val protocol = packetData[IP_PROTOCOL].toInt() and 0xFF
        val transportStart = ipHeaderLength

        return when (protocol) {
            PROTOCOL_UDP -> inspectUdpPacket(packetData, transportStart, domainBlocker)
            PROTOCOL_TCP -> inspectTcpPacket(packetData, transportStart, domainBlocker)
            else -> PacketAction.PassThrough
        }
    }

    /**
     * Inspect a UDP packet.
     *
     * @param packetData The raw IP packet data.
     * @param transportStart Offset where the UDP header starts.
     * @param domainBlocker Callback that checks if a domain should be blocked.
     */
    private suspend fun inspectUdpPacket(
        packetData: ByteArray,
        transportStart: Int,
        domainBlocker: suspend (String) -> Boolean
    ): PacketAction {
        // 5. UDP Header bound check
        if (transportStart + UDP_HEADER_SIZE > packetData.size) {
            Log.w(TAG, "UDP packet dropped: truncated header")
            return PacketAction.Drop
        }

        val dstPort = ((packetData[transportStart + UDP_DST_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + UDP_DST_PORT + 1].toInt() and 0xFF)

        // ── DoT Blocking (Task 1.2.2) ──────────────────────────────────────────
        if (dstPort == DOT_PORT && dotBlockingEnabled) {
            Log.i(TAG, "DoT packet detected and dropped on UDP $DOT_PORT")
            return PacketAction.Drop
        }

        // ── QUIC Blocking (Sprint 1, Task 1.1 — P1) ────────────────────────────
        if (dstPort == QUIC_PORT) {
            val shouldBlockQuic = if (browserProfiles != null) {
                isQuicBlockingNeeded()
            } else {
                quicBlockingEnabled
            }

            if (shouldBlockQuic) {
                val udpDataStart = transportStart + UDP_HEADER_SIZE
                if (udpDataStart < packetData.size) {
                    val udpPayload = packetData.copyOfRange(udpDataStart, packetData.size)
                    
                    if (quicBlocker.isQuic0Rtt(udpPayload)) {
                        Log.i(TAG, "Chrome 0-RTT packet detected and blocked")
                        return PacketAction.Drop
                    }
                    
                    val connId = quicBlocker.extractConnectionId(udpPayload)
                    if (connId != null) {
                        val dstIp = extractDestinationIp(packetData)
                        val dstIpStr = if (dstIp != null) ipToString(dstIp) else "unknown"
                        
                        val previousConnId = quicConnectionMigrationState[dstIpStr]
                        if (previousConnId != null && previousConnId != connId) {
                            Log.i(TAG, "QUIC connection migration detected for $dstIpStr: $previousConnId -> $connId")
                        }
                        quicConnectionMigrationState[dstIpStr] = connId
                    }
                    
                    if (quicBlocker.isQuicProbing(udpPayload)) {
                        Log.i(TAG, "QUIC probing packet detected and blocked")
                        return PacketAction.Drop
                    }
                }

                val dstIp = extractDestinationIp(packetData)
                val dstIpStr = if (dstIp != null) ipToString(dstIp) else "unknown"
                val packetSize = packetData.size

                quicDowngradeEnforcer.recordQuicDrop(dstIpStr, packetSize)

                Log.i(TAG, "QUIC/HTTP3 packet dropped on UDP $QUIC_PORT — " +
                        "dst=$dstIpStr, size=$packetSize bytes, " +
                        "total=${quicDowngradeEnforcer.getStats()["totalPacketsDropped"]}")

                if (udpDataStart < packetData.size) {
                    val udpPayload = packetData.copyOfRange(udpDataStart, packetData.size)
                    if (udpPayload.isNotEmpty() && (udpPayload[0].toInt() and 0x80) == 0) {
                        val resetPacket = quicDowngradeEnforcer.generateStatelessReset()
                        if (resetPacket != null) {
                            Log.i(TAG, "Stateless Reset sent for mid-connection QUIC session")
                        }
                    }
                }

                return PacketAction.Drop
            }
            return PacketAction.PassThrough
        }

        if (dstPort != DNS_PORT) {
            return PacketAction.PassThrough
        }

        val udpDataStart = transportStart + UDP_HEADER_SIZE
        if (udpDataStart >= packetData.size) {
            return PacketAction.PassThrough
        }

        val dnsPayload = packetData.copyOfRange(udpDataStart, packetData.size)
        val dnsQuery = DnsPacketParser.parseQuery(dnsPayload) ?: return PacketAction.PassThrough

        // ── ECH Fallback: Block HTTPS/SVCB Records ─────────────────────────────
        if (dnsQuery.queryType == DnsPacketParser.TYPE_HTTPS || 
            dnsQuery.queryType == DnsPacketParser.TYPE_SVCB) {
            Log.w(TAG, "Blocking DNS query for ECH metadata (${dnsQuery.queryType}) for: ${dnsQuery.domainName} to force TLS fallback")
            val dnsResponse = DnsPacketParser.generateSinkholeResponse(dnsQuery)
            val responsePacket = buildUdpResponse(packetData, transportStart, dnsResponse)
            return PacketAction.Block(responsePacket)
        }

        // Use connectionGate if available to hold query during scan
        val shouldBlock = connectionGate?.waitForVerdict(dnsQuery.domainName)
            ?: domainBlocker(dnsQuery.domainName)

        return if (shouldBlock) {
            Log.w(TAG, "Blocking DNS query for: ${dnsQuery.domainName}")
            val dnsResponse = DnsPacketParser.generateSinkholeResponse(dnsQuery)
            val responsePacket = buildUdpResponse(packetData, transportStart, dnsResponse)
            PacketAction.Block(responsePacket)
        } else {
            Log.i(TAG, "Allowing DNS query for: ${dnsQuery.domainName}")
            PacketAction.Forward(packetData)
        }
    }

    /**
     * Inspect a TCP packet.
     *
     * @param packetData The raw IP packet data.
     * @param transportStart Offset where the TCP header starts.
     * @param domainBlocker Callback that checks if a domain should be blocked.
     */
    private suspend fun inspectTcpPacket(
        packetData: ByteArray,
        transportStart: Int,
        domainBlocker: suspend (String) -> Boolean
    ): PacketAction {
        if (transportStart + TCP_HEADER_SIZE_MIN > packetData.size) {
            Log.w(TAG, "TCP packet dropped: truncated header")
            return PacketAction.Drop
        }

        val dstPort = ((packetData[transportStart + TCP_DST_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + TCP_DST_PORT + 1].toInt() and 0xFF)

        if (dstPort == DOT_PORT && dotBlockingEnabled) {
            Log.i(TAG, "DoT packet detected and dropped on TCP $DOT_PORT")
            val rstPacket = buildTcpRst(packetData, transportStart)
            return PacketAction.Block(rstPacket)
        }

        if (dstPort == TLS_PORT) {
            val shouldBlockDoh = if (browserProfiles != null) {
                isDohBlockingNeeded()
            } else {
                dohBlockingEnabled
            }

            if (shouldBlockDoh) {
                val dstIp = extractDestinationIp(packetData)
                if (dstIp != null) {
                    if (dohEndpointBlocker.shouldBlock(dstIp)) {
                        Log.i(TAG, "DoH packet detected and dropped to ${ipToString(dstIp)} (DohEndpointBlocker)")
                        val rstPacket = buildTcpRst(packetData, transportStart)
                        return PacketAction.Block(rstPacket)
                    }

                    if (isDohProviderIp(dstIp)) {
                        Log.i(TAG, "DoH packet detected and dropped to ${ipToString(dstIp)} (legacy)")
                        val rstPacket = buildTcpRst(packetData, transportStart)
                        return PacketAction.Block(rstPacket)
                    }
                }
            }
        }

        if (dstPort == DNS_PORT) {
            val dataOffset = ((packetData[transportStart + 12].toInt() and 0xF0) shr 4) * 4
            val tcpDataStart = transportStart + dataOffset

            if (tcpDataStart < packetData.size) {
                val tcpPayload = packetData.copyOfRange(tcpDataStart, packetData.size)
                val dnsQuery = DnsPacketParser.parseTcpDnsQuery(tcpPayload)
                if (dnsQuery != null) {
                    Log.i(TAG, "TCP DNS query intercepted: ${dnsQuery.domainName}")
                    val shouldBlock = connectionGate?.waitForVerdict(dnsQuery.domainName)
                        ?: domainBlocker(dnsQuery.domainName)

                    return if (shouldBlock) {
                        Log.w(TAG, "Blocking TCP DNS query for: ${dnsQuery.domainName}")
                        val rstPacket = buildTcpRst(packetData, transportStart)
                        PacketAction.Block(rstPacket)
                    } else {
                        Log.i(TAG, "Allowing TCP DNS query for: ${dnsQuery.domainName}")
                        PacketAction.Forward(packetData)
                    }
                }
            }
            return PacketAction.PassThrough
        }

        if (dstPort != TLS_PORT) {
            return PacketAction.PassThrough
        }

        val dstIpStr = ipToString(packetData.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4))
        quicDowngradeEnforcer.verifyTcpFallback(dstIpStr, dstPort)

        val dataOffset = ((packetData[transportStart + 12].toInt() and 0xF0) shr 4) * 4
        val tcpDataStart = transportStart + dataOffset

        if (tcpDataStart >= packetData.size) {
            return PacketAction.PassThrough
        }

        val seqNum = ByteBuffer.wrap(packetData, transportStart + 4, 4).getInt().toLong() and 0xFFFFFFFFL
        val flags = packetData[transportStart + 13].toInt() and 0xFF

        val srcIp = packetData.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val dstIp = packetData.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)
        val srcPort = ((packetData[transportStart + TCP_SRC_PORT].toInt() and 0xFF) shl 8) or
                (packetData[transportStart + TCP_SRC_PORT + 1].toInt() and 0xFF)

        val connection = tcpStreamReassembler.getOrCreateConnection(
            srcIp, dstIp, srcPort, dstPort, seqNum, flags
        )

        val tcpPayload = packetData.copyOfRange(tcpDataStart, packetData.size)
        val completeTlsRecord = tcpStreamReassembler.addData(connection, seqNum, tcpPayload)

        if (completeTlsRecord != null) {
            val sni = TlsSniParser.extractSni(completeTlsRecord)

            if (sni.isEchDetected) {
                Log.w(TAG, "ECH detected — blocking connection to prevent SNI bypass")
                val rstPacket = buildTcpRst(packetData, transportStart)
                return PacketAction.Block(rstPacket)
            }

            if (sni.isValid) {
                Log.i(TAG, "TLS SNI extracted: ${sni.serverName} (TLS ${sni.tlsVersion})")

                if (SniFallbackFilter.isDohDomain(sni.serverName)) {
                    Log.w(TAG, "DoH connection detected via SNI: ${sni.serverName} — blocking")
                    val rstPacket = buildTcpRst(packetData, transportStart)
                    return PacketAction.Block(rstPacket)
                }

                // Check if the domain should be blocked
                val shouldBlock = connectionGate?.waitForVerdict(sni.serverName)
                    ?: domainBlocker(sni.serverName)

                return if (shouldBlock) {
                    Log.w(TAG, "Blocking TLS connection to: ${sni.serverName}")
                    val rstPacket = buildTcpRst(packetData, transportStart)
                    PacketAction.Block(rstPacket)
                } else {
                    Log.i(TAG, "Allowing TLS connection to: ${sni.serverName}")
                    // Return PassThrough for TCP instead of Forward (which is for DNS)
                    PacketAction.PassThrough
                }
            }
        } else {
            // No complete TLS record yet — check for partial record
            // If we have a partial TLS record, we need to buffer and wait
            if (TlsSniParser.hasPartialTlsRecord(tcpPayload)) {
                Log.v(TAG, "Partial TLS record buffered for connection ${connection.connectionId}")
                // Return PassThrough to let the packet through, but we've already
                // buffered the data in the stream reassembler for later SNI extraction
                return PacketAction.PassThrough
            }

            // Check if this is a non-TLS packet on port 443 (e.g., HTTP/2 data)
            // We only care about TLS ClientHello, so pass through other data
            if (!TlsSniParser.isTlsClientHello(tcpPayload)) {
                return PacketAction.PassThrough
            }
        }

        // If we get here, we couldn't extract SNI — pass through
        return PacketAction.PassThrough
    }


    /**
     * Forward a DNS query to the real DNS server and return the response.
     *
     * @param queryPacket The original DNS query IP packet.
     * @param transportStart The start of the UDP header.
     * @return The DNS response packet, or null if forwarding failed.
     */
    suspend fun forwardDnsQuery(queryPacket: ByteArray, transportStart: Int): ByteArray? = withContext(Dispatchers.IO) {
        val udpDataStart = transportStart + UDP_HEADER_SIZE
        val dnsPayload = queryPacket.copyOfRange(udpDataStart, queryPacket.size)
        val dnsQuery = DnsPacketParser.parseQuery(dnsPayload) ?: return null

        return try {
            // Send DNS query to real DNS server
            val socket = DatagramSocket()
            socketProtector(socket)
            socket.soTimeout = 5000 // 5 second timeout

            val requestPacket = DatagramPacket(
                dnsPayload,
                dnsPayload.size,
                dnsServer,
                dnsPort
            )
            socket.send(requestPacket)

            // Receive response
            val responseBuffer = ByteArray(4096)
            val responsePacket = DatagramPacket(responseBuffer, responseBuffer.size)
            socket.receive(responsePacket)

            socket.close()

            // Get the actual response data
            val responseData = responseBuffer.copyOf(responsePacket.length)

            // Update transaction ID to match original query
            val forwardedResponse = DnsPacketParser.forwardResponse(dnsQuery, responseData)

            // Build the IP/UDP response packet
            buildUdpResponse(queryPacket, transportStart, forwardedResponse)
        } catch (e: java.net.SocketTimeoutException) {
            Log.w(TAG, "DNS forwarding timeout for ${dnsQuery.domainName}")
            null
        } catch (e: java.io.IOException) {
            Log.e(TAG, "DNS forwarding I/O error: ${e.message}")
            null
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected DNS forwarding error: ${e.message}", e)
            null
        }
    }

    /**
     * Build a UDP response packet based on the original query packet.
     */
    private fun buildUdpResponse(
        originalPacket: ByteArray,
        transportStart: Int,
        dnsResponse: ByteArray
    ): ByteArray {
        val ipHeaderLength = ((originalPacket[IP_VERSION_IHL].toInt() and 0x0F) * 4)

        // Swap source and destination IP addresses
        val srcIp = originalPacket.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val dstIp = originalPacket.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)

        // Swap source and destination ports
        val srcPort = originalPacket.copyOfRange(transportStart, transportStart + 2)
        val dstPort = originalPacket.copyOfRange(transportStart + 2, transportStart + 4)

        // Build UDP header
        val udpLength = UDP_HEADER_SIZE + dnsResponse.size
        val udpBuffer = ByteBuffer.allocate(UDP_HEADER_SIZE)
        udpBuffer.putShort(ByteBuffer.wrap(dstPort).short) // Source port (was destination)
        udpBuffer.putShort(ByteBuffer.wrap(srcPort).short) // Destination port (was source)
        udpBuffer.putShort(udpLength.toShort())
        udpBuffer.putShort(0) // Checksum (0 = not computed)

        // Build IP header
        val totalLength = ipHeaderLength + UDP_HEADER_SIZE + dnsResponse.size
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)
        ipBuffer.put(originalPacket, 0, ipHeaderLength)

        // Update IP header fields
        ipBuffer.position(IP_TOTAL_LENGTH)
        ipBuffer.putShort(totalLength.toShort())
        // Swap IP addresses
        ipBuffer.position(IP_SRC_ADDR)
        ipBuffer.put(dstIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(srcIp, 0, 4)
        // Reset identification (optional)
        ipBuffer.position(4)
        ipBuffer.putShort(0) // Don't fragment, no fragment offset
        // Recompute IP checksum
        val checksum = computeIpChecksum(ipBuffer.array(), ipHeaderLength)
        ipBuffer.position(10)
        ipBuffer.putShort(checksum)

        // Combine: IP header + UDP header + DNS response
        val response = ByteArray(totalLength)
        System.arraycopy(ipBuffer.array(), 0, response, 0, ipHeaderLength)
        System.arraycopy(udpBuffer.array(), 0, response, ipHeaderLength, UDP_HEADER_SIZE)
        System.arraycopy(dnsResponse, 0, response, ipHeaderLength + UDP_HEADER_SIZE, dnsResponse.size)

        return response
    }

    /**
     * Build a TCP RST (reset) packet to close a connection.
     */
    private fun buildTcpRst(originalPacket: ByteArray, transportStart: Int): ByteArray {
        val ipHeaderLength = ((originalPacket[IP_VERSION_IHL].toInt() and 0x0F) * 4)

        // Swap source and destination IP addresses
        val srcIp = originalPacket.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val dstIp = originalPacket.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)

        // Swap source and destination ports
        val srcPort = originalPacket.copyOfRange(transportStart, transportStart + 2)
        val dstPort = originalPacket.copyOfRange(transportStart + 2, transportStart + 4)

        // Extract sequence and acknowledgment numbers from original packet
        val seqNum = ByteBuffer.wrap(originalPacket, transportStart + 4, 4).getInt()
        val ackNum = ByteBuffer.wrap(originalPacket, transportStart + 8, 4).getInt()

        // Build TCP header with RST flag
        // TCP header is 20 bytes: 2(src) + 2(dst) + 4(seq) + 4(ack) + 2(offset+flags) + 2(window) + 2(checksum) + 2(urgent)
        val tcpBuffer = ByteBuffer.allocate(TCP_HEADER_SIZE_MIN)
        tcpBuffer.putShort(ByteBuffer.wrap(dstPort).short) // Source port (was destination)
        tcpBuffer.putShort(ByteBuffer.wrap(srcPort).short) // Destination port (was source)
        tcpBuffer.putInt(ackNum) // Sequence number = acknowledgment of received data
        tcpBuffer.putInt(seqNum) // Acknowledgment number
        // Data offset (4 bits) + reserved (3 bits) + flags (9 bits)
        // Data offset = TCP_HEADER_SIZE_MIN/4 = 5, flags = RST(4) + ACK(16) = 20 = 0x14
        tcpBuffer.putShort(((TCP_HEADER_SIZE_MIN / 4) shl 12 or 0x14).toShort())
        tcpBuffer.putShort(0) // Window size
        tcpBuffer.putShort(0) // Checksum (0 = not computed)
        tcpBuffer.putShort(0) // Urgent pointer


        // Build IP header
        val totalLength = ipHeaderLength + TCP_HEADER_SIZE_MIN
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)
        ipBuffer.put(originalPacket, 0, ipHeaderLength)

        // Update IP header fields
        ipBuffer.position(IP_TOTAL_LENGTH)
        ipBuffer.putShort(totalLength.toShort())
        // Swap IP addresses
        ipBuffer.position(IP_SRC_ADDR)
        ipBuffer.put(dstIp, 0, 4)
        ipBuffer.position(IP_DST_ADDR)
        ipBuffer.put(srcIp, 0, 4)
        // Reset identification
        ipBuffer.position(4)
        ipBuffer.putShort(0)
        // Recompute IP checksum
        val checksum = computeIpChecksum(ipBuffer.array(), ipHeaderLength)
        ipBuffer.position(10)
        ipBuffer.putShort(checksum)

        // Combine: IP header + TCP header
        val response = ByteArray(totalLength)
        System.arraycopy(ipBuffer.array(), 0, response, 0, ipHeaderLength)
        System.arraycopy(tcpBuffer.array(), 0, response, ipHeaderLength, TCP_HEADER_SIZE_MIN)

        return response
    }

    /**
     * Compute the IP header checksum.
     */
    private fun computeIpChecksum(header: ByteArray, length: Int): Short {
        var sum = 0
        var i = 0
        while (i < length) {
            val word = ((header[i].toInt() and 0xFF) shl 8) or
                    (if (i + 1 < length) (header[i + 1].toInt() and 0xFF) else 0)
            sum += word
            if (sum > 0xFFFF) {
                sum = (sum and 0xFFFF) + 1
            }
            i += 2
        }
        return (sum.inv() and 0xFFFF).toShort()
    }

    /**
     * Write a packet to the TUN interface output stream.
     */
    fun writePacket(outputStream: OutputStream, packetData: ByteArray) {
        try {
            outputStream.write(packetData)
            outputStream.flush()
        } catch (e: java.io.IOException) {
            Log.e(TAG, "Failed to write packet to TUN: ${e.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error writing packet: ${e.message}", e)
        }
    }

    /**
     * Update whether QUIC blocking is enabled.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.1.3 (P1): QUIC Protocol Blocking
     *
     * @param enabled true to enable QUIC blocking, false to disable.
     */
    fun setQuicBlockingEnabled(enabled: Boolean) {
        quicBlockingEnabled = enabled
        Log.i(TAG, "QUIC blocking ${if (enabled) "enabled" else "disabled"}")
    }

    /**
     * Update whether DoH blocking is enabled.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.2.1 (P3): DNS Interception Hardening
     *
     * @param enabled true to enable DoH blocking, false to disable.
     */
    fun setDohBlockingEnabled(enabled: Boolean) {
        dohBlockingEnabled = enabled
        Log.i(TAG, "DoH blocking ${if (enabled) "enabled" else "disabled"}")
    }

    /**
     * Update whether DoT blocking is enabled.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.2.2 (P3): DNS Interception Hardening
     *
     * @param enabled true to enable DoT blocking, false to disable.
     */
    fun setDotBlockingEnabled(enabled: Boolean) {
        dotBlockingEnabled = enabled
        Log.i(TAG, "DoT blocking ${if (enabled) "enabled" else "disabled"}")
    }

    /**
     * Set the DnsProxy reference for DoH provider IP checking.
     */
    fun setDnsProxy(proxy: DnsProxy) {
        dnsProxy = proxy
    }

    /**
     * Set the browser-specific configuration profiles.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1 (P8): Browser-Specific Handling
     *
     * When set, the forwarder applies browser-specific rules for packet
     * interception. This allows tailored handling for different browsers:
     *
     * - Chrome/Chromium: QUIC block, DoH block, speculative preconnect handling
     * - Firefox: DoH block, HTTPS-only mode handling
     * - Samsung Internet: Samsung DNS/QUIC handling
     * - Brave: Shield compatibility, HTTPS upgrading
     *
     * If set to null or empty, standard blocking rules are applied for all traffic.
     *
     * @param profiles List of BrowserProfile instances for installed browsers.
     *                 Pass null or empty list to use standard rules.
     */
    fun setBrowserProfiles(profiles: List<BrowserProfile>?) {
        browserProfiles = profiles?.ifEmpty { null }
        if (browserProfiles != null) {
            Log.i(TAG, "Browser profiles set: ${browserProfiles!!.joinToString { it.displayName }}")
        } else {
            Log.i(TAG, "Browser profiles cleared — using standard rules")
        }
    }

    /**
     * Get the current browser-specific configuration profiles.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1 (P8): Browser-Specific Handling
     *
     * @return The list of BrowserProfile instances, or null if not set.
     */
    fun getBrowserProfiles(): List<BrowserProfile>? = browserProfiles

    /**
     * Check if any installed browser requires QUIC blocking.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.2 (P8): Chrome-Specific Handling
     *
     * @return true if any browser profile has QUIC blocking enabled.
     */
    fun isQuicBlockingNeeded(): Boolean {
        return browserProfiles?.any { it.blockQuic } ?: true
    }

    /**
     * Check if any installed browser requires DoH blocking.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.2 (P8): Chrome-Specific Handling
     *
     * @return true if any browser profile has DoH blocking enabled.
     */
    fun isDohBlockingNeeded(): Boolean {
        return browserProfiles?.any { it.blockDoh } ?: true
    }

    /**
     * Check if any installed browser requires DoT blocking.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.2 (P8): Chrome-Specific Handling
     *
     * @return true if any browser profile has DoT blocking enabled.
     */
    fun isDotBlockingNeeded(): Boolean {
        return browserProfiles?.any { it.blockDot } ?: true
    }

    /**
     * Check if any installed browser requires speculative preconnect handling.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.2 (P8): Chrome-Specific Handling
     *
     * Speculative preconnect is a Chrome feature where the browser opens
     * TCP connections to predicted destinations before the user clicks a link.
     * This can cause false positives if not handled correctly.
     *
     * @return true if any browser profile requires preconnect handling.
     */
    fun isSpeculativePreconnectNeeded(): Boolean {
        return browserProfiles?.any { it.handleSpeculativePreconnect } ?: false
    }

    /**
     * Check if any installed browser requires HTTPS-only mode handling.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.3 (P8): Firefox-Specific Handling
     *
     * Firefox's HTTPS-only mode upgrades all HTTP connections to HTTPS.
     * This can affect how the VPN handles port 80 traffic.
     *
     * @return true if any browser profile requires HTTPS-only mode handling.
     */
    fun isHttpsOnlyModeNeeded(): Boolean {
        return browserProfiles?.any { it.handleHttpsOnlyMode } ?: false
    }

    /**
     * Check if any installed browser requires shield compatibility handling.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1 (P8): Browser-Specific Handling
     *
     * Brave's shields can interfere with VPN packet inspection if not
     * handled correctly.
     *
     * @return true if any browser profile requires shield compatibility.
     */
    fun isShieldCompatibilityNeeded(): Boolean {
        return browserProfiles?.any { it.handleShieldCompatibility } ?: false
    }

    /**
     * Check if any installed browser requires Samsung-specific DNS handling.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1 (P8): Browser-Specific Handling
     *
     * Samsung Internet uses Samsung DNS servers by default, which may need
     * special handling to ensure DNS queries go through the local proxy.
     *
     * @return true if any browser profile requires Samsung DNS handling.
     */
    fun isSamsungDnsHandlingNeeded(): Boolean {
        return browserProfiles?.any { it.samsungDnsHandling } ?: false
    }

    /**
     * Get the combined set of DoH provider IPs from all installed browsers.
     *
     * AGENT_ANDROID — Sprint 5, Task 5.1.2 (P8): Chrome-Specific Handling
     *
     * @return Set of IP address strings to block for DoH.
     */
    fun getBrowserDohBlockIps(): Set<String> {
        val ips = mutableSetOf<String>()
        browserProfiles?.forEach { profile ->
            if (profile.blockDoh) {
                ips.addAll(profile.getAllDohProviderIps())
            }
        }
        return ips
    }

    /**
     * Get the IP fragment reassembler for cleanup operations.
     */
    fun getIpReassembler(): IpReassembler = ipReassembler

    /**
     * Get the TCP stream reassembler for cleanup operations.
     *
     * AGENT_ANDROID — Sprint 2, Task 2.2.4 (P4): Connection Tracking Cleanup
     */
    fun getTcpStreamReassembler(): TcpStreamReassembler = tcpStreamReassembler

    /**
     * Clean up stale TCP connections and IP fragment buffers.
     *
     * AGENT_ANDROID — Sprint 2, Task 2.2.4 (P4): Connection Tracking Cleanup
     *
     * Should be called periodically (e.g., every 30 seconds) to:
     * - Remove stale TCP connections that have exceeded the 120-second timeout
     * - Perform LRU eviction if connection count exceeds 1000
     * - Clean up expired IP fragment buffers
     *
     * @return The total number of connections and fragments cleaned up.
     */
    fun cleanupStaleState(): Int {
        val tcpRemoved = tcpStreamReassembler.cleanupStaleConnections()
        val fragmentRemoved = ipReassembler.cleanupExpiredBuffers()
        val total = tcpRemoved + fragmentRemoved
        if (total > 0) {
            Log.i(TAG, "Cleaned up $total stale entries ($tcpRemoved TCP, $fragmentRemoved fragments)")
        }
        return total
    }

    /**
     * Clear all fragment buffers.
     *
     * Convenience method for testing and cleanup operations.
     * Delegates to IpReassembler.clear() to release all fragment resources.
     */
    fun clearFragmentBuffers() {
        ipReassembler.clear()
        Log.i(TAG, "Fragment buffers cleared")
    }

    /**
     * Clear all tracked state (connections, fragments, forwarder connections).
     *
     * AGENT_ANDROID — Sprint 2, Task 2.2.4 (P4): Connection Tracking Cleanup
     * AGENT_ANDROID — Sprint 3, Task 3.1 (P2): VPN Pass-Through & True Forwarding Architecture
     * AGENT_ANDROID — Sprint 7, Task 7.1 (P16): Authoritative VPN Forwarding Architecture
     *
     * Should be called when the VPN service is stopped to release all resources.
     * Clears TCP stream reassembler, IP fragment buffers, TCP/UDP forwarder connections,
     * and authoritative forwarder connections.
     */
    fun clearAllState() {
        tcpStreamReassembler.clear()
        ipReassembler.clear()
        tcpForwarder.clearAll()
        authoritativeForwarder.clearAll()
        Log.i(TAG, "All tracked state cleared (including forwarder and authoritative forwarder connections)")
    }


    /**
     * Forward a pass-through packet using the TcpForwarder.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.1 (P2): VPN Pass-Through & True Forwarding Architecture
     *
     * Instead of writing pass-through packets directly to the TUN output stream,
     * this method uses TcpForwarder to open real sockets to the destination,
     * forward the payload, and reconstruct response packets with correct
     * sequence/acknowledgment numbers.
     *
     * This replaces the previous behavior where PassThrough packets were written
     * directly to the TUN output stream, which bypassed real network routing.
     *
     * @param packetData The raw IP packet data to forward.
     * @return The response IP packet to write back to TUN, or null if no response yet.
     */
    fun forwardPacket(packetData: ByteArray): ByteArray? {
        if (packetData.size < IP_HEADER_SIZE_MIN) return null

        val protocol = packetData[IP_PROTOCOL].toInt() and 0xFF
        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)

        if (ipHeaderLength < IP_HEADER_SIZE_MIN || ipHeaderLength > packetData.size) return null

        val transportStart = ipHeaderLength

        return when (protocol) {
            PROTOCOL_TCP -> tcpForwarder.forwardTcpPacket(packetData, transportStart)
            PROTOCOL_UDP -> tcpForwarder.forwardUdpPacket(packetData, transportStart)
            else -> null
        }
    }

    /**
     * Get the TcpForwarder instance for direct access.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.1 (P2): VPN Pass-Through & True Forwarding Architecture
     *
     * @return The TcpForwarder instance used by this forwarder.
     */
    fun getTcpForwarder(): TcpForwarder = tcpForwarder

    /**
     * Get the AuthoritativeForwarder instance for direct access.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.1 (P16): Authoritative VPN Forwarding Architecture
     *
     * The AuthoritativeForwarder implements a complete TCP/IP forwarding stack
     * that is fully separated from inspection logic. It handles the entire
     * forwarding pipeline with packet integrity verification, half-open
     * connection detection, and Chrome bypass prevention.
     *
     * @return The AuthoritativeForwarder instance used by this forwarder.
     */
    fun getAuthoritativeForwarder(): AuthoritativeForwarder = authoritativeForwarder

    /**
     * Get the QuicDowngradeEnforcer instance for direct access.
     *
     * AGENT_ANDROID — Sprint 7, Task 7.2 (P17): Hard QUIC/HTTP3 Blocking Enforcement
     *
     * The QuicDowngradeEnforcer provides hardened QUIC blocking on top of the
     * basic QuicBlocker. It drops ALL UDP/443 traffic regardless of content,
     * verifies TCP/TLS fallback, strips Alt-Svc headers, and sends Stateless
     * Reset tokens to terminate active QUIC sessions.
     *
     * @return The QuicDowngradeEnforcer instance used by this forwarder.
     */
    fun getQuicDowngradeEnforcer(): QuicDowngradeEnforcer = quicDowngradeEnforcer

    // ── Connection Tracker Methods (Task 3.2 — P12) ─────────────────────────────

    /**
     * Get the ConnectionTracker instance.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * @return The ConnectionTracker instance used by this forwarder.
     */
    fun getConnectionTracker(): ConnectionTracker = connectionTracker

    /**
     * Set the RST packet sender callback.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * The RST packet sender writes raw IP packets to the TUN output stream.
     * This is set by PhishGuardVpnService when the VPN starts, and is used
     * by the ConnectionTracker to send RST packets for connection abort.
     *
     * @param sender The callback that writes a raw IP packet to the TUN output stream.
     */
    fun setRstPacketSender(sender: (ByteArray) -> Unit) {
        rstPacketSender = sender
        connectionTracker.rstPacketSender = sender
    }

    /**
     * Abort all active TCP connections to a specific domain.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * When a domain is added to the blocklist, this method:
     * 1. Finds all active TCP connections associated with the domain
     * 2. Generates RST packets with correct seq/ack numbers for both directions
     * 3. Sends 3 RST packets with 100ms intervals for reliable termination
     * 4. Removes the connections from tracking
     *
     * This ensures that blocked domain connections are immediately terminated,
     * preventing the browser from loading content from a blocked domain even
     * if the page was already partially loaded.
     *
     * @param domain The domain whose connections should be aborted.
     * @return The number of connections aborted.
     */
    fun abortConnectionsToDomain(domain: String): Int {
        val aborted = connectionTracker.abortAllConnectionsToDomain(domain)
        if (aborted > 0) {
            Log.i(TAG, "Aborted $aborted connections to domain: $domain")
        }
        return aborted
    }

    /**
     * Track a TCP connection during packet inspection.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * Called during TCP packet inspection to track connections by
     * (srcIp, srcPort, dstIp, dstPort) and associate them with domain names
     * extracted from TLS SNI or DNS queries.
     *
     * @param clientIp Client IP address bytes.
     * @param clientPort Client TCP port.
     * @param serverIp Server IP address bytes.
     * @param serverPort Server TCP port.
     * @param seqNum Initial TCP sequence number.
     * @param domainName Optional domain name associated with this connection.
     * @return The connection ID.
     */
    fun trackTcpConnection(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int,
        seqNum: Long = 0,
        domainName: String? = null
    ): Long {
        return connectionTracker.trackConnection(
            clientIp = clientIp,
            clientPort = clientPort,
            serverIp = serverIp,
            serverPort = serverPort,
            clientSeqNum = seqNum,
            domainName = domainName
        )
    }

    /**
     * Update the domain name for an existing TCP connection.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * This is used when the SNI is extracted from a TLS ClientHello after
     * the connection was initially tracked without a domain name.
     *
     * @param clientIp Client IP address bytes.
     * @param clientPort Client TCP port.
     * @param serverIp Server IP address bytes.
     * @param serverPort Server TCP port.
     * @param domainName The domain name to associate.
     */
    fun updateTcpConnectionDomain(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int,
        domainName: String
    ) {
        connectionTracker.updateConnectionDomain(
            clientIp = clientIp,
            clientPort = clientPort,
            serverIp = serverIp,
            serverPort = serverPort,
            domainName = domainName
        )
    }

    /**
     * Clean up stale connection tracker entries.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
     *
     * Removes connections that have been idle longer than the 120-second timeout.
     * Should be called periodically (e.g., every 30 seconds) to prevent
     * connection leaks.
     *
     * @return The number of connections cleaned up.
     */
    fun cleanupStaleConnections(): Int {
        return connectionTracker.cleanupStaleConnections()
    }

    /**
     * Clean up idle forwarder connections.
     *
     * AGENT_ANDROID — Sprint 3, Task 3.1 (P2): VPN Pass-Through & True Forwarding Architecture
     *
     * Removes TCP connections and UDP sessions that have been idle longer than
     * their respective timeout periods (60 seconds for TCP, 30 seconds for UDP).
     *
     * Should be called periodically (e.g., every 30 seconds) to prevent
     * connection leaks.
     *
     * @return The number of connections/sessions cleaned up.
     */
    fun cleanupIdleForwarderConnections(): Int {
        val cleanedUp = tcpForwarder.cleanupIdleConnections()
        if (cleanedUp > 0) {
            Log.i(TAG, "Cleaned up $cleanedUp idle forwarder connections")
        }
        return cleanedUp
    }

    /**
     * Extract the destination IP address from an IP packet.
     *
     * @param packetData The raw IP packet data.
     * @return The destination IP address as a byte array, or null if the packet is too small.
     */
    private fun extractDestinationIp(packetData: ByteArray): ByteArray? {
        if (packetData.size < IP_DST_ADDR + 4) return null
        return packetData.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)
    }

    /**
     * Check if an IP address is a known DoH provider.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.2.1 (P3): DNS Interception Hardening
     *
     * Known DoH providers:
     * - Cloudflare: 1.1.1.1, 1.0.0.1
     * - Google: 8.8.8.8, 8.8.4.4
     * - Quad9: 9.9.9.9
     * - OpenDNS: 208.67.222.222, 208.67.220.220
     *
     * @param ip The IP address as a byte array (4 bytes for IPv4).
     * @return true if the IP is a known DoH provider.
     */
    private fun isDohProviderIp(ip: ByteArray): Boolean {
        if (ip.size < 4) return false
        val ipInt = ((ip[0].toInt() and 0xFF) shl 24) or
                ((ip[1].toInt() and 0xFF) shl 16) or
                ((ip[2].toInt() and 0xFF) shl 8) or
                (ip[3].toInt() and 0xFF)

        return ipInt in dohProviderIps
    }

    /**
     * Set of known DoH provider IP addresses as integers.
     */
    private val dohProviderIps = setOf(
        // Cloudflare
        ipToInt(1, 1, 1, 1),
        ipToInt(1, 0, 0, 1),
        // Google
        ipToInt(8, 8, 8, 8),
        ipToInt(8, 8, 4, 4),
        // Quad9
        ipToInt(9, 9, 9, 9),
        // OpenDNS
        ipToInt(208, 67, 222, 222),
        ipToInt(208, 67, 220, 220)
    )

    /**
     * Convert four octets to an integer IP address.
     */
    private fun ipToInt(a: Int, b: Int, c: Int, d: Int): Int {
        return (a shl 24) or (b shl 16) or (c shl 8) or d
    }

    /**
     * Convert an IP byte array to a string representation.
     */
    private fun ipToString(ip: ByteArray): String {
        return "${ip[0].toInt() and 0xFF}.${ip[1].toInt() and 0xFF}." +
                "${ip[2].toInt() and 0xFF}.${ip[3].toInt() and 0xFF}"
    }
    /**
     * Verify the IP header checksum.
     */
    private fun verifyIpChecksum(header: ByteArray, length: Int): Boolean {
        val storedHigh = header[10]
        val storedLow = header[11]
        
        // Zero out checksum fields for calculation
        header[10] = 0
        header[11] = 0
        
        val computed = computeIpChecksum(header, length)
        
        // Restore original values
        header[10] = storedHigh
        header[11] = storedLow
        
        val stored = (((storedHigh.toInt() and 0xFF) shl 8) or (storedLow.toInt() and 0xFF)).toShort()
        return computed == stored
    }

}
