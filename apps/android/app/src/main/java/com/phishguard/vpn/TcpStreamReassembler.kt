/**
 * TCP stream reassembler for Phishtra VPN service.
 *
 * AGENT_ANDROID — Sprint 2: TLS SNI Inspection & TCP Stream Reassembly (Task 2.2 — P4)
 *
 * Tracks TCP connections by (srcIp, dstIp, srcPort, dstPort) and maintains
 * per-connection buffers for reassembling TCP segments in order.
 *
 * Features:
 * - Per-connection reassembly buffers using TreeMap for out-of-order segments
 * - Handles retransmitted segments (replaces existing data)
 * - Stale connection cleanup after 120 seconds
 * - Max 1000 concurrent tracked connections with LRU eviction
 * - Sequence number tracking for correct ordering
 *
 * Privacy: All TCP stream data is processed in-memory and discarded
 * after reassembly or connection teardown. No packet contents are logged
 * or stored beyond what is needed for TLS SNI extraction.
 */
package com.phishguard.vpn

import android.util.Log
import java.util.TreeMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Represents a tracked TCP connection with its reassembly buffer.
 */
class TcpConnection(
    /** Source IP address (4 bytes for IPv4). */
    val srcIp: ByteArray,
    /** Destination IP address (4 bytes for IPv4). */
    val dstIp: ByteArray,
    /** Source TCP port. */
    val srcPort: Int,
    /** Destination TCP port. */
    val dstPort: Int,
    /** Initial sequence number from SYN. */
    var initialSeqNum: Long = 0,
    /** Whether the connection has been established (SYN-ACK received). */
    var isEstablished: Boolean = false,
    /** Whether the connection has been closed (FIN/RST received). */
    var isClosed: Boolean = false,
    /** Timestamp of last activity (used for timeout detection). */
    var lastActivityTime: Long = System.currentTimeMillis(),
    /** The reassembled data buffer (in order). */
    val reassembledData: MutableList<Byte> = mutableListOf(),
    /** Out-of-order segments buffer: sequence number -> data bytes. */
    val outOfOrderSegments: TreeMap<Long, ByteArray> = TreeMap(),
    /** The next expected sequence number for in-order data. */
    var nextExpectedSeqNum: Long = 0,
    /** Whether we have seen the ClientHello (for TLS connections). */
    var hasSeenClientHello: Boolean = false,
    /** Cached TLS payload for SNI extraction (first complete ClientHello). */
    var cachedTlsPayload: ByteArray? = null
) {
    /** Unique identifier for this connection. */
    val connectionId: String = "${ipToString(srcIp)}:$srcPort-${ipToString(dstIp)}:$dstPort"

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as TcpConnection
        return srcIp.contentEquals(other.srcIp) &&
                dstIp.contentEquals(other.dstIp) &&
                srcPort == other.srcPort &&
                dstPort == other.dstPort
    }

    override fun hashCode(): Int {
        var result = srcIp.contentHashCode()
        result = 31 * result + dstIp.contentHashCode()
        result = 31 * result + srcPort
        result = 31 * result + dstPort
        return result
    }

    companion object {
        private fun ipToString(ip: ByteArray): String {
            return "${ip[0].toInt() and 0xFF}.${ip[1].toInt() and 0xFF}." +
                    "${ip[2].toInt() and 0xFF}.${ip[3].toInt() and 0xFF}"
        }
    }
}

/**
 * Reassembles TCP streams by tracking connections and buffering
 * out-of-order segments until they can be delivered in order.
 *
 * This is essential for TLS SNI extraction because TLS ClientHello
 * messages may be split across multiple TCP segments or arrive
 * out of order.
 */
class TcpStreamReassembler {

    private val TAG = "TcpStreamReassembler"

    /** Maximum number of concurrent tracked connections. */
    companion object {
        const val MAX_CONCURRENT_CONNECTIONS = 1000
        /** Stale connection timeout in milliseconds (120 seconds). */
        const val CONNECTION_TIMEOUT_MS = 120_000L
        /** Maximum size of reassembled data per connection (64KB). */
        const val MAX_REASSEMBLY_SIZE = 65536
    }

    /** Active TCP connections tracked by connection key. */
    private val connections = ConcurrentHashMap<String, TcpConnection>()

    /** Total connections tracked since creation. */
    private val totalConnectionsTracked = AtomicInteger(0)

    /** Total connections evicted due to timeout. */
    private val totalConnectionsEvicted = AtomicInteger(0)

    /** Total connections evicted due to LRU limit. */
    private val totalConnectionsLruEvicted = AtomicInteger(0)

    /** Total segments reassembled. */
    private val totalSegmentsReassembled = AtomicInteger(0)

    /** Timestamp of last cleanup run. */
    private val lastCleanupTime = AtomicLong(System.currentTimeMillis())

    /** Cleanup interval in milliseconds (30 seconds). */
    private val CLEANUP_INTERVAL_MS = 30_000L

    // ── Public API ──────────────────────────────────────────────────────────────

    /**
     * Get or create a connection tracking entry for the given TCP packet.
     *
     * @param srcIp Source IP address bytes.
     * @param dstIp Destination IP address bytes.
     * @param srcPort Source TCP port.
     * @param dstPort Destination TCP port.
     * @param seqNum TCP sequence number.
     * @param flags TCP flags (SYN, ACK, FIN, RST).
     * @return The TcpConnection for this 4-tuple.
     */
    fun getOrCreateConnection(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        seqNum: Long,
        flags: Int
    ): TcpConnection {
        val key = buildConnectionKey(srcIp, dstIp, srcPort, dstPort)

        return connections.compute(key) { _, existing ->
            if (existing != null) {
                // Update existing connection
                existing.lastActivityTime = System.currentTimeMillis()

                // Handle SYN (new connection) — only if connection is closed or not established
                if (isSyn(flags) && (existing.isClosed || !existing.isEstablished)) {
                    existing.initialSeqNum = seqNum
                    existing.nextExpectedSeqNum = seqNum + 1
                    existing.isEstablished = false
                    existing.isClosed = false
                    existing.reassembledData.clear()
                    existing.outOfOrderSegments.clear()
                    existing.hasSeenClientHello = false
                    existing.cachedTlsPayload = null
                }

                // Handle SYN-ACK (connection established from server side)
                if (isSyn(flags) && isAck(flags) && !existing.isEstablished) {
                    existing.isEstablished = true
                }

                // Handle FIN or RST
                if (isFin(flags) || isRst(flags)) {
                    existing.isClosed = true
                }

                existing
            } else {
                // Create new connection
                totalConnectionsTracked.incrementAndGet()
                val conn = TcpConnection(
                    srcIp = srcIp,
                    dstIp = dstIp,
                    srcPort = srcPort,
                    dstPort = dstPort,
                    initialSeqNum = seqNum,
                    nextExpectedSeqNum = seqNum + 1,
                    isEstablished = isSyn(flags) && !isAck(flags)
                )
                conn
            }
        } ?: run {
            // Should never happen with compute()
            val conn = TcpConnection(
                srcIp = srcIp, dstIp = dstIp,
                srcPort = srcPort, dstPort = dstPort,
                initialSeqNum = seqNum,
                nextExpectedSeqNum = seqNum + 1,
                isEstablished = isSyn(flags) && !isAck(flags)
            )
            totalConnectionsTracked.incrementAndGet()
            connections[key] = conn
            conn
        }
    }

    /**
     * Add TCP payload data to the connection's reassembly buffer.
     * Handles in-order data, out-of-order segments, and retransmissions.
     *
     * @param connection The TCP connection to add data to.
     * @param seqNum The sequence number of this segment.
     * @param data The TCP payload data.
     * @return The reassembled data if a complete TLS record is available, null otherwise.
     */
    fun addData(
        connection: TcpConnection,
        seqNum: Long,
        data: ByteArray
    ): ByteArray? {
        if (data.isEmpty()) return null
        if (connection.isClosed) return null

        connection.lastActivityTime = System.currentTimeMillis()

        // Check if this is the expected next segment (in-order)
        val isFirstSegment = connection.reassembledData.isEmpty() && seqNum == connection.initialSeqNum
        if (seqNum == connection.nextExpectedSeqNum || isFirstSegment) {
            // In-order data — append to reassembled buffer
            appendData(connection, data)
            connection.nextExpectedSeqNum = seqNum + data.size
            totalSegmentsReassembled.incrementAndGet()

            // After appending in-order data, check if we can now process
            // any buffered out-of-order segments
            processOutOfOrderBuffer(connection)

            // Check if we have a complete TLS record
            return extractCompleteTlsRecord(connection)
        } else if (seqNum > connection.nextExpectedSeqNum) {
            // Out-of-order segment — buffer it
            // Check for retransmission (already have this data)
            val existingData = connection.outOfOrderSegments[seqNum]
            if (existingData != null && existingData.contentEquals(data)) {
                // Retransmission of already buffered data — ignore
                return null
            }

            // Buffer the out-of-order segment
            connection.outOfOrderSegments[seqNum] = data
            totalSegmentsReassembled.incrementAndGet()

            // Check if we can now extract a complete TLS record
            // (even with gaps, we might have enough for SNI)
            return tryExtractSniFromPartialData(connection)
        } else {
            // seqNum < nextExpectedSeqNum — retransmission or duplicate
            // This can happen if we already received this data via out-of-order buffer
            // Check if we need to update the out-of-order buffer
            if (connection.outOfOrderSegments.containsKey(seqNum)) {
                // This is a retransmission of a segment we already have buffered
                // Replace with the new data (might be different)
                connection.outOfOrderSegments[seqNum] = data
            }
            // Otherwise, this is old data we've already processed — ignore
            return null
        }
    }

    /**
     * Check if the given TCP payload contains a complete TLS record
     * and extract it if available.
     */
    private fun extractCompleteTlsRecord(connection: TcpConnection): ByteArray? {
        val data = connection.reassembledData
        if (data.size < 5) return null // Need at least TLS record header

        val bytes = data.toByteArray()

        // Check if it starts with a TLS record
        val contentType = bytes[0].toInt() and 0xFF
        if (contentType != 0x16) return null // Not a TLS handshake

        // Parse TLS record length
        val recordLength = ((bytes[3].toInt() and 0xFF) shl 8) or
                (bytes[4].toInt() and 0xFF)

        val totalRecordSize = 5 + recordLength

        if (bytes.size >= totalRecordSize) {
            // We have a complete TLS record
            val record = bytes.copyOf(totalRecordSize)
            connection.cachedTlsPayload = record
            connection.hasSeenClientHello = true

            // Remove the consumed data from the buffer
            val remaining = bytes.drop(totalRecordSize)
            connection.reassembledData.clear()
            connection.reassembledData.addAll(remaining)

            return record
        }

        return null // Incomplete TLS record
    }

    /**
     * Try to extract SNI from partial data (out-of-order segments).
     * This is a best-effort attempt — if we have enough data buffered
     * to form a complete ClientHello, we can extract the SNI even if
     * some segments are still missing.
     */
    private fun tryExtractSniFromPartialData(connection: TcpConnection): ByteArray? {
        // If we already have a cached TLS payload, return it
        if (connection.cachedTlsPayload != null) {
            return connection.cachedTlsPayload
        }

        // Try to build a contiguous buffer from reassembled data + out-of-order segments
        val contiguousData = buildContiguousBuffer(connection)
        if (contiguousData == null || contiguousData.size < 5) return null

        // Check if we have a complete TLS record in the contiguous buffer
        val contentType = contiguousData[0].toInt() and 0xFF
        if (contentType != 0x16) return null

        val recordLength = ((contiguousData[3].toInt() and 0xFF) shl 8) or
                (contiguousData[4].toInt() and 0xFF)

        val totalRecordSize = 5 + recordLength

        if (contiguousData.size >= totalRecordSize) {
            val record = contiguousData.copyOf(totalRecordSize)
            connection.cachedTlsPayload = record
            connection.hasSeenClientHello = true
            return record
        }

        return null
    }

    /**
     * Build a contiguous buffer from reassembled data and out-of-order segments.
     * Fills gaps with zeros (best-effort for SNI extraction).
     */
    private fun buildContiguousBuffer(connection: TcpConnection): ByteArray? {
        val reassembled = connection.reassembledData
        if (reassembled.isEmpty() && connection.outOfOrderSegments.isEmpty()) return null

        // Start with the reassembled data
        val buffer = mutableListOf<Byte>()
        buffer.addAll(reassembled)

        // Add out-of-order segments in order
        for ((seqNum, data) in connection.outOfOrderSegments) {
            val expectedPos = (seqNum - connection.nextExpectedSeqNum + reassembled.size).toInt()
            if (expectedPos < 0) continue // Overlapping data

            // Pad with zeros if there's a gap
            while (buffer.size < expectedPos) {
                buffer.add(0)
            }

            // Add the data
            for (i in data.indices) {
                val pos = expectedPos + i
                if (pos < buffer.size) {
                    buffer[pos] = data[i] // Overwrite existing
                } else {
                    buffer.add(data[i])
                }
            }
        }

        return buffer.toByteArray()
    }

    /**
     * Remove a tracked connection.
     *
     * @param connection The connection to remove.
     */
    fun removeConnection(connection: TcpConnection) {
        val key = buildConnectionKey(
            connection.srcIp, connection.dstIp,
            connection.srcPort, connection.dstPort
        )
        connections.remove(key)
    }

    /**
     * Remove a tracked connection by its 4-tuple.
     */
    fun removeConnectionByKey(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int
    ) {
        val key = buildConnectionKey(srcIp, dstIp, srcPort, dstPort)
        connections.remove(key)
    }

    /**
     * Clean up stale connections that have exceeded the timeout.
     * Also performs LRU eviction if the connection count exceeds the maximum.
     * Should be called periodically (e.g., every 30 seconds).
     *
     * @return The number of connections removed.
     */
    fun cleanupStaleConnections(): Int {
        val now = System.currentTimeMillis()
        var removedCount = 0

        // Remove stale connections
        val iterator = connections.entries.iterator()
        while (iterator.hasNext()) {
            val (_, conn) = iterator.next()
            if (now - conn.lastActivityTime > CONNECTION_TIMEOUT_MS) {
                iterator.remove()
                totalConnectionsEvicted.incrementAndGet()
                removedCount++
            }
        }

        // LRU eviction if at or over limit
        if (connections.size >= MAX_CONCURRENT_CONNECTIONS) {
            val toRemove = Math.max(1, connections.size - MAX_CONCURRENT_CONNECTIONS + 1)
            val sortedByActivity = connections.entries
                .sortedBy { it.value.lastActivityTime }
                .take(toRemove)

            for (entry in sortedByActivity) {
                connections.remove(entry.key)
                totalConnectionsLruEvicted.incrementAndGet()
                removedCount++
            }
        }

        lastCleanupTime.set(now)
        return removedCount
    }

    /**
     * Get the number of currently tracked connections.
     */
    fun getActiveConnectionCount(): Int = connections.size

    /**
     * Get the total number of connections tracked since creation.
     */
    fun getTotalConnectionsTracked(): Int = totalConnectionsTracked.get()

    /**
     * Get the total number of connections evicted due to timeout.
     */
    fun getTotalConnectionsEvicted(): Int = totalConnectionsEvicted.get()

    /**
     * Get the total number of connections evicted due to LRU limit.
     */
    fun getTotalConnectionsLruEvicted(): Int = totalConnectionsLruEvicted.get()

    /**
     * Get the total number of segments reassembled.
     */
    fun getTotalSegmentsReassembled(): Int = totalSegmentsReassembled.get()

    /**
     * Clear all tracked connections and reset statistics.
     */
    fun clear() {
        connections.clear()
        totalConnectionsTracked.set(0)
        totalConnectionsEvicted.set(0)
        totalConnectionsLruEvicted.set(0)
        totalSegmentsReassembled.set(0)
        Log.i(TAG, "All connections cleared")
    }

    /**
     * Check if cleanup should be performed (based on interval).
     */
    fun shouldRunCleanup(): Boolean {
        return System.currentTimeMillis() - lastCleanupTime.get() > CLEANUP_INTERVAL_MS
    }

    // ── Private Helpers ─────────────────────────────────────────────────────────

    /**
     * Build a unique key for a TCP connection 4-tuple.
     */
    private fun buildConnectionKey(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int
    ): String {
        return "${ipBytesToInt(srcIp)}:$srcPort-${ipBytesToInt(dstIp)}:$dstPort"
    }

    /**
     * Convert an IP address byte array to an integer for key generation.
     */
    private fun ipBytesToInt(ip: ByteArray): Int {
        return ((ip[0].toInt() and 0xFF) shl 24) or
                ((ip[1].toInt() and 0xFF) shl 16) or
                ((ip[2].toInt() and 0xFF) shl 8) or
                (ip[3].toInt() and 0xFF)
    }

    /**
     * Append data to the connection's reassembly buffer, respecting max size.
     */
    private fun appendData(connection: TcpConnection, data: ByteArray) {
        if (connection.reassembledData.size + data.size > MAX_REASSEMBLY_SIZE) {
            // Buffer full — trim oldest data
            val excess = connection.reassembledData.size + data.size - MAX_REASSEMBLY_SIZE
            if (excess >= connection.reassembledData.size) {
                connection.reassembledData.clear()
            } else {
                for (i in 0 until excess) {
                    if (connection.reassembledData.isNotEmpty()) {
                        connection.reassembledData.removeAt(0)
                    }
                }
            }
        }
        for (b in data) {
            connection.reassembledData.add(b)
        }
    }

    /**
     * Process the out-of-order buffer after in-order data has been appended.
     * Checks if any buffered segments can now be delivered in order.
     */
    private fun processOutOfOrderBuffer(connection: TcpConnection) {
        val iterator = connection.outOfOrderSegments.entries.iterator()
        while (iterator.hasNext()) {
            val (seqNum, data) = iterator.next()
            if (seqNum == connection.nextExpectedSeqNum) {
                // This segment can now be delivered in order
                appendData(connection, data)
                connection.nextExpectedSeqNum = seqNum + data.size
                iterator.remove()
            } else if (seqNum < connection.nextExpectedSeqNum) {
                // This segment is now stale (we already have newer data)
                iterator.remove()
            } else {
                // Remaining segments are still out of order
                break
            }
        }
    }

    /**
     * Check if the SYN flag is set.
     */
    private fun isSyn(flags: Int): Boolean = (flags and 0x02) != 0

    /**
     * Check if the ACK flag is set.
     */
    private fun isAck(flags: Int): Boolean = (flags and 0x10) != 0

    /**
     * Check if the FIN flag is set.
     */
    private fun isFin(flags: Int): Boolean = (flags and 0x01) != 0

    /**
     * Check if the RST flag is set.
     */
    private fun isRst(flags: Int): Boolean = (flags and 0x04) != 0
}
