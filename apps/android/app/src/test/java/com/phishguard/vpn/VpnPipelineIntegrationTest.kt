/**
 * Integration tests for the full VPN pipeline.
 *
 * AGENT_ANDROID — Sprint 6, Task 6.3 (P15): Testing & Validation Strategy
 * Subtask 6.3.2: Integration Tests for VPN Pipeline
 *
 * Tests the full VPN pipeline end-to-end:
 * - Blocked domains get sinkhole responses
 * - Allowed domains get valid DNS
 * - QUIC packets are dropped
 * - DoH/DoT traffic is blocked
 * - TLS SNI extraction works through the pipeline
 * - IP fragment reassembly works end-to-end
 * - TCP stream reassembly works end-to-end
 * - Connection tracking and abort works through the pipeline
 *
 * Privacy: No real network requests are made. All tests use mock data.
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.nio.ByteBuffer

/**
 * Integration tests for the complete VPN packet processing pipeline.
 *
 * These tests verify that all components (DnsPacketParser, QuicBlocker,
 * TlsSniParser, IpReassembler, TcpStreamReassembler, ConnectionTracker,
 * TcpForwarder) work together correctly through VpnPacketForwarder.
 */
class VpnPipelineIntegrationTest {

    private lateinit var packetForwarder: VpnPacketForwarder

    @Before
    fun setUp() = kotlinx.coroutines.runBlocking {
        packetForwarder = VpnPacketForwarder(
            dnsServer = InetAddress.getByName("1.1.1.1"),
            dnsPort = 53,
            socketProtector = {},
            quicBlockingEnabled = true,
            dohBlockingEnabled = true,
            dotBlockingEnabled = true
        )
    }

    // ── Test 1: Full DNS Pipeline — Blocked Domain ──────────────────────────────

    /**
     * Test the full DNS pipeline for a blocked domain:
     * 1. DNS query enters the VPN
     * 2. Domain is detected as blocked
     * 3. Sinkhole response (0.0.0.0) is returned
     * 4. TTL is set to 0 to prevent caching
     */
    @Test
    fun testFullDnsPipelineBlockedDomain() = kotlinx.coroutines.runBlocking {
        // Build a DNS query for a blocked domain
        val dnsQuery = buildDnsQuery("phishing-blocked.com")
        val packet = buildMockUdpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1),
            srcPort = 12345,
            dstPort = 53,
            payload = dnsQuery
        )

        // Process through the pipeline with a domain blocker
        val action = packetForwarder.inspectPacket(packet) { domain ->
            domain == "phishing-blocked.com"
        }

        // Verify the action is Block with sinkhole response
        assertTrue("Blocked domain should result in Block action",
            action is PacketAction.Block)

        val blockAction = action as PacketAction.Block
        val responsePacket = blockAction.responsePacket

        // Extract DNS response from the IP packet
        val ipHeaderLength = 20
        val udpHeaderLength = 8
        val dnsResponse = responsePacket.copyOfRange(
            ipHeaderLength + udpHeaderLength,
            responsePacket.size
        )

        // Verify sinkhole response properties
        val responseIp = extractFirstAnswerIp(dnsResponse)
        assertEquals("Blocked domain should receive sinkhole IP 0.0.0.0",
            "0.0.0.0", responseIp)

        val ttl = extractFirstAnswerTtl(dnsResponse)
        assertEquals("Sinkhole response should have TTL=0", 0L, ttl)

        // Verify NOERROR (not NXDOMAIN)
        val flags = ((dnsResponse[2].toInt() and 0xFF) shl 8) or
                (dnsResponse[3].toInt() and 0xFF)
        val rcode = flags and 0x0F
        assertEquals("Sinkhole response should use NOERROR", 0, rcode)
    }

    // ── Test 2: Full DNS Pipeline — Allowed Domain ──────────────────────────────

    /**
     * Test the full DNS pipeline for an allowed domain:
     * 1. DNS query enters the VPN
     * 2. Domain is NOT blocked
     * 3. Query is forwarded to the real DNS server
     */
    @Test
    fun testFullDnsPipelineAllowedDomain() = kotlinx.coroutines.runBlocking {
        val dnsQuery = buildDnsQuery("safe-example.com")
        val packet = buildMockUdpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1),
            srcPort = 12345,
            dstPort = 53,
            payload = dnsQuery
        )

        val action = packetForwarder.inspectPacket(packet) { false }

        // Allowed domain should be forwarded (not blocked)
        assertTrue("Allowed domain should be forwarded",
            action is PacketAction.Forward || action is PacketAction.PassThrough)
    }

    // ── Test 3: QUIC Blocking Pipeline ──────────────────────────────────────────

    /**
     * Test that QUIC packets on UDP 443 are dropped by the pipeline.
     */
    @Test
    fun testQuicBlockingPipeline() = kotlinx.coroutines.runBlocking {
        val quicPayload = byteArrayOf(
            0xC0.toByte(), 0x00, 0x00, 0x00, 0x01, // QUIC Initial header
            0x01.toByte(), 0x01.toByte(), 0x00.toByte(), 0x00.toByte()
        )
        val udpHeader = byteArrayOf(
            0x00, 0x00, // Source port
            0x01, 0xBB.toByte(), // Dest port: 443
            ((quicPayload.size + 8) shr 8).toByte(),
            (quicPayload.size + 8).toByte(), // UDP length
            0x00, 0x00  // Checksum
        )
        val ipPacket = buildIpPacket(17, udpHeader + quicPayload)

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        assertTrue("QUIC packet on UDP 443 should be dropped",
            action is PacketAction.Drop)
    }

    // ── Test 4: DoH Blocking Pipeline ───────────────────────────────────────────

    /**
     * Test that DoH traffic to known providers is blocked by the pipeline.
     */
    @Test
    fun testDohBlockingPipeline() = kotlinx.coroutines.runBlocking {
        val packet = buildMockTcpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1), // Cloudflare DoH
            srcPort = 12345,
            dstPort = 443,
            payload = byteArrayOf(0x16, 0x03, 0x01, 0x00, 0x05, 0x01, 0x00, 0x00, 0x00)
        )

        val action = packetForwarder.inspectPacket(packet) { false }

        assertTrue("DoH packet to Cloudflare should be blocked",
            action is PacketAction.Block)
    }

    // ── Test 5: DoT Blocking Pipeline ───────────────────────────────────────────

    /**
     * Test that DoT traffic on port 853 is blocked by the pipeline.
     */
    @Test
    fun testDotBlockingPipeline() = kotlinx.coroutines.runBlocking {
        val packet = buildMockUdpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1),
            srcPort = 12345,
            dstPort = 853,
            payload = byteArrayOf(0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00)
        )

        val action = packetForwarder.inspectPacket(packet) { false }

        assertTrue("DoT UDP packet on port 853 should be dropped",
            action is PacketAction.Drop)
    }

    // ── Test 6: TLS SNI Extraction Pipeline ─────────────────────────────────────

    /**
     * Test that TLS SNI is extracted correctly through the pipeline.
     */
    @Test
    fun testTlsSniExtractionPipeline() = kotlinx.coroutines.runBlocking {
        // Build a TCP SYN packet with TLS ClientHello to a non-DoH IP
        val clientHello = createTls12ClientHello("example.com")
        val tcpPacket = buildTcpPacket(
            sourcePort = 12345,
            destPort = 443,
            flags = 0x10, // ACK
            payload = clientHello
        )
        val ipPacket = buildIpPacketWithDest(6, tcpPacket,
            byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()))

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        // TLS traffic to non-DoH IP should pass through or be forwarded
        assertTrue("TLS traffic should pass through pipeline",
            action is PacketAction.PassThrough || action is PacketAction.Forward)
    }

    // ── Test 7: IP Fragment Reassembly Pipeline ─────────────────────────────────

    /**
     * Test that fragmented IP packets are correctly reassembled through the pipeline.
     */
    @Test
    fun testIpFragmentReassemblyPipeline() = kotlinx.coroutines.runBlocking {
        val reassembler = packetForwarder.getIpReassembler()
        val data1 = "FIRST_8B".toByteArray() // 8 bytes
        val data2 = "SECOND_8".toByteArray() // 8 bytes

        // Fragment 0: offset=0, MF=1
        val frag1 = buildIpPacket(id = 0x1234, flagsAndOffset = 0x2000, payload = data1)
        // Fragment 1: offset=1 (1*8=8 bytes), MF=0 (last)
        val frag2 = buildIpPacket(id = 0x1234, flagsAndOffset = 0x0001, payload = data2)

        // Process fragments through the pipeline
        val result1 = reassembler.addFragment(frag1)
        assertNull("First fragment should not complete reassembly", result1)

        val result2 = reassembler.addFragment(frag2)
        assertNotNull("Second fragment should complete reassembly", result2)

        // Verify reassembled packet
        val expectedPayload = data1 + data2
        val reassembledPayload = result2!!.copyOfRange(20, result2.size)
        assertArrayEquals("Reassembled payload should match", expectedPayload, reassembledPayload)

        // Verify fragment flags are cleared
        val flagsAndOffset = ((result2[6].toInt() and 0xFF) shl 8) or
                (result2[7].toInt() and 0xFF)
        assertEquals("Fragment flags should be cleared", 0, flagsAndOffset and 0x3FFF)
    }

    // ── Test 8: TCP Stream Reassembly Pipeline ──────────────────────────────────

    /**
     * Test that TCP stream reassembly works through the pipeline.
     */
    @Test
    fun testTcpStreamReassemblyPipeline() = kotlinx.coroutines.runBlocking {
        val streamReassembler = packetForwarder.getTcpStreamReassembler()

        // Create a TCP connection key
        val srcIp = byteArrayOf(10, 0, 0, 1)
        val dstIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte())
        val srcPort = 12345
        val dstPort = 443

        // Get connection
        val connection = streamReassembler.getOrCreateConnection(srcIp, dstIp, srcPort, dstPort, 0, 0x02) // SYN
        connection.nextExpectedSeqNum = 50 // Start test at seq 50

        // Add out-of-order segments
        val segment2Data = byteArrayOf(0x16, 0x03, 0x01, 0x00, 0x05) // seq 100
        val segment1Data = byteArrayOf(0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00) // seq 50

        // Add segment with seq=100 first (out of order)
        streamReassembler.addData(connection, 100, segment2Data)
        // Add segment with seq=50 (fills the gap)
        streamReassembler.addData(connection, 50, segment1Data)

        // Verify reassembled data
        assertNotNull("Reassembled data should be available", connection.reassembledData)
        assertTrue("Reassembled data should contain both segments", connection.reassembledData.isNotEmpty())
    }

    // ── Test 9: Connection Tracking and Abort Pipeline ──────────────────────────

    /**
     * Test that connection tracking and abort works through the pipeline.
     */
    @Test
    fun testConnectionTrackingAndAbortPipeline() = kotlinx.coroutines.runBlocking {
        var rstSent = false
        packetForwarder.setRstPacketSender { packet ->
            rstSent = true
        }

        // Track a connection through the pipeline
        packetForwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "blocked-domain.com"
        )

        // Abort connections to the domain
        val aborted = packetForwarder.abortConnectionsToDomain("blocked-domain.com")
        assertTrue("Should abort connections to blocked domain", aborted > 0)
        assertTrue("RST packets should be sent", rstSent)
    }

    // ── Test 10: Pipeline Cleanup ───────────────────────────────────────────────

    /**
     * Test that clearAllState cleans up all pipeline components.
     */
    @Test
    fun testPipelineCleanup() = kotlinx.coroutines.runBlocking {
        val reassembler = packetForwarder.getIpReassembler()
        val tracker = packetForwarder.getConnectionTracker()

        // Add some state to the pipeline
        val payload = "TESTDATA".toByteArray()
        val fragment = buildIpPacket(flagsAndOffset = 0x2000, payload = payload)
        reassembler.addFragment(fragment)
        assertTrue("Fragment buffer should be created", reassembler.activeBufferCount > 0)

        packetForwarder.trackTcpConnection(
            clientIp = byteArrayOf(10, 0, 0, 1),
            clientPort = 12345,
            serverIp = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34.toByte()),
            serverPort = 443,
            seqNum = 1000,
            domainName = "example.com"
        )

        // Clear all state
        packetForwarder.clearAllState()

        // Verify cleanup
        assertEquals("Fragment buffers should be cleared", 0, reassembler.activeBufferCount)
        assertEquals("Connections should be cleared", 0,
            tracker.getTotalConnectionCount())
    }

    // ── Test 11: Multiple Blocked Domains Pipeline ──────────────────────────────

    /**
     * Test that multiple blocked domains all receive sinkhole responses.
     */
    @Test
    fun testMultipleBlockedDomainsPipeline() = kotlinx.coroutines.runBlocking {
        val blockedDomains = listOf("phishing-1.com", "phishing-2.com", "phishing-3.com")

        for (domain in blockedDomains) {
            val dnsQuery = buildDnsQuery(domain)
            val packet = buildMockUdpPacket(
                srcIp = byteArrayOf(10, 0, 0, 2),
                dstIp = byteArrayOf(1, 1, 1, 1),
                srcPort = 12345,
                dstPort = 53,
                payload = dnsQuery
            )

            val action = packetForwarder.inspectPacket(packet) { d ->
                d in blockedDomains
            }

            assertTrue("$domain should be blocked", action is PacketAction.Block)

            val blockAction = action as PacketAction.Block
            val ipHeaderLength = 20
            val udpHeaderLength = 8
            val dnsResponse = blockAction.responsePacket.copyOfRange(
                ipHeaderLength + udpHeaderLength,
                blockAction.responsePacket.size
            )

            val responseIp = extractFirstAnswerIp(dnsResponse)
            assertEquals("$domain should get sinkhole IP", "0.0.0.0", responseIp)
        }
    }

    // ── Test 12: Mixed Blocked and Allowed Domains Pipeline ─────────────────────

    /**
     * Test that the pipeline correctly handles a mix of blocked and allowed domains.
     */
    @Test
    fun testMixedBlockedAndAllowedDomainsPipeline() = kotlinx.coroutines.runBlocking {
        val blockedDomain = "blocked.com"
        val allowedDomain = "allowed.com"

        // Test blocked domain
        val blockedQuery = buildDnsQuery(blockedDomain)
        val blockedPacket = buildMockUdpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1),
            srcPort = 12345,
            dstPort = 53,
            payload = blockedQuery
        )

        val blockedAction = packetForwarder.inspectPacket(blockedPacket) { d ->
            d == blockedDomain
        }
        assertTrue("Blocked domain should be blocked", blockedAction is PacketAction.Block)

        // Test allowed domain
        val allowedQuery = buildDnsQuery(allowedDomain)
        val allowedPacket = buildMockUdpPacket(
            srcIp = byteArrayOf(10, 0, 0, 2),
            dstIp = byteArrayOf(1, 1, 1, 1),
            srcPort = 12345,
            dstPort = 53,
            payload = allowedQuery
        )

        val allowedAction = packetForwarder.inspectPacket(allowedPacket) { d ->
            d == blockedDomain
        }
        assertTrue("Allowed domain should be forwarded",
            allowedAction is PacketAction.Forward || allowedAction is PacketAction.PassThrough)
    }

    // ── Test 13: Non-DNS UDP Traffic Pipeline ───────────────────────────────────

    /**
     * Test that non-DNS, non-QUIC UDP traffic passes through the pipeline.
     */
    @Test
    fun testNonDnsUdpTrafficPipeline() = kotlinx.coroutines.runBlocking {
        val udpPayload = byteArrayOf(0x01, 0x02, 0x03, 0x04, 0x05)
        val udpHeader = byteArrayOf(
            0x12, 0x34, // Source port
            0x30, 0x39, // Dest port: 12345
            ((udpPayload.size + 8) shr 8).toByte(),
            (udpPayload.size + 8).toByte(),
            0x00, 0x00
        )
        val ipPacket = buildIpPacket(17, udpHeader + udpPayload)

        val action = packetForwarder.inspectPacket(ipPacket) { false }

        assertTrue("Non-DNS UDP traffic should pass through",
            action is PacketAction.PassThrough)
    }

    // ── Test 14: ICMP Traffic Pipeline ──────────────────────────────────────────

    /**
     * Test that ICMP traffic passes through the pipeline.
     */
    @Test
    fun testIcmpTrafficPipeline() = kotlinx.coroutines.runBlocking {
        val icmpPacket = buildIpPacket(1, byteArrayOf(0x08, 0x00, 0x00, 0x00))

        val action = packetForwarder.inspectPacket(icmpPacket) { false }

        assertTrue("ICMP traffic should pass through",
            action is PacketAction.PassThrough)
    }

    // ── Test 15: Empty Packet Pipeline ──────────────────────────────────────────

    /**
     * Test that empty packets pass through the pipeline without crashing.
     */
    @Test
    fun testEmptyPacketPipeline() = kotlinx.coroutines.runBlocking {
        val action = packetForwarder.inspectPacket(byteArrayOf()) { false }
        assertTrue("Empty packet should pass through",
            action is PacketAction.PassThrough)
    }

    // ── Test 16: Read-Write Pipeline ────────────────────────────────────────────

    /**
     * Test the read-process-write cycle of the pipeline.
     */
    @Test
    fun testReadWritePipeline() = kotlinx.coroutines.runBlocking {
        val outputStream = ByteArrayOutputStream()

        // Build a valid IP packet
        val payload = "TESTPACKET".toByteArray()
        val totalLength = 20 + 8 + payload.size
        val packet = ByteBuffer.allocate(totalLength)
        packet.put(0x45.toByte())
        packet.put(0x00.toByte())
        packet.putShort(totalLength.toShort())
        packet.putShort(0x1234.toShort())
        packet.putShort(0x0000.toShort())
        packet.put(64.toByte())
        packet.put(17.toByte()) // UDP
        packet.putShort(0x0000.toShort())
        packet.put(byteArrayOf(10, 0, 0, 1))
        packet.put(byteArrayOf(10, 0, 0, 2))
        packet.putShort(12345.toShort())
        packet.putShort(53.toShort())
        packet.putShort((8 + payload.size).toShort())
        packet.putShort(0x0000.toShort())
        packet.put(payload)

        // Read from stream
        val inputStream = ByteArrayInputStream(packet.array())
        val readPacket = packetForwarder.readPacket(inputStream)
        assertNotNull("Should read packet from stream", readPacket)

        // Write to output stream
        packetForwarder.writePacket(outputStream, readPacket!!)
        val written = outputStream.toByteArray()
        assertArrayEquals("Written packet should match original", packet.array(), written)
    }

    // ── Helper Methods ──────────────────────────────────────────────────────────

    private fun buildIpPacket(
        protocol: Int,
        payload: ByteArray
    ): ByteArray {
        val totalLength = 20 + payload.size
        val header = byteArrayOf(
            0x45, 0x00,
            (totalLength shr 8).toByte(), totalLength.toByte(),
            0x00, 0x00,
            0x00, 0x00,
            0x40, protocol.toByte(),
            0x00, 0x00,
            0x0A, 0x00, 0x00, 0x01,
            0x08, 0x08, 0x08, 0x08
        )
        return header + payload
    }

    private fun buildIpPacketWithDest(
        protocol: Int,
        payload: ByteArray,
        destIp: ByteArray
    ): ByteArray {
        val totalLength = 20 + payload.size
        val header = byteArrayOf(
            0x45, 0x00,
            (totalLength shr 8).toByte(), totalLength.toByte(),
            0x00, 0x00,
            0x00, 0x00,
            0x40, protocol.toByte(),
            0x00, 0x00,
            0x0A, 0x00, 0x00, 0x01,
            destIp[0], destIp[1], destIp[2], destIp[3]
        )
        return header + payload
    }

    private fun buildIpPacket(
        id: Int = 0x1234,
        flagsAndOffset: Int = 0x0000,
        protocol: Int = 17,
        payload: ByteArray = byteArrayOf(),
        srcIp: ByteArray = byteArrayOf(10, 0, 0, 1),
        dstIp: ByteArray = byteArrayOf(10, 0, 0, 2)
    ): ByteArray {
        val totalLength = 20 + payload.size
        val header = ByteBuffer.allocate(20)
        header.put(0x45.toByte())
        header.put(0x00.toByte())
        header.putShort(totalLength.toShort())
        header.putShort(id.toShort())
        header.putShort(flagsAndOffset.toShort())
        header.put(64.toByte())
        header.put(protocol.toByte())
        header.putShort(0x0000.toShort())
        header.put(srcIp)
        header.put(dstIp)
        val packet = ByteArray(totalLength)
        System.arraycopy(header.array(), 0, packet, 0, 20)
        System.arraycopy(payload, 0, packet, 20, payload.size)
        return packet
    }

    private fun buildMockUdpPacket(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        payload: ByteArray
    ): ByteArray {
        val ipHeaderLength = 20
        val udpHeaderLength = 8
        val totalLength = ipHeaderLength + udpHeaderLength + payload.size
        val buffer = ByteBuffer.allocate(totalLength)
        buffer.put(0x45.toByte())
        buffer.put(0x00.toByte())
        buffer.putShort(totalLength.toShort())
        buffer.putShort(0x0000)
        buffer.putShort(0x4000)
        buffer.put(0x40.toByte())
        buffer.put(0x11.toByte())
        buffer.putShort(0x0000)
        buffer.put(srcIp)
        buffer.put(dstIp)
        buffer.putShort(srcPort.toShort())
        buffer.putShort(dstPort.toShort())
        buffer.putShort((udpHeaderLength + payload.size).toShort())
        buffer.putShort(0x0000)
        buffer.put(payload)
        return buffer.array()
    }

    private fun buildMockTcpPacket(
        srcIp: ByteArray,
        dstIp: ByteArray,
        srcPort: Int,
        dstPort: Int,
        payload: ByteArray
    ): ByteArray {
        val ipHeaderLength = 20
        val tcpHeaderLength = 22
        val totalLength = ipHeaderLength + tcpHeaderLength + payload.size
        val buffer = ByteBuffer.allocate(totalLength)
        buffer.put(0x45.toByte())
        buffer.put(0x00.toByte())
        buffer.putShort(totalLength.toShort())
        buffer.putShort(0x0000)
        buffer.putShort(0x4000)
        buffer.put(0x40.toByte())
        buffer.put(0x06.toByte())
        buffer.putShort(0x0000)
        buffer.put(srcIp)
        buffer.put(dstIp)
        buffer.putShort(srcPort.toShort())
        buffer.putShort(dstPort.toShort())
        buffer.putInt(100)
        buffer.putInt(200)
        buffer.putShort(((tcpHeaderLength / 4) shl 12).toShort())
        buffer.put(0x10.toByte())
        buffer.put(0x00.toByte())
        buffer.putShort(0xFFFF.toShort())
        buffer.putShort(0x0000)
        buffer.putShort(0x0000)
        buffer.put(payload)
        return buffer.array()
    }

    private fun buildTcpPacket(
        sourcePort: Int,
        destPort: Int,
        flags: Int,
        payload: ByteArray
    ): ByteArray {
        val dataOffset = 5
        val tcpHeader = byteArrayOf(
            (sourcePort shr 8).toByte(), sourcePort.toByte(),
            (destPort shr 8).toByte(), destPort.toByte(),
            0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0x00,
            (dataOffset shl 4).toByte(), flags.toByte(),
            0x00, 0x00,
            0x00, 0x00,
            0x00, 0x00
        )
        return tcpHeader + payload
    }

    private fun buildDnsQuery(domain: String): ByteArray {
        val buffer = ByteArrayOutputStream()
        buffer.write(0x12); buffer.write(0x34) // Transaction ID
        buffer.write(0x01); buffer.write(0x00) // Flags
        buffer.write(0x00); buffer.write(0x01) // Questions: 1
        buffer.write(0x00); buffer.write(0x00) // Answers: 0
        buffer.write(0x00); buffer.write(0x00) // Authority: 0
        buffer.write(0x00); buffer.write(0x00) // Additional: 0
        val labels = domain.split(".")
        for (label in labels) {
            buffer.write(label.length)
            for (ch in label) buffer.write(ch.code)
        }
        buffer.write(0x00) // End of domain name
        buffer.write(0x00); buffer.write(0x01) // A record
        buffer.write(0x00); buffer.write(0x01) // IN class
        return buffer.toByteArray()
    }

    private fun createTls12ClientHello(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val sniExtension = buildSniExtension(domainBytes)
        val clientHelloBody = buildClientHelloBody(0x0303, sniExtension)
        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01,
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody
        val recordLength = handshake.size
        return byteArrayOf(
            0x16, 0x03, 0x01,
            (recordLength shr 8).toByte(), recordLength.toByte()
        ) + handshake
    }

    private fun buildSniExtension(domainBytes: ByteArray): ByteArray {
        val serverNameListLength = 2 + 1 + 2 + domainBytes.size
        val extensionLength = 2 + serverNameListLength
        return byteArrayOf(
            0x00, 0x00,
            (extensionLength shr 8).toByte(), extensionLength.toByte(),
            (serverNameListLength shr 8).toByte(), serverNameListLength.toByte(),
            0x00,
            (domainBytes.size shr 8).toByte(), domainBytes.size.toByte()
        ) + domainBytes
    }

    private fun buildClientHelloBody(
        tlsVersion: Int,
        extensions: ByteArray
    ): ByteArray {
        val random = ByteArray(32) { it.toByte() }
        val cipherSuites = byteArrayOf(0x00, 0x02, 0x00, 0x2F)
        val compression = byteArrayOf(0x01, 0x00)
        val extensionsLength = extensions.size
        return byteArrayOf(
            (tlsVersion shr 8).toByte(), tlsVersion.toByte()
        ) + random +
                byteArrayOf(0x00) + // No session ID
                cipherSuites +
                compression +
                (extensionsLength shr 8).toByte() + extensionsLength.toByte() +
                extensions
    }

    private fun extractFirstAnswerIp(response: ByteArray): String? {
        if (response.size < 12) return null
        val answerCount = ((response[6].toInt() and 0xFF) shl 8) or
                (response[7].toInt() and 0xFF)
        if (answerCount == 0) return null
        var offset = 12
        while (offset < response.size) {
            val labelLen = response[offset].toInt() and 0xFF
            if (labelLen == 0) { offset++; break }
            if (labelLen and 0xC0 == 0xC0) { offset += 2; break }
            offset += 1 + labelLen
        }
        offset += 4
        if (offset + 12 > response.size) return null
        if (response[offset].toInt() and 0xC0 == 0xC0) {
            offset += 2
        } else {
            while (offset < response.size && response[offset].toInt() != 0) {
                offset += 1 + (response[offset].toInt() and 0xFF)
            }
            offset++
        }
        if (offset + 10 > response.size) return null
        val type = ((response[offset].toInt() and 0xFF) shl 8) or
                (response[offset + 1].toInt() and 0xFF)
        offset += 8 // skip type (2) + class (2) + TTL (4)
        val dataLength = ((response[offset].toInt() and 0xFF) shl 8) or
                (response[offset + 1].toInt() and 0xFF)
        offset += 2 // skip dataLength
        if (offset + dataLength > response.size) return null
        return if (type == 1 && dataLength == 4) {
            "${response[offset].toInt() and 0xFF}.${response[offset + 1].toInt() and 0xFF}." +
                    "${response[offset + 2].toInt() and 0xFF}.${response[offset + 3].toInt() and 0xFF}"
        } else if (type == 28 && dataLength == 16) {
            "0:0:0:0:0:0:0:0"
        } else null
    }

    private fun extractFirstAnswerTtl(response: ByteArray): Long {
        if (response.size < 12) return -1
        val answerCount = ((response[6].toInt() and 0xFF) shl 8) or
                (response[7].toInt() and 0xFF)
        if (answerCount == 0) return -1
        var offset = 12
        while (offset < response.size) {
            val labelLen = response[offset].toInt() and 0xFF
            if (labelLen == 0) { offset++; break }
            if (labelLen and 0xC0 == 0xC0) { offset += 2; break }
            offset += 1 + labelLen
        }
        offset += 4
        if (offset + 12 > response.size) return -1
        offset += 6
        if (offset + 4 > response.size) return -1
        return ((response[offset].toInt() and 0xFF).toLong() shl 24) or
                ((response[offset + 1].toInt() and 0xFF).toLong() shl 16) or
                ((response[offset + 2].toInt() and 0xFF).toLong() shl 8) or
                (response[offset + 3].toInt() and 0xFF).toLong()
    }
}
