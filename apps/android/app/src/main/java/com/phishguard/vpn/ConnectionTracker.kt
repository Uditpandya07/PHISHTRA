/**
 * TCP connection tracker for Phishtra VPN service.
 *
 * AGENT_ANDROID — Sprint 3: TCP Socket Termination & Connection Abort (Task 3.2 — P12)
 *
 * Tracks all TCP connections passing through the VPN and provides methods
 * to abort connections to specific domains. When a domain is added to the
 * blocklist, all active TCP connections to that domain are immediately
 * terminated by sending RST packets in both directions.
 *
 * Features:
 * - Tracks TCP connections by (sourceIp, sourcePort, destinationIp, destinationPort)
 * - Maps domain names to connection keys for targeted abort
 * - Provides abortAllConnectionsToDomain() to terminate all connections to a domain
 * - Generates bidirectional RST packets (client→server and server→client)
 * - Sends 3 RST packets with 100ms intervals for reliable termination
 * - Thread-safe via ConcurrentHashMap
 * - Memory bounded with max tracked connections and LRU eviction
 *
 * Privacy: Only connection metadata (IPs, ports, domain names) is tracked.
 * No packet contents are logged or stored. Connection data is discarded
 * after connection teardown or when the VPN stops.
 */
package com.phishguard.vpn

import android.util.Log
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Represents a tracked TCP connection.
 *
 * @param connectionId Unique identifier for this connection.
 * @param clientIp Client IP address bytes (4 bytes for IPv4).
 * @param clientPort Client TCP port.
 * @param serverIp Server IP address bytes (4 bytes for IPv4).
 * @param serverPort Server TCP port.
 * @param domainName The domain name associated with this connection (from SNI or DNS).
 * @param clientSeqNum Last known client sequence number.
 * @param serverSeqNum Last known server sequence number.
 * @param clientAckNum Last known client acknowledgment number.
 * @param serverAckNum Last known server acknowledgment number.
 * @param lastActivityTime Timestamp of last packet activity.
 * @param isActive Whether the connection is still active.
 */
data class TrackedConnection(
    val connectionId: Long,
    val clientIp: ByteArray,
    val clientPort: Int,
    val serverIp: ByteArray,
    val serverPort: Int,
    val domainName: String? = null,
    val clientSeqNum: Long = 0,
    val serverSeqNum: Long = 0,
    val clientAckNum: Long = 0,
    val serverAckNum: Long = 0,
    val lastActivityTime: Long = System.currentTimeMillis(),
    val isActive: Boolean = true
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as TrackedConnection
        return connectionId == other.connectionId
    }

    override fun hashCode(): Int = connectionId.hashCode()
}

/**
 * Key for identifying a TCP connection in the tracking map.
 */
private data class ConnectionKey(
    val clientIp: ByteArray,
    val clientPort: Int,
    val serverIp: ByteArray,
    val serverPort: Int
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as ConnectionKey
        return clientIp.contentEquals(other.clientIp) &&
                clientPort == other.clientPort &&
                serverIp.contentEquals(other.serverIp) &&
                serverPort == other.serverPort
    }

    override fun hashCode(): Int {
        var result = clientIp.contentHashCode()
        result = 31 * result + clientPort
        result = 31 * result + serverIp.contentHashCode()
        result = 31 * result + serverPort
        return result
    }
}

/**
 * Tracks all TCP connections passing through the VPN and provides methods
 * to abort connections to specific domains.
 *
 * Thread-safe: Uses ConcurrentHashMap for connection tracking and synchronized
 * blocks for domain-to-connection mapping.
 */
class ConnectionTracker {

    private val TAG = "ConnectionTracker"

    companion object {
        /** Maximum number of concurrent tracked connections. */
        const val MAX_TRACKED_CONNECTIONS = 1000

        /** Idle timeout for tracked connections in milliseconds (120 seconds). */
        const val CONNECTION_IDLE_TIMEOUT_MS = 120000L

        /** Number of RST packets to send for reliable termination. */
        const val RST_RETRY_COUNT = 3

        /** Interval between RST retries in milliseconds. */
        const val RST_RETRY_INTERVAL_MS = 100L

        /** Maximum number of domain-to-connection mappings. */
        const val MAX_DOMAIN_MAPPINGS = 5000

        // IP header offsets
        const val IP_VERSION_IHL = 0
        const val IP_TOTAL_LENGTH = 2
        const val IP_IDENTIFICATION = 4
        const val IP_FLAGS_FRAGMENT_OFFSET = 6
        const val IP_PROTOCOL = 9
        const val IP_SRC_ADDR = 12
        const val IP_DST_ADDR = 16
        const val IP_HEADER_SIZE_MIN = 20

        // TCP header offsets (relative to IP header end)
        const val TCP_SRC_PORT = 0
        const val TCP_DST_PORT = 2
        const val TCP_SEQ_NUM = 4
        const val TCP_ACK_NUM = 8
        const val TCP_FLAGS = 13
        const val TCP_WINDOW = 14
        const val TCP_HEADER_SIZE_MIN = 20

        // TCP flags
        const val TCP_FLAG_RST = 0x04
        const val TCP_FLAG_ACK = 0x10
        const val TCP_FLAG_RST_ACK = 0x14
    }

    // ── Connection Tracking ─────────────────────────────────────────────────────

    /** Map of connection key to tracked connection. */
    private val connections = ConcurrentHashMap<ConnectionKey, TrackedConnection>()

    /** Map of domain name to set of connection keys. */
    private val domainConnections = ConcurrentHashMap<String, MutableSet<ConnectionKey>>()

    /** Atomic counter for connection IDs. */
    private val connectionIdCounter = java.util.concurrent.atomic.AtomicLong(0)

    /** Total connections tracked. */
    private val totalConnectionsTracked = java.util.concurrent.atomic.AtomicInteger(0)

    /** Total connections aborted. */
    private val totalConnectionsAborted = java.util.concurrent.atomic.AtomicInteger(0)

    /** Total RST packets sent. */
    private val totalRstSent = java.util.concurrent.atomic.AtomicInteger(0)

    /** Callback to send a raw RST packet to the TUN interface. */
    var rstPacketSender: ((ByteArray) -> Unit)? = null

    // ── Public API ──────────────────────────────────────────────────────────────

    /**
     * Track a new TCP connection.
     *
     * @param clientIp Client IP address bytes.
     * @param clientPort Client TCP port.
     * @param serverIp Server IP address bytes.
     * @param serverPort Server TCP port.
     * @param clientSeqNum Initial client sequence number.
     * @param domainName Optional domain name associated with this connection.
     * @return The connection ID, or -1 if the connection was not tracked.
     */
    fun trackConnection(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int,
        clientSeqNum: Long = 0,
        domainName: String? = null
    ): Long {
        val key = ConnectionKey(clientIp, clientPort, serverIp, serverPort)

        // Check if already tracked
        if (connections.containsKey(key)) {
            return connections[key]!!.connectionId
        }

        // Enforce max connections
        if (connections.size >= MAX_TRACKED_CONNECTIONS) {
            evictOldestConnection()
        }

        val connectionId = connectionIdCounter.incrementAndGet()
        val connection = TrackedConnection(
            connectionId = connectionId,
            clientIp = clientIp,
            clientPort = clientPort,
            serverIp = serverIp,
            serverPort = serverPort,
            domainName = domainName,
            clientSeqNum = clientSeqNum,
            lastActivityTime = System.currentTimeMillis()
        )

        connections[key] = connection
        totalConnectionsTracked.incrementAndGet()

        // Track by domain name if available
        if (domainName != null) {
            synchronized(domainConnections) {
                val keys = domainConnections.getOrPut(domainName.lowercase()) { mutableSetOf() }
                keys.add(key)
                // Enforce max domain mappings
                if (domainConnections.size > MAX_DOMAIN_MAPPINGS) {
                    val oldestDomain = domainConnections.entries.minByOrNull { it.value.size }
                    oldestDomain?.let { domainConnections.remove(it.key) }
                }
            }
        }

        Log.v(TAG, "Connection tracked: id=$connectionId, " +
                "${ipToString(clientIp)}:$clientPort → ${ipToString(serverIp)}:$serverPort" +
                if (domainName != null) " (domain: $domainName)" else "")

        return connectionId
    }

    /**
     * Update the domain name for an existing connection.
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
    fun updateConnectionDomain(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int,
        domainName: String
    ) {
        val key = ConnectionKey(clientIp, clientPort, serverIp, serverPort)
        val connection = connections[key] ?: return

        // Update the connection with the domain name
        connections[key] = connection.copy(domainName = domainName)

        // Track by domain name
        synchronized(domainConnections) {
            val keys = domainConnections.getOrPut(domainName.lowercase()) { mutableSetOf() }
            keys.add(key)
        }

        Log.v(TAG, "Connection ${connection.connectionId} associated with domain: $domainName")
    }

    /**
     * Update connection state with sequence/acknowledgment numbers.
     *
     * @param clientIp Client IP address bytes.
     * @param clientPort Client TCP port.
     * @param serverIp Server IP address bytes.
     * @param serverPort Server TCP port.
     * @param clientSeqNum Client sequence number.
     * @param serverSeqNum Server sequence number.
     * @param clientAckNum Client acknowledgment number.
     * @param serverAckNum Server acknowledgment number.
     */
    fun updateConnectionState(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int,
        clientSeqNum: Long = -1,
        serverSeqNum: Long = -1,
        clientAckNum: Long = -1,
        serverAckNum: Long = -1
    ) {
        val key = ConnectionKey(clientIp, clientPort, serverIp, serverPort)
        val connection = connections[key] ?: return

        val updated = connection.copy(
            clientSeqNum = if (clientSeqNum >= 0) clientSeqNum else connection.clientSeqNum,
            serverSeqNum = if (serverSeqNum >= 0) serverSeqNum else connection.serverSeqNum,
            clientAckNum = if (clientAckNum >= 0) clientAckNum else connection.clientAckNum,
            serverAckNum = if (serverAckNum >= 0) serverAckNum else connection.serverAckNum,
            lastActivityTime = System.currentTimeMillis()
        )
        connections[key] = updated
    }

    /**
     * Mark a connection as inactive (e.g., on FIN or RST).
     *
     * @param clientIp Client IP address bytes.
     * @param clientPort Client TCP port.
     * @param serverIp Server IP address bytes.
     * @param serverPort Server TCP port.
     */
    fun markConnectionInactive(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int
    ) {
        val key = ConnectionKey(clientIp, clientPort, serverIp, serverPort)
        val connection = connections[key] ?: return

        connections[key] = connection.copy(
            isActive = false,
            lastActivityTime = System.currentTimeMillis()
        )
    }

    /**
     * Remove a connection from tracking.
     *
     * @param clientIp Client IP address bytes.
     * @param clientPort Client TCP port.
     * @param serverIp Server IP address bytes.
     * @param serverPort Server TCP port.
     */
    fun removeConnection(
        clientIp: ByteArray,
        clientPort: Int,
        serverIp: ByteArray,
        serverPort: Int
    ) {
        val key = ConnectionKey(clientIp, clientPort, serverIp, serverPort)
        val connection = connections.remove(key)

        // Remove from domain mapping
        if (connection?.domainName != null) {
            synchronized(domainConnections) {
                val keys = domainConnections[connection.domainName.lowercase()]
                keys?.remove(key)
                if (keys != null && keys.isEmpty()) {
                    domainConnections.remove(connection.domainName.lowercase())
                }
            }
        }
    }

    /**
     * Abort all active TCP connections to a specific domain.
     *
     * This method:
     * 1. Finds all connections associated with the domain
     * 2. Generates RST packets with correct seq/ack numbers for both directions
     * 3. Sends 3 RST packets with 100ms intervals for reliable termination
     * 4. Removes the connections from tracking
     *
     * @param domain The domain whose connections should be aborted.
     * @return The number of connections aborted.
     */
    fun abortAllConnectionsToDomain(domain: String?): Int {
        val normalizedDomain = domain?.lowercase()?.trim().orEmpty()
        if (normalizedDomain.isEmpty()) return 0
        var abortedCount = 0

        synchronized(domainConnections) {
            val keys = domainConnections[normalizedDomain] ?: return abortedCount

            // Create a copy to avoid ConcurrentModificationException
            val keysToAbort = keys.toList()
            keys.clear()
            domainConnections.remove(normalizedDomain)

            for (key in keysToAbort) {
                val connection = connections.remove(key)
                if (connection != null && connection.isActive) {
                    abortConnection(connection)
                    abortedCount++
                }
            }
        }

        if (abortedCount > 0) {
            Log.i(TAG, "Aborted $abortedCount connections to domain: $domain")
            totalConnectionsAborted.addAndGet(abortedCount)
        }

        return abortedCount
    }

    /**
     * Abort a single connection by sending RST packets in both directions.
     *
     * @param connection The connection to abort.
     */
    private fun abortConnection(connection: TrackedConnection) {
        // Build RST packets for both directions
        val clientToServerRst = buildRstPacket(
            srcIp = connection.clientIp,
            dstIp = connection.serverIp,
            srcPort = connection.clientPort,
            dstPort = connection.serverPort,
            seqNum = connection.clientAckNum,
            ackNum = connection.clientSeqNum
        )

        val serverToClientRst = buildRstPacket(
            srcIp = connection.serverIp,
            dstIp = connection.clientIp,
            srcPort = connection.serverPort,
            dstPort = connection.clientPort,
            seqNum = connection.serverAckNum,
            ackNum = connection.serverSeqNum
        )

        // Send RST packets with retries
        val sender = rstPacketSender
        if (sender != null) {
            for (i in 0 until RST_RETRY_COUNT) {
                // Send client→server RST
                sender(clientToServerRst)
                totalRstSent.incrementAndGet()

                // Send server→client RST
                sender(serverToClientRst)
                totalRstSent.incrementAndGet()

                if (i < RST_RETRY_COUNT - 1) {
                    // Wait before retry
                    try {
                        Thread.sleep(RST_RETRY_INTERVAL_MS)
                    } catch (e: InterruptedException) {
                        Thread.currentThread().interrupt()
                        break
                    }
                }
            }
        }

        Log.i(TAG, "Connection aborted: id=${connection.connectionId}, " +
                "${ipToString(connection.clientIp)}:${connection.clientPort} → " +
                "${ipToString(connection.serverIp)}:${connection.serverPort}" +
                if (connection.domainName != null) " (domain: ${connection.domainName})" else "")
    }

    /**
     * Build a TCP RST packet with correct sequence/acknowledgment numbers.
     *
     * The RST packet is constructed as a complete IP packet with:
     * - Correct source/destination IP addresses
     * - Correct source/destination TCP ports
     * - RST+ACK flags set
     * - Correct sequence number (should be the ACK number of the other side)
     * - Correct acknowledgment number (should be the SEQ number of the other side)
     * - Valid IP header checksum
     *
     * @param srcIp Source IP address bytes.
     * @param dstIp Destination IP address bytes.
     * @param srcPort Source TCP port.
     * @param dstPort Destination TCP port.
     * @param seqNum Sequence number for the RST packet.
     * @param ackNum Acknowledgment number for the RST packet.
     * @return The complete IP packet containing the TCP RST.
     */
    private fun buildRstPacket(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        seqNum: Long,
        ackNum: Long
    ): ByteArray {
        // Build TCP header with RST+ACK flags
        val tcpBuffer = ByteBuffer.allocate(TCP_HEADER_SIZE_MIN)
        tcpBuffer.putShort(srcPort.toShort()) // Source port
        tcpBuffer.putShort(dstPort.toShort()) // Destination port
        tcpBuffer.putInt((seqNum and 0xFFFFFFFFL).toInt()) // Sequence number
        tcpBuffer.putInt((ackNum and 0xFFFFFFFFL).toInt()) // Acknowledgment number
        // Data offset (4 bits) + reserved (3 bits) + flags (9 bits)
        // Data offset = TCP_HEADER_SIZE_MIN/4 = 5, flags = RST(4) + ACK(16) = 20 = 0x14
        tcpBuffer.putShort(((TCP_HEADER_SIZE_MIN / 4) shl 12 or TCP_FLAG_RST_ACK).toShort())
        tcpBuffer.putShort(0) // Window size
        tcpBuffer.putShort(0) // Checksum (0 = not computed)
        tcpBuffer.putShort(0) // Urgent pointer

        // Build IP header
        val ipHeaderLength = IP_HEADER_SIZE_MIN
        val totalLength = ipHeaderLength + TCP_HEADER_SIZE_MIN
        val ipBuffer = ByteBuffer.allocate(ipHeaderLength)

        ipBuffer.put(0x45.toByte()) // Version 4, IHL 5
        ipBuffer.put(0x00.toByte()) // DSCP/ECN
        ipBuffer.putShort(totalLength.toShort()) // Total length
        ipBuffer.putShort(0x0000.toShort()) // Identification
        ipBuffer.putShort(0x0000.toShort()) // Flags/Fragment offset
        ipBuffer.put(64.toByte()) // TTL
        ipBuffer.put(6.toByte()) // Protocol: TCP
        ipBuffer.putShort(0x0000.toShort()) // Header checksum (placeholder)
        ipBuffer.put(srcIp, 0, 4) // Source IP
        ipBuffer.put(dstIp, 0, 4) // Destination IP

        // Compute IP checksum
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
     * Get the number of active tracked connections.
     */
    fun getActiveConnectionCount(): Int = connections.count { it.value.isActive }

    /**
     * Get the total number of tracked connections.
     */
    fun getTotalConnectionCount(): Int = connections.size

    /**
     * Get the total number of connections tracked since creation.
     */
    fun getTotalConnectionsTracked(): Int = totalConnectionsTracked.get()

    /**
     * Get the total number of connections aborted.
     */
    fun getTotalConnectionsAborted(): Int = totalConnectionsAborted.get()

    /**
     * Get the total number of RST packets sent.
     */
    fun getTotalRstSent(): Int = totalRstSent.get()

    /**
     * Get all connections associated with a specific domain.
     *
     * @param domain The domain to look up.
     * @return List of tracked connections for the domain.
     */
    fun getConnectionsForDomain(domain: String): List<TrackedConnection> {
        val normalizedDomain = domain.lowercase().trim()
        synchronized(domainConnections) {
            val keys = domainConnections[normalizedDomain] ?: return emptyList()
            return keys.mapNotNull { connections[it] }
        }
    }

    /**
     * Check if there are any active connections to a specific domain.
     *
     * @param domain The domain to check.
     * @return true if there are active connections to the domain.
     */
    fun hasActiveConnectionsToDomain(domain: String): Boolean {
        val normalizedDomain = domain.lowercase().trim()
        synchronized(domainConnections) {
            val keys = domainConnections[normalizedDomain] ?: return false
            return keys.any { connections[it]?.isActive == true }
        }
    }

    /**
     * Clean up stale connections that have exceeded the idle timeout.
     *
     * @return The number of connections cleaned up.
     */
    fun cleanupStaleConnections(): Int {
        val now = System.currentTimeMillis()
        var cleanedUp = 0

        val staleKeys = mutableListOf<ConnectionKey>()
        for ((key, connection) in connections) {
            if (now - connection.lastActivityTime > CONNECTION_IDLE_TIMEOUT_MS) {
                staleKeys.add(key)
            }
        }

        for (key in staleKeys) {
            val connection = connections.remove(key)
            if (connection != null) {
                // Remove from domain mapping
                if (connection.domainName != null) {
                    synchronized(domainConnections) {
                        val keys = domainConnections[connection.domainName.lowercase()]
                        keys?.remove(key)
                        if (keys != null && keys.isEmpty()) {
                            domainConnections.remove(connection.domainName.lowercase())
                        }
                    }
                }
                cleanedUp++
                Log.v(TAG, "Stale connection cleaned up: id=${connection.connectionId}, " +
                        "timeout=${CONNECTION_IDLE_TIMEOUT_MS}ms")
            }
        }

        if (cleanedUp > 0) {
            Log.i(TAG, "Cleaned up $cleanedUp stale connections")
        }

        return cleanedUp
    }

    /**
     * Clear all tracked connections and domain mappings.
     *
     * Should be called when the VPN service is stopped.
     */
    fun clearAll() {
        connections.clear()
        domainConnections.clear()
        totalConnectionsTracked.set(0)
        totalConnectionsAborted.set(0)
        totalRstSent.set(0)
        Log.i(TAG, "All connections cleared")
    }

    fun clear() = clearAll()

    // ── Eviction ────────────────────────────────────────────────────────────────

    /**
     * Evict the oldest connection when the maximum is reached.
     */
    private fun evictOldestConnection() {
        val oldest = connections.minByOrNull { it.value.lastActivityTime }
        if (oldest != null) {
            val key = oldest.key
            val connection = connections.remove(key)
            if (connection != null) {
                // Remove from domain mapping
                if (connection.domainName != null) {
                    synchronized(domainConnections) {
                        val keys = domainConnections[connection.domainName.lowercase()]
                        keys?.remove(key)
                        if (keys != null && keys.isEmpty()) {
                            domainConnections.remove(connection.domainName.lowercase())
                        }
                    }
                }
                Log.w(TAG, "Connection evicted (LRU): id=${connection.connectionId}")
            }
        }
    }

    // ── Utility Methods ─────────────────────────────────────────────────────────

    /**
     * Convert an IP byte array to a string representation.
     */
    private fun ipToString(ip: ByteArray): String {
        return "${ip[0].toInt() and 0xFF}.${ip[1].toInt() and 0xFF}." +
                "${ip[2].toInt() and 0xFF}.${ip[3].toInt() and 0xFF}"
    }
}
