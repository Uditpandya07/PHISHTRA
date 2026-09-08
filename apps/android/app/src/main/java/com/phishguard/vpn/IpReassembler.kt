/**
 * IP fragment reassembly for Phishtra VPN service.
 *
 * AGENT_ANDROID — Sprint 2: Packet Fragmentation Handling (Task 2.1 — P5)
 *
 * Buffers IP fragments by (id, sourceIp, destinationIp, protocol) and
 * reassembles them when all fragments are received. Implements:
 * - 5-second timeout for incomplete fragments
 * - Max 500 concurrent fragment buffers with LRU eviction
 * - Support for jumbo frames up to 9000 bytes
 * - Fragment flood detection (>100 fragments in 1 minute)
 *
 * Privacy: Fragment data is held in memory only during reassembly.
 * Once reassembled or timed out, fragment data is discarded.
 * No fragment contents are logged or stored.
 */
package com.phishguard.vpn

import android.util.Log
import java.util.TreeMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Represents a single IP fragment waiting for reassembly.
 *
 * @param id The IP identification field (shared by all fragments of the same packet).
 * @param sourceIp The source IP address as a 4-byte array.
 * @param destinationIp The destination IP address as a 4-byte array.
 * @param protocol The IP protocol number (TCP=6, UDP=17, etc.).
 * @param totalLength The total reassembled packet length (from the last fragment's offset + its data length).
 * @param fragmentOffset The offset of this fragment's data in the reassembled packet (in 8-byte units).
 * @param moreFragments Whether more fragments follow (MF flag).
 * @param data The fragment payload data.
 * @param receivedAt Timestamp when this fragment was received (System.currentTimeMillis()).
 */
data class IpFragment(
    val id: Int,
    val sourceIp: ByteArray,
    val destinationIp: ByteArray,
    val protocol: Int,
    val totalLength: Int = 0,
    val fragmentOffset: Int = 0,
    val moreFragments: Boolean = false,
    val data: ByteArray = byteArrayOf(),
    val receivedAt: Long = System.currentTimeMillis()
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as IpFragment
        return id == other.id &&
                sourceIp.contentEquals(other.sourceIp) &&
                destinationIp.contentEquals(other.destinationIp) &&
                protocol == other.protocol &&
                fragmentOffset == other.fragmentOffset &&
                moreFragments == other.moreFragments
    }

    override fun hashCode(): Int {
        var result = id
        result = 31 * result + sourceIp.contentHashCode()
        result = 31 * result + destinationIp.contentHashCode()
        result = 31 * result + protocol
        result = 31 * result + fragmentOffset
        result = 31 * result + moreFragments.hashCode()
        return result
    }
}

/**
 * Key for identifying a group of fragments belonging to the same original packet.
 */
private data class FragmentKey(
    val id: Int,
    val sourceIp: ByteArray,
    val destinationIp: ByteArray,
    val protocol: Int
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (javaClass != other?.javaClass) return false
        other as FragmentKey
        return id == other.id &&
                sourceIp.contentEquals(other.sourceIp) &&
                destinationIp.contentEquals(other.destinationIp) &&
                protocol == other.protocol
    }

    override fun hashCode(): Int {
        var result = id
        result = 31 * result + sourceIp.contentHashCode()
        result = 31 * result + destinationIp.contentHashCode()
        result = 31 * result + protocol
        return result
    }
}

/**
 * IP fragment reassembler.
 *
 * Collects IP fragments, reassembles them into complete IP packets,
 * and handles edge cases like timeouts, eviction, and flood detection.
 *
 * Thread-safe: Uses ConcurrentHashMap and synchronized blocks for
 * fragment buffer access.
 */
class IpReassembler {

    private val TAG = "IpReassembler"

    // ── Constants ───────────────────────────────────────────────────────────────

    companion object {
        /** Maximum number of concurrent fragment buffers. */
        const val MAX_FRAGMENT_BUFFERS = 500

        /** Timeout for incomplete fragments in milliseconds. */
        const val FRAGMENT_TIMEOUT_MS = 5000L

        /** Maximum IP packet size (standard MTU). */
        const val MAX_IP_PACKET_SIZE = 65535

        /** Maximum jumbo frame size. */
        const val MAX_JUMBO_FRAME_SIZE = 9000

        /** Fragment flood threshold: max fragments per minute before warning. */
        const val FRAGMENT_FLOOD_THRESHOLD = 100

        /** Fragment flood detection window in milliseconds. */
        const val FRAGMENT_FLOOD_WINDOW_MS = 60000L

        // IP header offsets
        const val IP_VERSION_IHL = 0
        const val IP_TOTAL_LENGTH = 2
        const val IP_IDENTIFICATION = 4
        const val IP_FLAGS_FRAGMENT_OFFSET = 6
        const val IP_PROTOCOL = 9
        const val IP_SRC_ADDR = 12
        const val IP_DST_ADDR = 16
        const val IP_HEADER_SIZE_MIN = 20

        // Fragment flags (in 16-bit flags + offset field)
        const val MF_FLAG = 0x2000  // More Fragments flag (bit 13)
        const val DF_FLAG = 0x4000  // Don't Fragment flag (bit 14)
    }

    // ── Fragment Buffers ────────────────────────────────────────────────────────

    /**
     * Buffer holding fragments for a single original packet.
     * Uses TreeMap to sort fragments by offset for ordered reassembly.
     */
    private data class FragmentBuffer(
        val fragments: TreeMap<Int, IpFragment> = TreeMap(),
        var firstReceivedAt: Long = System.currentTimeMillis(),
        var lastAccessedAt: Long = System.currentTimeMillis(),
        var totalDataLength: Int = 0,
        var headerBytes: ByteArray? = null  // Store the IP header from the first fragment
    )

    /** Map of fragment key to fragment buffer. */
    private val buffers = ConcurrentHashMap<FragmentKey, FragmentBuffer>()

    /** LRU access order for eviction. */
    private val accessOrder = mutableListOf<FragmentKey>()

    /** Fragment flood detection counter. */
    private val fragmentTimestamps = mutableListOf<Long>()

    /** Total fragments received counter (for logging). */
    private val totalFragmentsReceived = AtomicInteger(0)

    /** Total reassembled packets counter. */
    private val totalReassembled = AtomicInteger(0)

    /** Total timed out fragments counter. */
    private val totalTimedOut = AtomicInteger(0)

    /** Total evicted buffers counter. */
    private val totalEvicted = AtomicInteger(0)

    // ── Public API ──────────────────────────────────────────────────────────────

    /**
     * Check if an IP packet is a fragment.
     *
     * A packet is a fragment if:
     * - The More Fragments (MF) flag is set, OR
     * - The fragment offset is non-zero
     *
     * @param packetData The raw IP packet data.
     * @return True if the packet is an IP fragment.
     */
    fun isFragment(packetData: ByteArray): Boolean {
        if (packetData.size < IP_HEADER_SIZE_MIN) return false

        val flagsAndOffset = ((packetData[IP_FLAGS_FRAGMENT_OFFSET].toInt() and 0xFF) shl 8) or
                (packetData[IP_FLAGS_FRAGMENT_OFFSET + 1].toInt() and 0xFF)

        val moreFragments = (flagsAndOffset and MF_FLAG) != 0
        val fragmentOffset = (flagsAndOffset and 0x1FFF) // Lower 13 bits

        return moreFragments || fragmentOffset > 0
    }

    /**
     * Add a fragment to the reassembly buffer.
     *
     * @param packetData The raw IP packet data containing the fragment.
     * @return The reassembled IP packet if all fragments are received, null otherwise.
     */
    fun addFragment(packetData: ByteArray): ByteArray? {
        if (packetData.size < IP_HEADER_SIZE_MIN) return null

        // Extract fragment information from IP header
        val ipHeaderLength = ((packetData[IP_VERSION_IHL].toInt() and 0x0F) * 4)
        if (ipHeaderLength < IP_HEADER_SIZE_MIN || ipHeaderLength > packetData.size) return null

        val id = ((packetData[IP_IDENTIFICATION].toInt() and 0xFF) shl 8) or
                (packetData[IP_IDENTIFICATION + 1].toInt() and 0xFF)

        val flagsAndOffset = ((packetData[IP_FLAGS_FRAGMENT_OFFSET].toInt() and 0xFF) shl 8) or
                (packetData[IP_FLAGS_FRAGMENT_OFFSET + 1].toInt() and 0xFF)

        val moreFragments = (flagsAndOffset and MF_FLAG) != 0
        val fragmentOffset = (flagsAndOffset and 0x1FFF) * 8 // Convert 8-byte units to bytes

        val protocol = packetData[IP_PROTOCOL].toInt() and 0xFF
        val sourceIp = packetData.copyOfRange(IP_SRC_ADDR, IP_SRC_ADDR + 4)
        val destinationIp = packetData.copyOfRange(IP_DST_ADDR, IP_DST_ADDR + 4)

        // Extract fragment data (everything after IP header)
        val fragmentData = if (ipHeaderLength < packetData.size) {
            packetData.copyOfRange(ipHeaderLength, packetData.size)
        } else {
            byteArrayOf()
        }

        // Calculate total reassembled data length
        val dataEnd = fragmentOffset + fragmentData.size

        // Track fragment for flood detection
        trackFragment()

        val key = FragmentKey(id, sourceIp, destinationIp, protocol)

        // Get or create fragment buffer
        val buffer = buffers.computeIfAbsent(key) { _ ->
            FragmentBuffer(
                firstReceivedAt = System.currentTimeMillis(),
                lastAccessedAt = System.currentTimeMillis()
            )
        }

        synchronized(buffer) {
            buffer.lastAccessedAt = System.currentTimeMillis()

            // Store the IP header from the first fragment (offset 0)
            if (fragmentOffset == 0 && buffer.headerBytes == null) {
                buffer.headerBytes = packetData.copyOfRange(0, ipHeaderLength)
            }

            // Detect and handle overlapping fragments (Task 8.9.2.3)
            val existing = buffer.fragments.floorEntry(fragmentOffset)
            if (existing != null) {
                val existingEnd = existing.key + existing.value.data.size
                if (existingEnd > fragmentOffset) {
                    // Overlap detected!
                    val overlapSize = existingEnd - fragmentOffset
                    Log.w(TAG, "Fragment overlap detected: id=$id, offset=$fragmentOffset, overlap=$overlapSize bytes")
                    
                    // Verify if the overlapping data is identical
                    val existingData = existing.value.data
                    val startOffsetInExisting = fragmentOffset - existing.key
                    var identical = true
                    for (i in 0 until minOf(overlapSize, fragmentData.size)) {
                        if (existingData[startOffsetInExisting + i] != fragmentData[i]) {
                            identical = false
                            break
                        }
                    }
                    
                    if (!identical) {
                        Log.e(TAG, "Inconsistent overlapping fragment rejected: id=$id")
                        return null
                    }
                }
            }

            // Add fragment to buffer (replace if same offset already exists)
            buffer.fragments[fragmentOffset] = IpFragment(
                id = id,
                sourceIp = sourceIp,
                destinationIp = destinationIp,
                protocol = protocol,
                totalLength = dataEnd,
                fragmentOffset = fragmentOffset,
                moreFragments = moreFragments,
                data = fragmentData,
                receivedAt = System.currentTimeMillis()
            )

            // Update total data length
            if (dataEnd > buffer.totalDataLength) {
                buffer.totalDataLength = dataEnd
            }

            // Update access order for LRU
            updateAccessOrder(key)

            totalFragmentsReceived.incrementAndGet()

            // Check if all fragments are received
            if (isComplete(buffer)) {
                val reassembled = reassemble(key, buffer)
                if (reassembled != null) {
                    buffers.remove(key)
                    totalReassembled.incrementAndGet()
                    Log.i(TAG, "Fragment reassembled: id=$id, size=${reassembled.size} bytes, " +
                            "fragments=${buffer.fragments.size}")
                    return reassembled
                }
            }
        }

        // Run maintenance tasks periodically
        if (totalFragmentsReceived.get() % 50 == 0) {
            evictExpiredBuffers()
            checkFloodDetection()
        }

        return null
    }

    /**
     * Get the number of active fragment buffers.
     */
    val activeBufferCount: Int
        get() = buffers.size

    /**
     * Get the total number of fragments received since creation.
     */
    fun getTotalFragmentsReceived(): Int = totalFragmentsReceived.get()

    /**
     * Get the total number of reassembled packets.
     */
    fun getTotalReassembled(): Int = totalReassembled.get()

    /**
     * Get the total number of timed out fragment buffers.
     */
    fun getTotalTimedOut(): Int = totalTimedOut.get()

    /**
     * Get the total number of evicted fragment buffers.
     */
    fun getTotalEvicted(): Int = totalEvicted.get()

    /**
     * Clean up expired fragment buffers.
     *
     * Public wrapper around evictExpiredBuffers() for use by VpnPacketForwarder.
     * Removes all fragment buffers that have exceeded the 5-second timeout.
     *
     * @return The number of expired buffers removed.
     */
    fun cleanupExpiredBuffers(): Int {
        val beforeCount = buffers.size
        evictExpiredBuffers()
        val afterCount = buffers.size
        val removed = beforeCount - afterCount
        if (removed > 0) {
            Log.i(TAG, "Cleaned up $removed expired fragment buffers")
        }
        return removed
    }

    /**
     * Clear all fragment buffers and reset statistics.
     */
    fun clear() {
        buffers.clear()
        accessOrder.clear()
        fragmentTimestamps.clear()
        totalFragmentsReceived.set(0)
        totalReassembled.set(0)
        totalTimedOut.set(0)
        totalEvicted.set(0)
        Log.i(TAG, "Fragment buffers cleared")
    }

    // ── Fragment Detection Helpers ──────────────────────────────────────────────

    /**
     * Extract the fragment offset from an IP packet.
     *
     * @param packetData The raw IP packet data.
     * @return The fragment offset in bytes, or 0 if the packet is not a fragment.
     */
    fun getFragmentOffset(packetData: ByteArray): Int {
        if (packetData.size < IP_HEADER_SIZE_MIN) return 0

        val flagsAndOffset = ((packetData[IP_FLAGS_FRAGMENT_OFFSET].toInt() and 0xFF) shl 8) or
                (packetData[IP_FLAGS_FRAGMENT_OFFSET + 1].toInt() and 0xFF)

        return (flagsAndOffset and 0x1FFF) * 8
    }

    /**
     * Check if the More Fragments flag is set.
     *
     * @param packetData The raw IP packet data.
     * @return True if the MF flag is set.
     */
    fun hasMoreFragments(packetData: ByteArray): Boolean {
        if (packetData.size < IP_HEADER_SIZE_MIN) return false

        val flagsAndOffset = ((packetData[IP_FLAGS_FRAGMENT_OFFSET].toInt() and 0xFF) shl 8) or
                (packetData[IP_FLAGS_FRAGMENT_OFFSET + 1].toInt() and 0xFF)

        return (flagsAndOffset and MF_FLAG) != 0
    }

    // ── Private Methods ─────────────────────────────────────────────────────────

    /**
     * Check if a fragment buffer has all fragments for a complete packet.
     *
     * A packet is complete when:
     * - The last fragment has MF=0 (no more fragments), AND
     * - All offsets from 0 to the last fragment's end are covered
     */
    private fun isComplete(buffer: FragmentBuffer): Boolean {
        val fragments = buffer.fragments
        if (fragments.isEmpty()) return false

        // Check if the last fragment has MF=0
        val lastEntry = fragments.lastEntry()
        val lastFragment = lastEntry.value
        if (lastFragment.moreFragments) return false

        // Check that we have the first fragment (offset 0)
        if (!fragments.containsKey(0)) return false

        // Check that all offsets are contiguous
        var expectedOffset = 0
        for ((offset, fragment) in fragments) {
            if (offset != expectedOffset) return false
            expectedOffset = offset + fragment.data.size
        }

        return true
    }

    /**
     * Reassemble fragments into a complete IP packet.
     *
     * @param key The fragment key.
     * @param buffer The fragment buffer containing all fragments.
     * @return The reassembled IP packet, or null if reassembly fails.
     */
    private fun reassemble(key: FragmentKey, buffer: FragmentBuffer): ByteArray? {
        try {
            val headerBytes = buffer.headerBytes ?: return null
            val ipHeaderLength = ((headerBytes[IP_VERSION_IHL].toInt() and 0x0F) * 4)

            // Calculate total reassembled packet size
            val totalDataLength = buffer.totalDataLength
            val totalPacketLength = ipHeaderLength + totalDataLength

            // Validate size
            if (totalPacketLength > MAX_JUMBO_FRAME_SIZE && totalPacketLength > MAX_IP_PACKET_SIZE) {
                Log.w(TAG, "Reassembled packet too large: $totalPacketLength bytes, dropping")
                return null
            }

            // Allocate reassembled packet buffer
            val reassembled = ByteArray(totalPacketLength)

            // Copy IP header
            System.arraycopy(headerBytes, 0, reassembled, 0, ipHeaderLength)

            // Update IP header fields for reassembled packet
            // Clear flags and fragment offset
            reassembled[IP_FLAGS_FRAGMENT_OFFSET] = 0
            reassembled[IP_FLAGS_FRAGMENT_OFFSET + 1] = 0

            // Update total length
            reassembled[IP_TOTAL_LENGTH] = ((totalPacketLength shr 8) and 0xFF).toByte()
            reassembled[IP_TOTAL_LENGTH + 1] = (totalPacketLength and 0xFF).toByte()

            // Recompute IP checksum
            val checksum = computeIpChecksum(reassembled, ipHeaderLength)
            reassembled[10] = ((checksum shr 8) and 0xFF).toByte()
            reassembled[11] = (checksum and 0xFF).toByte()

            // Copy fragment data in order
            for ((offset, fragment) in buffer.fragments) {
                val destPos = ipHeaderLength + offset
                if (destPos + fragment.data.size <= reassembled.size) {
                    System.arraycopy(fragment.data, 0, reassembled, destPos, fragment.data.size)
                } else {
                    Log.w(TAG, "Fragment data exceeds reassembled buffer: offset=$offset, " +
                            "dataSize=${fragment.data.size}, bufferSize=${reassembled.size}")
                    return null
                }
            }

            return reassembled
        } catch (e: Exception) {
            Log.e(TAG, "Failed to reassemble fragments: ${e.message}")
            return null
        }
    }

    /**
     * Compute the IP header checksum.
     */
    private fun computeIpChecksum(header: ByteArray, length: Int): Int {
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
        return (sum.inv() and 0xFFFF)
    }

    /**
     * Evict expired fragment buffers (those that have exceeded the timeout).
     *
     * Also evicts the oldest buffers if the total exceeds MAX_FRAGMENT_BUFFERS.
     */
    private fun evictExpiredBuffers() {
        val now = System.currentTimeMillis()
        val expiredKeys = mutableListOf<FragmentKey>()

        for ((key, buffer) in buffers) {
            val elapsed = now - buffer.firstReceivedAt
            if (elapsed > FRAGMENT_TIMEOUT_MS) {
                expiredKeys.add(key)
            }
        }

        for (key in expiredKeys) {
            val removed = buffers.remove(key)
            if (removed != null) {
                totalTimedOut.incrementAndGet()
                Log.i(TAG, "Fragment buffer timed out: id=${key.id}, " +
                        "fragments=${removed.fragments.size}, timeout=${FRAGMENT_TIMEOUT_MS}ms")
            }
        }

        // If still over limit, evict oldest by LRU
        if (buffers.size > MAX_FRAGMENT_BUFFERS) {
            val excess = buffers.size - MAX_FRAGMENT_BUFFERS
            val sortedByAccess = buffers.entries.sortedBy { it.value.lastAccessedAt }
            val toEvict = sortedByAccess.take(excess)

            for (entry in toEvict) {
                buffers.remove(entry.key)
                totalEvicted.incrementAndGet()
                Log.w(TAG, "Fragment buffer evicted (LRU): id=${entry.key.id}, " +
                        "fragments=${entry.value.fragments.size}, " +
                        "bufferCount=${buffers.size}")
            }
        }
    }

    /**
     * Update the LRU access order for a fragment key.
     */
    private fun updateAccessOrder(key: FragmentKey) {
        synchronized(accessOrder) {
            accessOrder.remove(key)
            accessOrder.add(key)
        }
    }

    /**
     * Track fragment reception for flood detection.
     */
    private fun trackFragment() {
        val now = System.currentTimeMillis()
        synchronized(fragmentTimestamps) {
            fragmentTimestamps.add(now)
            // Remove timestamps older than the flood window
            fragmentTimestamps.removeAll { it < now - FRAGMENT_FLOOD_WINDOW_MS }
        }
    }

    /**
     * Check if fragment flood is detected and log a warning.
     */
    private fun checkFloodDetection() {
        synchronized(fragmentTimestamps) {
            if (fragmentTimestamps.size > FRAGMENT_FLOOD_THRESHOLD) {
                Log.w(TAG, "Fragment flood detected: ${fragmentTimestamps.size} fragments " +
                        "in the last ${FRAGMENT_FLOOD_WINDOW_MS / 1000} seconds")
            }
        }
    }
}
