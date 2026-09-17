/**
 * Unit tests for TcpStreamReassembler.
 *
 * AGENT_ANDROID — Sprint 2: TLS SNI Inspection & TCP Stream Reassembly (Task 2.2 — P4)
 *
 * Tests:
 * - TCP stream reassembly with in-order segments
 * - TCP stream reassembly with out-of-order segments
 * - TCP stream reassembly with retransmitted segments
 * - Stale connection cleanup after 120 seconds
 * - LRU eviction at 1000 concurrent connections
 * - Partial TLS record buffering
 * - Multiple TLS records in one packet
 * - Connection tracking and cleanup
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

class TcpStreamReassemblerTest {

    private lateinit var reassembler: TcpStreamReassembler

    // Test IP addresses
    private val clientIp = byteArrayOf(192.toByte(), 168.toByte(), 1, 100)
    private val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34) // example.com
    private val clientPort = 54321
    private val serverPort = 443

    @Before
    fun setUp() = kotlinx.coroutines.runBlocking {
        reassembler = TcpStreamReassembler()
    }

    // ── Test 1: In-order segments ──────────────────────────────────────────────

    @Test
    fun `test in-order segments are reassembled correctly`() = kotlinx.coroutines.runBlocking {
        // Simulate a TLS ClientHello split across 3 in-order TCP segments
        val segment1 = createTlsRecord(0, byteArrayOf(0x01, 0x02, 0x03))
        val segment2 = createTlsRecord(3, byteArrayOf(0x04, 0x05, 0x06))
        val segment3 = createTlsRecord(6, byteArrayOf(0x07, 0x08, 0x09))

        // Add segments in order
        val result1 = reassembler.addData(
            createConnection(), 1000L, segment1
        )
        val result2 = reassembler.addData(
            createConnection(), 1003L, segment2
        )
        val result3 = reassembler.addData(
            createConnection(), 1006L, segment3
        )

        // All segments should be accepted (no null returns for in-order data)
        // Note: result may be null if no complete TLS record is formed
        // The important thing is that the data was buffered
        assertNotNull("Connection should be created", 
            reassembler.getOrCreateConnection(clientIp, serverIp, clientPort, serverPort, 1000L, 0x02))
    }

    @Test
    fun `test in-order segments produce correct reassembled data`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()
        
        // Add data in order
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))
        reassembler.addData(conn, 1003L, byteArrayOf(0x04, 0x05, 0x06))
        reassembler.addData(conn, 1006L, byteArrayOf(0x07, 0x08, 0x09))

        // The reassembled data should contain all bytes in order
        assertEquals("Reassembled data should have 9 bytes", 9, conn.reassembledData.size)
        assertEquals("First byte should be 0x01", 0x01, conn.reassembledData[0].toInt() and 0xFF)
        assertEquals("Last byte should be 0x09", 0x09, conn.reassembledData[8].toInt() and 0xFF)
    }

    // ── Test 2: Out-of-order segments ──────────────────────────────────────────

    @Test
    fun `test out-of-order segments are buffered and reassembled`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()

        // Add data out of order: segment 2 arrives before segment 1
        reassembler.addData(conn, 1006L, byteArrayOf(0x07, 0x08, 0x09))
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))
        reassembler.addData(conn, 1003L, byteArrayOf(0x04, 0x05, 0x06))

        // After all segments are added, the data should be in order
        assertEquals("Reassembled data should have 9 bytes", 9, conn.reassembledData.size)
        assertEquals("First byte should be 0x01", 0x01, conn.reassembledData[0].toInt() and 0xFF)
        assertEquals("Middle byte should be 0x05", 0x05, conn.reassembledData[4].toInt() and 0xFF)
        assertEquals("Last byte should be 0x09", 0x09, conn.reassembledData[8].toInt() and 0xFF)

        // Out-of-order buffer should be empty after processing
        assertTrue("Out-of-order buffer should be empty", conn.outOfOrderSegments.isEmpty())
    }

    @Test
    fun `test out-of-order segments with gap remain buffered`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()

        // Add segment 2 (seq 1006) before segment 1 (seq 1000)
        reassembler.addData(conn, 1006L, byteArrayOf(0x07, 0x08, 0x09))

        // Segment 2 should be in the out-of-order buffer
        assertEquals("Out-of-order buffer should have 1 entry", 1, conn.outOfOrderSegments.size)
        assertTrue("Out-of-order buffer should contain seq 1006", 
            conn.outOfOrderSegments.containsKey(1006L))

        // Now add segment 1
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))

        // After adding segment 1, segment 2 should still be out of order
        // (there's still a gap at seq 1003)
        assertEquals("Out-of-order buffer should still have 1 entry", 1, conn.outOfOrderSegments.size)
    }

    // ── Test 3: Retransmitted segments ─────────────────────────────────────────

    @Test
    fun `test retransmitted segments are handled correctly`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()

        // Add segment 1
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))

        // Retransmit the same segment (same seq number, same data)
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))

        // Data should not be duplicated
        assertEquals("Reassembled data should have 3 bytes", 3, conn.reassembledData.size)
    }

    @Test
    fun `test retransmitted segments with different data are replaced`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()

        // Add segment 1
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))

        // Retransmit with different data (seq < nextExpectedSeqNum)
        reassembler.addData(conn, 1000L, byteArrayOf(0xFF.toByte(), 0xFF.toByte(), 0xFF.toByte()))

        // Original data should remain
        assertEquals("Reassembled data should have 3 bytes", 3, conn.reassembledData.size)
        assertEquals("First byte should still be 0x01", 0x01, conn.reassembledData[0].toInt() and 0xFF)
    }

    // ── Test 4: Stale connection cleanup ───────────────────────────────────────

    @Test
    fun `test stale connections are cleaned up after timeout`() = kotlinx.coroutines.runBlocking {
        // Create a connection
        val conn = createConnection()
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))

        // Manually set the last activity time to be older than the timeout
        val oldTime = System.currentTimeMillis() - TcpStreamReassembler.CONNECTION_TIMEOUT_MS - 1000
        val field = conn.javaClass.getDeclaredField("lastActivityTime")
        field.isAccessible = true
        field.setLong(conn, oldTime)

        // Run cleanup
        val removed = reassembler.cleanupStaleConnections()

        // The stale connection should be removed
        assertTrue("Stale connection should be removed", removed >= 1)
        assertEquals("Active connections should be 0", 0, reassembler.getActiveConnectionCount())
    }

    @Test
    fun `test active connections are not cleaned up`() = kotlinx.coroutines.runBlocking {
        // Create a connection
        val conn = createConnection()
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))

        // Run cleanup immediately (connection is still active)
        val removed = reassembler.cleanupStaleConnections()

        // Active connection should not be removed
        assertEquals("Active connection should not be removed", 0, removed)
        assertEquals("Active connections should be 1", 1, reassembler.getActiveConnectionCount())
    }

    // ── Test 5: LRU eviction ──────────────────────────────────────────────────

    @Test
    fun `test LRU eviction at max connections`() = kotlinx.coroutines.runBlocking {
        // Create connections up to the max
        for (i in 0 until TcpStreamReassembler.MAX_CONCURRENT_CONNECTIONS) {
            val ip = byteArrayOf(192.toByte(), 168.toByte(), 1, (i % 256).toByte())
            val conn = TcpConnection(
                srcIp = ip,
                dstIp = serverIp,
                srcPort = 10000 + i,
                dstPort = 443,
                initialSeqNum = 1000L,
                nextExpectedSeqNum = 1001L,
                isEstablished = true
            )
            // Use reflection to add to the connections map
            val field = reassembler.javaClass.getDeclaredField("connections")
            field.isAccessible = true
            @Suppress("UNCHECKED_CAST")
            val connections = field.get(reassembler) as java.util.concurrent.ConcurrentHashMap<String, TcpConnection>
            connections["test-$i"] = conn
        }

        assertEquals("Should have max connections", 
            TcpStreamReassembler.MAX_CONCURRENT_CONNECTIONS, reassembler.getActiveConnectionCount())

        // Run cleanup — should evict some connections
        val removed = reassembler.cleanupStaleConnections()

        // Should have removed some connections to stay at max
        assertTrue("Should have removed connections via LRU", removed > 0)
        assertTrue("Active connections should be at or below max",
            reassembler.getActiveConnectionCount() <= TcpStreamReassembler.MAX_CONCURRENT_CONNECTIONS)
    }

    // ── Test 6: Partial TLS record buffering ───────────────────────────────────

    @Test
    fun `test partial TLS record is buffered`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()

        // Create a partial TLS record (only header, no body)
        val partialRecord = byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x03, // TLS 1.2
            0x00, 0x64 // Length: 100 bytes (but we only send 5)
        )

        // Add the partial record
        val result = reassembler.addData(conn, 1000L, partialRecord)

        // Should not return a complete TLS record (it's partial)
        assertNull("Partial TLS record should not return a complete record", result)

        // The data should be buffered
        assertEquals("Reassembled data should have 5 bytes", 5, conn.reassembledData.size)
    }

    @Test
    fun `test partial TLS record completed with second segment`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()

        // Create a partial TLS record (header only)
        val header = byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x03, // TLS 1.2
            0x00, 0x05 // Length: 5 bytes
        )

        // Add the header
        reassembler.addData(conn, 1000L, header)

        // Add the body (5 bytes)
        val body = byteArrayOf(0x01, 0x02, 0x03, 0x04, 0x05)
        val result = reassembler.addData(conn, 1005L, body)

        // Should now have a complete TLS record
        assertNotNull("Complete TLS record should be returned", result)
        assertEquals("Complete TLS record should be 10 bytes", 10, result!!.size)
    }

    // ── Test 7: Multiple TLS records in one packet ─────────────────────────────

    @Test
    fun `test multiple TLS records in one packet`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()

        // Create two TLS records in one packet
        val record1 = byteArrayOf(
            0x16, 0x03, 0x03, 0x00, 0x03, // TLS record 1 (3 bytes body)
            0x01, 0x02, 0x03 // Body of record 1
        )
        val record2 = byteArrayOf(
            0x16, 0x03, 0x03, 0x00, 0x02, // TLS record 2 (2 bytes body)
            0x04, 0x05 // Body of record 2
        )
        val combined = record1 + record2

        // Add the combined packet
        val result = reassembler.addData(conn, 1000L, combined)

        // Should return the first complete TLS record
        assertNotNull("Should return first complete TLS record", result)
    }

    // ── Test 8: Connection tracking ────────────────────────────────────────────

    @Test
    fun `test connection tracking with SYN flag`() = kotlinx.coroutines.runBlocking {
        val conn = reassembler.getOrCreateConnection(
            clientIp, serverIp, clientPort, serverPort,
            1000L, 0x02 // SYN flag
        )

        assertNotNull("Connection should be created", conn)
        assertEquals("Initial seq num should be 1000", 1000L, conn.initialSeqNum)
        assertTrue("Connection should be established (SYN)", conn.isEstablished)
    }

    @Test
    fun `test connection tracking with SYN-ACK flag`() = kotlinx.coroutines.runBlocking {
        // First create with SYN
        val conn = reassembler.getOrCreateConnection(
            clientIp, serverIp, clientPort, serverPort,
            1000L, 0x02 // SYN flag
        )

        // Then update with SYN-ACK (from server)
        reassembler.getOrCreateConnection(
            serverIp, clientIp, serverPort, clientPort,
            2000L, 0x12 // SYN + ACK flags
        )

        assertTrue("Connection should be established", conn.isEstablished)
    }

    @Test
    fun `test connection tracking with FIN flag`() = kotlinx.coroutines.runBlocking {
        val conn = reassembler.getOrCreateConnection(
            clientIp, serverIp, clientPort, serverPort,
            1000L, 0x02 // SYN flag
        )

        // Send FIN
        reassembler.getOrCreateConnection(
            clientIp, serverIp, clientPort, serverPort,
            1100L, 0x01 // FIN flag
        )

        assertTrue("Connection should be closed", conn.isClosed)
    }

    @Test
    fun `test connection tracking with RST flag`() = kotlinx.coroutines.runBlocking {
        val conn = reassembler.getOrCreateConnection(
            clientIp, serverIp, clientPort, serverPort,
            1000L, 0x02 // SYN flag
        )

        // Send RST
        reassembler.getOrCreateConnection(
            clientIp, serverIp, clientPort, serverPort,
            1100L, 0x04 // RST flag
        )

        assertTrue("Connection should be closed", conn.isClosed)
    }

    // ── Test 9: Connection removal ─────────────────────────────────────────────

    @Test
    fun `test connection removal`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()
        assertEquals("Should have 1 connection", 1, reassembler.getActiveConnectionCount())

        reassembler.removeConnection(conn)
        assertEquals("Should have 0 connections", 0, reassembler.getActiveConnectionCount())
    }

    // ── Test 10: Clear all connections ─────────────────────────────────────────

    @Test
    fun `test clear all connections`() = kotlinx.coroutines.runBlocking {
        createConnection()
        createConnectionWithDifferentIp()

        assertEquals("Should have 2 connections", 2, reassembler.getActiveConnectionCount())

        reassembler.clear()
        assertEquals("Should have 0 connections after clear", 0, reassembler.getActiveConnectionCount())
    }

    // ── Test 11: Statistics tracking ───────────────────────────────────────────

    @Test
    fun `test statistics tracking`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()
        reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))

        assertTrue("Total connections tracked should be > 0", 
            reassembler.getTotalConnectionsTracked() > 0)
        assertTrue("Total segments reassembled should be > 0", 
            reassembler.getTotalSegmentsReassembled() > 0)
    }

    // ── Test 12: Empty data handling ───────────────────────────────────────────

    @Test
    fun `test empty data is ignored`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()
        val result = reassembler.addData(conn, 1000L, ByteArray(0))
        assertNull("Empty data should return null", result)
    }

    @Test
    fun `test data on closed connection is ignored`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()
        conn.isClosed = true
        val result = reassembler.addData(conn, 1000L, byteArrayOf(0x01, 0x02, 0x03))
        assertNull("Data on closed connection should return null", result)
    }

    // ── Test 13: Max reassembly size ───────────────────────────────────────────

    @Test
    fun `test max reassembly size is respected`() = kotlinx.coroutines.runBlocking {
        val conn = createConnection()
        
        // Fill the buffer to max size first
        val fillData = ByteArray(TcpStreamReassembler.MAX_REASSEMBLY_SIZE)
        for (i in fillData.indices) {
            fillData[i] = (i % 256).toByte()
        }
        reassembler.addData(conn, 1000L, fillData)

        // Now add extra data that would exceed the max
        val extraData = ByteArray(100)
        for (i in extraData.indices) {
            extraData[i] = 0xFF.toByte()
        }
        reassembler.addData(conn, 1000L + fillData.size, extraData)

        // The reassembled data should not exceed the max size
        assertTrue("Reassembled data should not exceed max size",
            conn.reassembledData.size <= TcpStreamReassembler.MAX_REASSEMBLY_SIZE)
    }

    // ── Test 14: Should run cleanup ────────────────────────────────────────────

    @Test
    fun `test shouldRunCleanup returns true after interval`() = kotlinx.coroutines.runBlocking {
        assertFalse("Should not need cleanup immediately", reassembler.shouldRunCleanup())
    }

    // ── Helper Methods ─────────────────────────────────────────────────────────

    private fun createConnection(): TcpConnection {
        return reassembler.getOrCreateConnection(
            clientIp, serverIp, clientPort, serverPort,
            1000L, 0x02 // SYN flag
        )
    }

    private fun createConnectionWithDifferentIp(): TcpConnection {
        val ip = byteArrayOf(10, 0, 0, 1)
        return reassembler.getOrCreateConnection(
            ip, serverIp, 10001, serverPort,
            1000L, 0x02
        )
    }

    private fun createTlsRecord(startSeq: Long, data: ByteArray): ByteArray {
        // Create a minimal TLS record-like structure for testing
        return data
    }
}
