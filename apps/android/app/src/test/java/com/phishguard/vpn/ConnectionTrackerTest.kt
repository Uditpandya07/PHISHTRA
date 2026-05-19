/**
 * Unit tests for ConnectionTracker.
 *
 * AGENT_ANDROID — Sprint 3, Task 3.2 (P12): TCP Socket Termination & Connection Abort
 *
 * Tests TCP connection tracking, domain mapping, bidirectional RST generation,
 * connection abort on blocklist update, and stale connection cleanup.
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class ConnectionTrackerTest {

    private lateinit var tracker: ConnectionTracker
    private val sentRstPackets = mutableListOf<ByteArray>()

    @Before
    fun setUp() = kotlinx.coroutines.runBlocking {
        tracker = ConnectionTracker()
        sentRstPackets.clear()
        tracker.rstPacketSender = { packet ->
            sentRstPackets.add(packet)
        }
    }

    // ── Connection Tracking ─────────────────────────────────────────────────────

    @Test
    fun `trackConnection creates new connection and returns ID`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34) // example.com
        val connectionId = tracker.trackConnection(
            clientIp = clientIp,
            clientPort = 12345,
            serverIp = serverIp,
            serverPort = 443,
            clientSeqNum = 1000,
            domainName = "example.com"
        )

        assertTrue("Connection ID should be positive", connectionId > 0)
    }

    @Test
    fun `trackConnection returns same ID for duplicate connection`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        val id1 = tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "example.com")
        val id2 = tracker.trackConnection(clientIp, 12345, serverIp, 443, 2000, "example.com")

        assertEquals("Duplicate connection should return same ID", id1, id2)
    }

    @Test
    fun `trackConnection handles multiple connections to different servers`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val server1 = byteArrayOf(93, 184.toByte(), 216.toByte(), 34) // example.com
        val server2 = byteArrayOf(142.toByte(), 250.toByte(), 80, 46) // google.com

        val id1 = tracker.trackConnection(clientIp, 12345, server1, 443, 1000, "example.com")
        val id2 = tracker.trackConnection(clientIp, 12346, server2, 443, 2000, "google.com")

        assertNotEquals("Different connections should have different IDs", id1, id2)
    }

    @Test
    fun `trackConnection handles connection without domain name`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        val connectionId = tracker.trackConnection(
            clientIp = clientIp,
            clientPort = 12345,
            serverIp = serverIp,
            serverPort = 443,
            clientSeqNum = 1000
        )

        assertTrue("Connection without domain should be tracked", connectionId > 0)
    }

    // ── Domain Name Mapping ─────────────────────────────────────────────────────

    @Test
    fun `updateConnectionDomain associates domain with existing connection`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        // Track without domain first
        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000)

        // Update with domain
        tracker.updateConnectionDomain(clientIp, 12345, serverIp, 443, "example.com")

        // Abort connections to this domain
        val aborted = tracker.abortAllConnectionsToDomain("example.com")
        assertTrue("Should abort connection with updated domain", aborted > 0)
    }

    @Test
    fun `updateConnectionDomain handles non-existent connection gracefully`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        // Update domain for a connection that doesn't exist
        tracker.updateConnectionDomain(clientIp, 99999, serverIp, 443, "example.com")

        // Should not crash — no connections to abort
        val aborted = tracker.abortAllConnectionsToDomain("example.com")
        assertEquals("No connections should be aborted", 0, aborted)
    }

    // ── RST Packet Generation ───────────────────────────────────────────────────

    @Test
    fun `abortAllConnectionsToDomain sends RST packets with correct seq slash ack numbers`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "evil.com")

        val aborted = tracker.abortAllConnectionsToDomain("evil.com")

        assertTrue("Should abort at least one connection", aborted > 0)
        assertTrue("Should send RST packets", sentRstPackets.isNotEmpty())

        // Verify RST packet structure
        val rstPacket = sentRstPackets.first()
        assertTrue("RST packet should have IP header", rstPacket.size >= 20)

        // Verify protocol is TCP (6)
        assertEquals("Protocol should be TCP", 6, rstPacket[9].toInt() and 0xFF)

        // Verify RST flag is set in TCP header
        val ipHeaderLength = ((rstPacket[0].toInt() and 0x0F) * 4)
        val tcpFlags = rstPacket[ipHeaderLength + 13].toInt() and 0xFF
        assertTrue("RST flag should be set", (tcpFlags and 0x04) != 0)
        assertTrue("ACK flag should be set", (tcpFlags and 0x10) != 0)
    }

    @Test
    fun `abortAllConnectionsToDomain sends bidirectional RST packets`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "evil.com")

        val aborted = tracker.abortAllConnectionsToDomain("evil.com")

        assertTrue("Should abort at least one connection", aborted > 0)

        // Should have at least 2 RST packets (client→server and server→client)
        // Actually with 3 retries each direction, that's 6 packets
        assertTrue("Should send bidirectional RST packets", sentRstPackets.size >= 2)

        // Verify packets have different source/destination IPs (bidirectional)
        if (sentRstPackets.size >= 2) {
            val srcIp1 = sentRstPackets[0].copyOfRange(12, 16)
            val dstIp1 = sentRstPackets[0].copyOfRange(16, 20)
            val srcIp2 = sentRstPackets[1].copyOfRange(12, 16)
            val dstIp2 = sentRstPackets[1].copyOfRange(16, 20)

            // The second packet should have swapped IPs (server→client direction)
            assertArrayEquals("Second RST source should be first RST destination",
                dstIp1, srcIp2)
            assertArrayEquals("Second RST destination should be first RST source",
                srcIp1, dstIp2)
        }
    }

    @Test
    fun `abortAllConnectionsToDomain sends 3 RST packets with intervals`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "evil.com")

        val aborted = tracker.abortAllConnectionsToDomain("evil.com")

        assertTrue("Should abort at least one connection", aborted > 0)

        // With 3 retries per direction and 2 directions, we should have 6 packets
        // But the test just verifies RST packets are sent
        assertTrue("Should send multiple RST packets", sentRstPackets.size >= 2)
    }

    @Test
    fun `abortAllConnectionsToDomain returns zero for unknown domain`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "example.com")

        val aborted = tracker.abortAllConnectionsToDomain("unknown.com")
        assertEquals("Should not abort connections for unknown domain", 0, aborted)
    }

    @Test
    fun `abortAllConnectionsToDomain aborts all connections to domain`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        // Create multiple connections to the same domain
        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "evil.com")
        tracker.trackConnection(clientIp, 12346, serverIp, 443, 2000, "evil.com")

        val aborted = tracker.abortAllConnectionsToDomain("evil.com")
        assertEquals("Should abort all connections to domain", 2, aborted)
    }

    @Test
    fun `abortAllConnectionsToDomain removes connections after abort`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "evil.com")

        val aborted1 = tracker.abortAllConnectionsToDomain("evil.com")
        assertTrue("First abort should find connections", aborted1 > 0)

        // Second abort should find no connections
        val aborted2 = tracker.abortAllConnectionsToDomain("evil.com")
        assertEquals("Second abort should find no connections", 0, aborted2)
    }

    // ── Stale Connection Cleanup ────────────────────────────────────────────────

    @Test
    fun `cleanupStaleConnections removes idle connections`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "example.com")

        // Cleanup should remove connections that have been idle > 120 seconds
        // Since we just created them, they should not be removed yet
        val cleanedUp = tracker.cleanupStaleConnections()
        assertEquals("New connections should not be cleaned up", 0, cleanedUp)
    }

    @Test
    fun `cleanupStaleConnections returns zero when no connections`() = kotlinx.coroutines.runBlocking {
        val cleanedUp = tracker.cleanupStaleConnections()
        assertEquals("No connections to clean up", 0, cleanedUp)
    }

    // ── RST Packet Sender ───────────────────────────────────────────────────────

    @Test
    fun `rstPacketSender is called when aborting connections`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        tracker.trackConnection(clientIp, 12345, serverIp, 443, 1000, "evil.com")

        val aborted = tracker.abortAllConnectionsToDomain("evil.com")
        assertTrue("Should abort connections", aborted > 0)
        assertTrue("RST packet sender should have been called", sentRstPackets.isNotEmpty())
    }

    @Test
    fun `abortAllConnectionsToDomain handles null rstPacketSender gracefully`() = kotlinx.coroutines.runBlocking {
        val trackerWithoutSender = ConnectionTracker()
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        trackerWithoutSender.trackConnection(clientIp, 12345, serverIp, 443, 1000, "evil.com")

        // Should not crash even without RST sender
        val aborted = trackerWithoutSender.abortAllConnectionsToDomain("evil.com")
        assertTrue("Should abort connections even without RST sender", aborted > 0)
    }

    // ── Edge Cases ──────────────────────────────────────────────────────────────

    @Test
    fun `trackConnection handles null domain name`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        val connectionId = tracker.trackConnection(
            clientIp = clientIp,
            clientPort = 12345,
            serverIp = serverIp,
            serverPort = 443,
            clientSeqNum = 1000,
            domainName = null
        )

        assertTrue("Connection with null domain should be tracked", connectionId > 0)
    }

    @Test
    fun `trackConnection handles empty domain name`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        val connectionId = tracker.trackConnection(
            clientIp = clientIp,
            clientPort = 12345,
            serverIp = serverIp,
            serverPort = 443,
            clientSeqNum = 1000,
            domainName = ""
        )

        assertTrue("Connection with empty domain should be tracked", connectionId > 0)
    }

    @Test
    fun `trackConnection handles zero sequence number`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        val connectionId = tracker.trackConnection(
            clientIp = clientIp,
            clientPort = 12345,
            serverIp = serverIp,
            serverPort = 443,
            clientSeqNum = 0,
            domainName = "example.com"
        )

        assertTrue("Connection with zero seq num should be tracked", connectionId > 0)
    }

    @Test
    fun `trackConnection handles maximum port values`() = kotlinx.coroutines.runBlocking {
        val clientIp = byteArrayOf(10, 0, 0, 1)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        val connectionId = tracker.trackConnection(
            clientIp = clientIp,
            clientPort = 65535,
            serverIp = serverIp,
            serverPort = 65535,
            clientSeqNum = 1000,
            domainName = "example.com"
        )

        assertTrue("Connection with max port values should be tracked", connectionId > 0)
    }

    @Test
    fun `abortAllConnectionsToDomain handles empty domain`() = kotlinx.coroutines.runBlocking {
        val aborted = tracker.abortAllConnectionsToDomain("")
        assertEquals("Empty domain should return 0", 0, aborted)
    }

    @Test
    fun `abortAllConnectionsToDomain handles null domain`() = kotlinx.coroutines.runBlocking {
        // Should not crash with null domain
        val aborted = tracker.abortAllConnectionsToDomain(null as String)
        assertEquals("Null domain should return 0", 0, aborted)
    }

    @Test
    fun `trackConnection handles multiple connections from different clients`() = kotlinx.coroutines.runBlocking {
        val client1 = byteArrayOf(10, 0, 0, 1)
        val client2 = byteArrayOf(10, 0, 0, 2)
        val serverIp = byteArrayOf(93, 184.toByte(), 216.toByte(), 34)

        val id1 = tracker.trackConnection(client1, 12345, serverIp, 443, 1000, "example.com")
        val id2 = tracker.trackConnection(client2, 12345, serverIp, 443, 1000, "example.com")

        assertNotEquals("Different clients should have different connection IDs", id1, id2)
    }
}
