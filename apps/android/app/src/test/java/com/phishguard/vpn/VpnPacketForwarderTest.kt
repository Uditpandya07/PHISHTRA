/**
 * Unit tests for VpnPacketForwarder.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 *
 * Tests packet reading, inspection, and forwarding logic.
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer

class VpnPacketForwarderTest {

    // ── Packet Reading ─────────────────────────────────────────────────────────

    @Test
    fun `readPacket returns null for empty stream`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val emptyStream = ByteArrayInputStream(byteArrayOf())

        val packet = forwarder.readPacket(emptyStream)
        assertNull("Should return null for empty stream", packet)
    }

    @Test
    fun `readPacket reads valid IP packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val ipPacket = buildIpPacket(
            protocol = 17, // UDP
            payload = byteArrayOf(0x00, 0x35, 0x00, 0x01) // DNS query header
        )
        val stream = ByteArrayInputStream(ipPacket)

        val packet = forwarder.readPacket(stream)

        assertNotNull("Should read IP packet", packet)
        assertTrue("Packet should have content", packet!!.isNotEmpty())
    }

    @Test
    fun `readPacket reads multiple packets`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val packet1 = buildIpPacket(17, byteArrayOf(0x01))
        val packet2 = buildIpPacket(6, byteArrayOf(0x02)) // TCP
        val combined = packet1 + packet2
        val stream = ByteArrayInputStream(combined)

        val result1 = forwarder.readPacket(stream)
        val result2 = forwarder.readPacket(stream)
        val result3 = forwarder.readPacket(stream)

        assertNotNull("Should read first packet", result1)
        assertNotNull("Should read second packet", result2)
        assertNull("Should return null after all packets read", result3)
    }

    // ── Packet Inspection ──────────────────────────────────────────────────────

    @Test
    fun `inspectPacket identifies DNS query`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // UDP packet to port 53 (DNS)
        val dnsQuery = buildDnsQueryPacket("example.com")
        val ipPacket = buildIpPacket(17, dnsQuery) // UDP

        val action = forwarder.inspectPacket(ipPacket) { domain ->
            false // Don't block
        }

        assertTrue("DNS query should be inspected",
            action is PacketAction.Forward || action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket blocks DNS query for blocked domain`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val dnsQuery = buildDnsQueryPacket("evil.com")
        val ipPacket = buildIpPacket(17, dnsQuery)

        val action = forwarder.inspectPacket(ipPacket) { domain ->
            domain == "evil.com" // Block this domain
        }

        assertTrue("Blocked domain should return Block action",
            action is PacketAction.Block)
    }

    @Test
    fun `inspectPacket passes through non-DNS non-TLS traffic`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // ICMP packet (protocol 1) — should pass through
        val icmpPacket = buildIpPacket(1, byteArrayOf(0x08, 0x00, 0x00, 0x00))

        val action = forwarder.inspectPacket(icmpPacket) { domain ->
            false
        }

        assertTrue("Non-DNS non-TLS traffic should pass through",
            action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket handles TCP SYN packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // TCP SYN packet to port 443 (TLS) — use a non-DoH IP to avoid DoH blocking
        val tcpSyn = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x02, // SYN
            payload = byteArrayOf()
        )
        // Use a custom IP packet with a non-DoH destination IP (example.com = 93.184.216.34)
        val ipPacket = buildIpPacketWithDest(6, tcpSyn, byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()))


        val action = forwarder.inspectPacket(ipPacket) { domain ->
            false
        }

        // TCP SYN to 443 should be inspected for TLS SNI
        assertTrue("TCP SYN to 443 should be inspected",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }


    @Test
    fun `inspectPacket handles TCP packet to non-443 port`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // TCP packet to port 80 (HTTP) — not inspected for TLS
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 80,
            flags = 0x10, // ACK
            payload = byteArrayOf(0x47, 0x45, 0x54) // "GET"
        )
        val ipPacket = buildIpPacket(6, tcpPacket)

        val action = forwarder.inspectPacket(ipPacket) { domain ->
            false
        }

        assertTrue("TCP to port 80 should pass through",
            action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket handles invalid IP packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Invalid packet (too short for IP header)
        val invalidPacket = byteArrayOf(0x45, 0x00, 0x00, 0x01)

        val action = forwarder.inspectPacket(invalidPacket) { domain ->
            false
        }

        assertTrue("Invalid packet should pass through",
            action is PacketAction.PassThrough)
    }

    @Test
    fun `inspectPacket handles empty packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()

        val action = forwarder.inspectPacket(byteArrayOf()) { domain ->
            false
        }

        assertTrue("Empty packet should pass through",
            action is PacketAction.PassThrough)
    }

    // ── Packet Forwarding ──────────────────────────────────────────────────────

    @Test
    fun `forwardDnsQuery returns response for valid DNS query`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val dnsQuery = buildDnsQueryPacket("example.com")
        val ipPacket = buildIpPacket(17, dnsQuery)
        val ipHeaderLength = 20 // Standard IP header length

        val response = forwarder.forwardDnsQuery(ipPacket, ipHeaderLength)

        // May return null if no DNS server is available in test environment
        // This is expected — the test verifies the method doesn't crash
        assertNotNull("Should attempt to forward DNS query", response)
    }

    @Test
    fun `writePacket writes to output stream`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val outputStream = ByteArrayOutputStream()
        val packet = byteArrayOf(0x01, 0x02, 0x03, 0x04)

        forwarder.writePacket(outputStream, packet)

        val written = outputStream.toByteArray()
        assertArrayEquals("Should write packet bytes", packet, written)
    }

    @Test
    fun `writePacket handles empty packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val outputStream = ByteArrayOutputStream()

        forwarder.writePacket(outputStream, byteArrayOf())

        val written = outputStream.toByteArray()
        assertTrue("Should write empty packet", written.isEmpty())
    }

    @Test
    fun `writePacket handles multiple packets`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val outputStream = ByteArrayOutputStream()
        val packet1 = byteArrayOf(0x01, 0x02)
        val packet2 = byteArrayOf(0x03, 0x04)

        forwarder.writePacket(outputStream, packet1)
        forwarder.writePacket(outputStream, packet2)

        val written = outputStream.toByteArray()
        assertArrayEquals("Should write both packets", packet1 + packet2, written)
    }

    // ── Helper Methods ─────────────────────────────────────────────────────────

    /**
     * Build a minimal IP packet.
     */
    private fun buildIpPacket(
        protocol: Int,
        payload: ByteArray
    ): ByteArray {
        val totalLength = 20 + payload.size
        val header = byteArrayOf(
            0x45,       // Version 4, IHL 5
            0x00,       // DSCP/ECN
            (totalLength shr 8).toByte(),
            totalLength.toByte(), // Total length
            0x00, 0x00, // Identification
            0x00, 0x00, // Flags/Fragment offset
            0x40,       // TTL
            protocol.toByte(), // Protocol
            0x00, 0x00, // Header checksum (placeholder)
            0x0A, 0x00, 0x00, 0x01, // Source IP: 10.0.0.1
            0x08, 0x08, 0x08, 0x08  // Dest IP: 8.8.8.8
        )

        return header + payload
    }

    /**
     * Build a minimal IP packet with a custom destination IP.
     */
    private fun buildIpPacketWithDest(
        protocol: Int,
        payload: ByteArray,
        destIp: ByteArray
    ): ByteArray {
        val totalLength = 20 + payload.size
        val header = byteArrayOf(
            0x45,       // Version 4, IHL 5
            0x00,       // DSCP/ECN
            (totalLength shr 8).toByte(),
            totalLength.toByte(), // Total length
            0x00, 0x00, // Identification
            0x00, 0x00, // Flags/Fragment offset
            0x40,       // TTL
            protocol.toByte(), // Protocol
            0x00, 0x00, // Header checksum (placeholder)
            0x0A, 0x00, 0x00, 0x01, // Source IP: 10.0.0.1
            destIp[0], destIp[1], destIp[2], destIp[3]  // Custom Dest IP
        )

        return header + payload
    }


    /**
     * Build a DNS query packet (UDP payload).
     */
    private fun buildDnsQueryPacket(domain: String): ByteArray {
        val dnsHeader = byteArrayOf(
            0x12, 0x34, // Transaction ID
            0x01, 0x00, // Flags
            0x00, 0x01, // Questions: 1
            0x00, 0x00, // Answers: 0
            0x00, 0x00, // Authority: 0
            0x00, 0x00  // Additional: 0
        )

        val nameBytes = encodeDnsName(domain)
        val question = byteArrayOf(0x00, 0x01, 0x00, 0x01) // A record, IN class

        val dnsPayload = dnsHeader + nameBytes + question

        // UDP header
        val udpHeader = byteArrayOf(
            0x00, 0x35, // Source port: 53
            0x00, 0x35, // Dest port: 53
            ((dnsPayload.size + 8) shr 8).toByte(),
            (dnsPayload.size + 8).toByte(), // UDP length
            0x00, 0x00  // Checksum (placeholder)
        )

        return udpHeader + dnsPayload
    }

    /**
     * Build a TCP packet.
     */
    private fun buildTcpPacket(
        sourcePort: Int,
        destPort: Int,
        flags: Int,
        payload: ByteArray
    ): ByteArray {
        val dataOffset = 5 // 5 words = 20 bytes
        val tcpHeader = byteArrayOf(
            (sourcePort shr 8).toByte(),
            sourcePort.toByte(),
            (destPort shr 8).toByte(),
            destPort.toByte(),
            0x00, 0x00, 0x00, 0x00, // Sequence number
            0x00, 0x00, 0x00, 0x00, // Acknowledgment number
            (dataOffset shl 4).toByte(),
            flags.toByte(), // Flags
            0x00, 0x00, // Window size
            0x00, 0x00, // Checksum
            0x00, 0x00  // Urgent pointer
        )

        return tcpHeader + payload
    }

    /**
     * Encode a domain name in DNS format.
     */
    private fun encodeDnsName(domain: String): ByteArray {
        val labels = domain.split(".")
        val bytes = mutableListOf<Byte>()

        for (label in labels) {
            bytes.add(label.length.toByte())
            for (ch in label) {
                bytes.add(ch.code.toByte())
            }
        }
        bytes.add(0x00) // Root label

        return bytes.toByteArray()
    }

    // ── Fragment Reassembly Integration Tests (Sprint 2, Task 2.1 — P5) ────────

    @Test
    fun `readPacket returns null for jumbo frame exceeding 9000 bytes`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Build a packet with total length > 9000
        val header = ByteBuffer.allocate(20)
        header.put(0x45.toByte())
        header.put(0x00.toByte())
        header.putShort(9001.toShort()) // Total length = 9001 (exceeds max)
        header.putShort(0x1234.toShort()) // ID
        header.putShort(0x0000.toShort()) // Flags + offset
        header.put(64.toByte()) // TTL
        header.put(17.toByte()) // UDP
        header.putShort(0x0000.toShort()) // Checksum
        header.put(byteArrayOf(10, 0, 0, 1)) // Source IP
        header.put(byteArrayOf(10, 0, 0, 2)) // Dest IP

        val largePacket = ByteArray(9001)
        System.arraycopy(header.array(), 0, largePacket, 0, 20)

        val stream = ByteArrayInputStream(largePacket)
        val result = forwarder.readPacket(stream)
        assertNull("Jumbo frame > 9000 bytes should return null", result)
    }

    @Test
    fun `readPacket accepts jumbo frame up to 9000 bytes`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Build a packet with total length = 9000
        val header = ByteBuffer.allocate(20)
        header.put(0x45.toByte())
        header.put(0x00.toByte())
        header.putShort(9000.toShort()) // Total length = 9000 (at max)
        header.putShort(0x1234.toShort()) // ID
        header.putShort(0x0000.toShort()) // Flags + offset
        header.put(64.toByte()) // TTL
        header.put(17.toByte()) // UDP
        header.putShort(0x0000.toShort()) // Checksum
        header.put(byteArrayOf(10, 0, 0, 1)) // Source IP
        header.put(byteArrayOf(10, 0, 0, 2)) // Dest IP

        val largePacket = ByteArray(9000)
        System.arraycopy(header.array(), 0, largePacket, 0, 20)

        val stream = ByteArrayInputStream(largePacket)
        val result = forwarder.readPacket(stream)
        assertNotNull("Jumbo frame of 9000 bytes should be accepted", result)
        assertEquals("Packet should be 9000 bytes", 9000, result!!.size)
    }

    @Test
    fun `readPacket passes non-fragmented packets through normally`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Build a normal non-fragmented UDP packet
        val payload = "TESTPACKET".toByteArray()
        val totalLength = 20 + 8 + payload.size // IP + UDP + payload

        val packet = ByteBuffer.allocate(totalLength)
        // IP header
        packet.put(0x45.toByte())
        packet.put(0x00.toByte())
        packet.putShort(totalLength.toShort())
        packet.putShort(0x1234.toShort()) // ID
        packet.putShort(0x0000.toShort()) // No fragmentation
        packet.put(64.toByte()) // TTL
        packet.put(17.toByte()) // UDP
        packet.putShort(0x0000.toShort()) // Checksum
        packet.put(byteArrayOf(10, 0, 0, 1)) // Source IP
        packet.put(byteArrayOf(10, 0, 0, 2)) // Dest IP
        // UDP header
        packet.putShort(12345.toShort()) // Source port
        packet.putShort(53.toShort()) // Dest port (DNS)
        packet.putShort((8 + payload.size).toShort()) // UDP length
        packet.putShort(0x0000.toShort()) // Checksum
        // Payload
        packet.put(payload)

        val stream = ByteArrayInputStream(packet.array())
        val result = forwarder.readPacket(stream)
        assertNotNull("Non-fragmented packet should pass through", result)
        assertEquals("Packet size should match", totalLength, result!!.size)
    }

    @Test
    fun `getIpReassembler returns valid instance`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val reassembler = forwarder.getIpReassembler()
        assertNotNull("IpReassembler instance should not be null", reassembler)
        assertEquals("Initial buffer count should be 0", 0, reassembler.activeBufferCount)
    }

    @Test
    fun `clearFragmentBuffers clears all fragment data`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val reassembler = forwarder.getIpReassembler()

        // Add a fragment to create a buffer
        val payload = "TESTDATA".toByteArray()
        val fragment = ByteBuffer.allocate(20 + payload.size)
        fragment.put(0x45.toByte())
        fragment.put(0x00.toByte())
        fragment.putShort((20 + payload.size).toShort())
        fragment.putShort(0x1234.toShort()) // ID
        fragment.putShort(0x2000.toShort()) // MF=1, offset=0
        fragment.put(64.toByte()) // TTL
        fragment.put(17.toByte()) // UDP
        fragment.putShort(0x0000.toShort()) // Checksum
        fragment.put(byteArrayOf(10, 0, 0, 1)) // Source IP
        fragment.put(byteArrayOf(10, 0, 0, 2)) // Dest IP
        fragment.put(payload)

        // Read the fragment through the forwarder
        val stream = ByteArrayInputStream(fragment.array())
        val result = forwarder.readPacket(stream)
        assertNull("Single fragment should not complete reassembly", result)

        // Verify buffer was created
        assertTrue("Buffer count should be > 0 after fragment", reassembler.activeBufferCount > 0)

        // Clear fragment buffers
        forwarder.clearFragmentBuffers()
        assertEquals("Buffer count should be 0 after clear", 0, reassembler.activeBufferCount)
    }

    // ── TcpForwarder Integration Tests (Sprint 3, Task 3.1 — P2) ────────────────

    @Test
    fun `getTcpForwarder returns valid instance`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val tcpForwarder = forwarder.getTcpForwarder()
        assertNotNull("TcpForwarder instance should not be null", tcpForwarder)
    }

    @Test
    fun `forwardPacket returns null for empty packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val result = forwarder.forwardPacket(byteArrayOf())
        assertNull("Empty packet should return null", result)
    }

    @Test
    fun `forwardPacket returns null for packet too small for IP header`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val smallPacket = byteArrayOf(0x45, 0x00, 0x00, 0x14) // Only 4 bytes
        val result = forwarder.forwardPacket(smallPacket)
        assertNull("Packet too small for IP header should return null", result)
    }

    @Test
    fun `forwardPacket returns null for non-TCP non-UDP protocol`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // ICMP packet (protocol 1)
        val icmpPacket = buildIpPacket(1, byteArrayOf(0x08, 0x00, 0x00, 0x00))
        val result = forwarder.forwardPacket(icmpPacket)
        assertNull("Non-TCP/UDP packet should return null", result)
    }

    @Test
    fun `forwardPacket handles TCP packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // TCP SYN packet to port 80 (HTTP) — should be forwarded
        val tcpSyn = buildTcpPacket(
            sourcePort = 12345,
            destPort = 80,
            flags = 0x02, // SYN
            payload = byteArrayOf()
        )
        val ipPacket = buildIpPacket(6, tcpSyn)

        val result = forwarder.forwardPacket(ipPacket)
        // May return null if no network is available in test environment
        // This is expected — the test verifies the method doesn't crash
        // and returns a valid result or null gracefully
        assertNotNull("TCP SYN packet should be processed by forwarder", result)
    }

    @Test
    fun `forwardPacket handles UDP packet`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // UDP packet to port 12345 (non-DNS, non-QUIC) — should be forwarded
        val udpPayload = byteArrayOf(0x00, 0x01, 0x02, 0x03)
        val udpHeader = byteArrayOf(
            0x12, 0x34, // Source port
            0x30, 0x39, // Dest port: 12345
            ((udpPayload.size + 8) shr 8).toByte(),
            (udpPayload.size + 8).toByte(), // UDP length
            0x00, 0x00  // Checksum
        )
        val ipPacket = buildIpPacket(17, udpHeader + udpPayload)

        val result = forwarder.forwardPacket(ipPacket)
        // May return null if no network is available in test environment
        assertNotNull("UDP packet should be processed by forwarder", result)
    }

    @Test
    fun `cleanupIdleForwarderConnections returns zero when no connections`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val cleanedUp = forwarder.cleanupIdleForwarderConnections()
        assertEquals("No connections to clean up should return 0", 0, cleanedUp)
    }

    @Test
    fun `clearAllState clears forwarder connections`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val tcpForwarder = forwarder.getTcpForwarder()

        // Send a TCP packet to create a forwarder connection
        val tcpSyn = buildTcpPacket(
            sourcePort = 12345,
            destPort = 80,
            flags = 0x02, // SYN
            payload = byteArrayOf()
        )
        val ipPacket = buildIpPacket(6, tcpSyn)
        forwarder.forwardPacket(ipPacket)

        // Clear all state
        forwarder.clearAllState()

        // Verify forwarder connections are cleared
        val cleanedUp = tcpForwarder.cleanupIdleConnections()
        assertEquals("All forwarder connections should be cleared", 0, cleanedUp)
    }

    @Test
    fun `forwardPacket handles TCP packet with payload`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // TCP ACK packet with HTTP GET payload to port 80
        val httpGet = "GET / HTTP/1.1\r\nHost: example.com\r\n\r\n".toByteArray()
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 80,
            flags = 0x18, // ACK + PSH
            payload = httpGet
        )
        val ipPacket = buildIpPacket(6, tcpPacket)

        val result = forwarder.forwardPacket(ipPacket)
        // May return null if no network is available in test environment
        assertNotNull("TCP packet with HTTP payload should be processed by forwarder", result)
    }

    @Test
    fun `forwardPacket handles TCP packet with invalid IP header length`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        // Packet with IHL = 0 (invalid)
        val invalidPacket = byteArrayOf(
            0x40, 0x00, // Version 4, IHL 0 (invalid)
            0x00, 0x14, // Total length = 20
            0x00, 0x00, // ID
            0x00, 0x00, // Flags/offset
            0x40,       // TTL
            0x06,       // TCP
            0x00, 0x00, // Checksum
            0x0A, 0x00, 0x00, 0x01, // Source IP
            0x08, 0x08, 0x08, 0x08  // Dest IP
        )
        val result = forwarder.forwardPacket(invalidPacket)
        assertNull("Packet with invalid IP header length should return null", result)
    }

    // ── Connection Tracker Integration Tests (Sprint 3, Task 3.2 — P12) ─────────

    @Test
    fun `getConnectionTracker returns valid instance`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        val tracker = forwarder.getConnectionTracker()
        assertNotNull("ConnectionTracker instance should not be null", tracker)
    }

    @Test
    fun `setRstPacketSender configures connection tracker`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        var rstSent = false
        forwarder.setRstPacketSender { packet ->
            rstSent = true
        }
        // Verify the sender was set by aborting a connection
        val tracker = forwarder.getConnectionTracker()
        tracker.trackConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            clientSeqNum = 1000,
            domainName = "evil.com"
        )
        val aborted = tracker.abortAllConnectionsToDomain("evil.com")
        assertTrue("Should abort connections", aborted > 0)
        assertTrue("RST packet sender should have been called", rstSent)
    }

    @Test
    fun `abortConnectionsToDomain aborts connections to blocked domain`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        var rstSent = false
        forwarder.setRstPacketSender { packet ->
            rstSent = true
        }

        // Track a connection through the forwarder
        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "evil.com"
        )

        // Abort connections to the domain
        val aborted = forwarder.abortConnectionsToDomain("evil.com")
        assertTrue("Should abort connections to blocked domain", aborted > 0)
        assertTrue("RST packets should be sent", rstSent)
    }

    @Test
    fun `abortConnectionsToDomain returns zero for unknown domain`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()

        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "example.com"
        )

        val aborted = forwarder.abortConnectionsToDomain("unknown.com")
        assertEquals("Should not abort connections for unknown domain", 0, aborted)
    }

    @Test
    fun `updateTcpConnectionDomain updates domain for tracked connection`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        var rstSent = false
        forwarder.setRstPacketSender { packet ->
            rstSent = true
        }

        // Track without domain
        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000
        )

        // Update with domain
        forwarder.updateTcpConnectionDomain(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            domainName = "evil.com"
        )

        // Abort connections to the domain
        val aborted = forwarder.abortConnectionsToDomain("evil.com")
        assertTrue("Should abort connection with updated domain", aborted > 0)
        assertTrue("RST packets should be sent", rstSent)
    }

    @Test
    fun `cleanupStaleConnections returns zero when no stale connections`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()

        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "example.com"
        )

        val cleanedUp = forwarder.cleanupStaleConnections()
        assertEquals("New connections should not be cleaned up", 0, cleanedUp)
    }

    @Test
    fun `clearAllState clears connection tracker`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()

        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "example.com"
        )

        forwarder.clearAllState()

        val aborted = forwarder.abortConnectionsToDomain("example.com")
        assertEquals("Connections should be cleared after clearAllState", 0, aborted)
    }

    @Test
    fun `abortConnectionsToDomain handles multiple connections to same domain`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        var rstCount = 0
        forwarder.setRstPacketSender { packet ->
            rstCount++
        }

        // Track multiple connections to the same domain
        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "evil.com"
        )
        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12346,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 2000,
            domainName = "evil.com"
        )

        val aborted = forwarder.abortConnectionsToDomain("evil.com")
        assertEquals("Should abort all connections to domain", 2, aborted)
        assertTrue("RST packets should be sent for all connections", rstCount > 0)
    }

    @Test
    fun `abortConnectionsToDomain does not affect connections to other domains`() = kotlinx.coroutines.runBlocking {
        val forwarder = VpnPacketForwarder()
        var rstCount = 0
        forwarder.setRstPacketSender { packet ->
            rstCount++
        }

        // Track connections to different domains
        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "evil.com"
        )
        forwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12346,
            serverIp = byteArrayOf(142.toByte(), 250.toByte(), 80.toByte(), 46.toByte()),
            serverPort = 443,
            seqNum = 2000,
            domainName = "google.com"
        )

        // Abort only evil.com
        val aborted = forwarder.abortConnectionsToDomain("evil.com")
        assertEquals("Should abort only evil.com connections", 1, aborted)

        // google.com connections should still be tracked
        val googleAborted = forwarder.abortConnectionsToDomain("google.com")
        assertEquals("Google connections should still be tracked", 1, googleAborted)
    }
}


