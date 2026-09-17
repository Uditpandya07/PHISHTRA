/**
 * Unit tests for TlsSniParser.
 *
 * AGENT_ANDROID — Sprint 2: TLS SNI Inspection & TCP Stream Reassembly (Task 2.2 — P4)
 *
 * Tests:
 * - TLS 1.2 ClientHello SNI extraction
 * - TLS 1.3 ClientHello SNI extraction
 * - ECH detection (connection blocked)
 * - Partial TLS record buffering
 * - Multiple TLS records in one packet
 * - Invalid TLS packets
 * - Fragmented ClientHello
 * - TLS record + next protocol data
 */
package com.phishguard.vpn

import org.junit.Assert.*
import org.junit.Test

class TlsSniParserTest {

    // ── Test 1: TLS 1.2 ClientHello SNI extraction ────────────────────────────

    @Test
    fun `test TLS 1_2 ClientHello SNI extraction`() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls12ClientHello("example.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("SNI should be valid", sni.isValid)
        assertEquals("SNI should be example.com", "example.com", sni.serverName)
        assertEquals("TLS version should be 1.2", "1.2", sni.tlsVersion)
        assertFalse("ECH should not be detected", sni.isEchDetected)
    }

    @Test
    fun `test TLS 1_2 ClientHello with different domain`() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls12ClientHello("phishing-site.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("SNI should be valid", sni.isValid)
        assertEquals("SNI should be phishing-site.com", "phishing-site.com", sni.serverName)
    }

    @Test
    fun `test TLS 1_2 ClientHello with subdomain`() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls12ClientHello("sub.example.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("SNI should be valid", sni.isValid)
        assertEquals("SNI should be sub.example.com", "sub.example.com", sni.serverName)
    }

    // ── Test 2: TLS 1.3 ClientHello SNI extraction ────────────────────────────

    @Test
    fun `test TLS 1_3 ClientHello SNI extraction`() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls13ClientHello("example.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("SNI should be valid", sni.isValid)
        assertEquals("SNI should be example.com", "example.com", sni.serverName)
        assertEquals("TLS version should be 1.3", "1.3", sni.tlsVersion)
        assertFalse("ECH should not be detected", sni.isEchDetected)
    }

    @Test
    fun `test TLS 1_3 ClientHello with different domain`() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls13ClientHello("google.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("SNI should be valid", sni.isValid)
        assertEquals("SNI should be google.com", "google.com", sni.serverName)
    }

    // ── Test 3: ECH detection ──────────────────────────────────────────────────

    @Test
    fun `test ECH detection blocks connection`() = kotlinx.coroutines.runBlocking {
        val clientHello = createEchClientHello("example.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("ECH should be detected", sni.isEchDetected)
        assertFalse("SNI should not be valid when ECH is detected", sni.isValid)
    }

    @Test
    fun `test ECH with inner SNI is detected`() = kotlinx.coroutines.runBlocking {
        val clientHello = createEchWithInnerSniClientHello()
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("ECH should be detected", sni.isEchDetected)
        assertFalse("SNI should not be valid when ECH is detected", sni.isValid)
    }

    // ── Test 4: Partial TLS record buffering ───────────────────────────────────

    @Test
    fun `test partial TLS record detection`() = kotlinx.coroutines.runBlocking {
        // A partial TLS record (only 3 bytes of a 5-byte header)
        val partialRecord = byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x03 // TLS 1.2 (missing length field)
        )

        assertTrue("Partial TLS record should be detected", 
            TlsSniParser.hasPartialTlsRecord(partialRecord))
    }

    @Test
    fun `test complete TLS record is not partial`() = kotlinx.coroutines.runBlocking {
        // A complete TLS record header (5 bytes)
        val completeRecord = byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x03, // TLS 1.2
            0x00, 0x05 // Length: 5 bytes
        ) + ByteArray(5)

        assertFalse("Complete TLS record should not be detected as partial", 
            TlsSniParser.hasPartialTlsRecord(completeRecord))
    }

    @Test
    fun `test non-TLS data is not partial`() = kotlinx.coroutines.runBlocking {
        // HTTP data (not TLS)
        val httpData = "GET / HTTP/1.1\r\n".toByteArray()

        assertFalse("Non-TLS data should not be detected as partial", 
            TlsSniParser.hasPartialTlsRecord(httpData))
    }

    // ── Test 5: TLS ClientHello detection ──────────────────────────────────────

    @Test
    fun `test TLS ClientHello detection`() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls12ClientHello("example.com")
        assertTrue("Should detect TLS ClientHello", 
            TlsSniParser.isTlsClientHello(clientHello))
    }

    @Test
    fun `test non-TLS data is not ClientHello`() = kotlinx.coroutines.runBlocking {
        val httpData = "GET / HTTP/1.1\r\n".toByteArray()
        assertFalse("HTTP data should not be detected as TLS ClientHello", 
            TlsSniParser.isTlsClientHello(httpData))
    }

    @Test
    fun `test empty data is not ClientHello`() = kotlinx.coroutines.runBlocking {
        assertFalse("Empty data should not be detected as TLS ClientHello", 
            TlsSniParser.isTlsClientHello(ByteArray(0)))
    }

    // ── Test 6: Invalid TLS packets ────────────────────────────────────────────

    @Test
    fun `test invalid TLS packet returns invalid SNI`() = kotlinx.coroutines.runBlocking {
        val invalidData = byteArrayOf(0x00, 0x01, 0x02, 0x03, 0x04)
        val sni = TlsSniParser.extractSni(invalidData)

        assertFalse("Invalid data should return invalid SNI", sni.isValid)
        assertFalse("ECH should not be detected for invalid data", sni.isEchDetected)
    }

    @Test
    fun `test empty data returns invalid SNI`() = kotlinx.coroutines.runBlocking {
        val sni = TlsSniParser.extractSni(ByteArray(0))

        assertFalse("Empty data should return invalid SNI", sni.isValid)
    }

    @Test
    fun `test truncated TLS record returns invalid SNI`() = kotlinx.coroutines.runBlocking {
        // Only the TLS record header, no handshake data
        val truncatedRecord = byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x03, // TLS 1.2
            0x00, 0x05 // Length: 5 bytes (but no body follows)
        )

        val sni = TlsSniParser.extractSni(truncatedRecord)
        assertFalse("Truncated TLS record should return invalid SNI", sni.isValid)
    }

    // ── Test 7: Fragmented ClientHello ─────────────────────────────────────────

    @Test
    fun `test fragmented ClientHello first fragment`() = kotlinx.coroutines.runBlocking {
        // First fragment of a ClientHello (contains partial handshake header)
        val fragment1 = byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x03, // TLS 1.2
            0x00, 0x64, // Length: 100 bytes (fragment 1 of 2)
            // Handshake header
            0x01, // Handshake type: ClientHello
            0x00, 0x00, 0x60, // Length: 96 bytes (but only first 50 in this fragment)
            // First 45 bytes of ClientHello body
            0x03, 0x03, // TLS version
            0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, // Random (partial)
            0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10,
            0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18,
            0x19, 0x1A, 0x1B, 0x1C, 0x1D, 0x1E, 0x1F, 0x20,
            0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28,
            0x29, 0x2A, 0x2B, 0x2C, 0x2D
        )

        val sni = TlsSniParser.extractSni(fragment1)
        // Should not crash, but may not extract SNI from incomplete data
        assertNotNull("Should not crash on fragmented data", sni)
    }

    // ── Test 8: Multiple TLS records in one packet ─────────────────────────────

    @Test
    fun `test multiple TLS records in one packet`() = kotlinx.coroutines.runBlocking {
        // Create a packet with a ClientHello followed by another TLS record
        val clientHello = createTls12ClientHello("example.com")
        val secondRecord = byteArrayOf(
            0x14, // Content type: ChangeCipherSpec
            0x03, 0x03, // TLS 1.2
            0x00, 0x01, // Length: 1 byte
            0x01 // CCS message
        )
        val combined = clientHello + secondRecord

        val sni = TlsSniParser.extractSni(combined)
        assertTrue("SNI should be extracted from first record", sni.isValid)
        assertEquals("SNI should be example.com", "example.com", sni.serverName)
    }

    // ── Test 9: TLS record + next protocol data ────────────────────────────────

    @Test
    fun `test TLS record followed by application data`() = kotlinx.coroutines.runBlocking {
        // Create a packet with a ClientHello followed by HTTP/2 data
        val clientHello = createTls12ClientHello("example.com")
        val appData = byteArrayOf(
            0x17, // Content type: Application Data
            0x03, 0x03, // TLS 1.2
            0x00, 0x05, // Length: 5 bytes
            0x01, 0x02, 0x03, 0x04, 0x05 // Application data
        )
        val combined = clientHello + appData

        val sni = TlsSniParser.extractSni(combined)
        assertTrue("SNI should be extracted from first record", sni.isValid)
        assertEquals("SNI should be example.com", "example.com", sni.serverName)
    }

    // ── Test 10: SNI with no server name extension ─────────────────────────────

    @Test
    fun `test ClientHello without SNI extension`() = kotlinx.coroutines.runBlocking {
        val clientHello = createClientHelloWithoutSni()
        val sni = TlsSniParser.extractSni(clientHello)

        assertFalse("SNI should not be valid when extension is missing", sni.isValid)
        assertFalse("ECH should not be detected", sni.isEchDetected)
    }

    // ── Test 11: SNI with empty server name ────────────────────────────────────

    @Test
    fun `test ClientHello with empty SNI`() = kotlinx.coroutines.runBlocking {
        val clientHello = createClientHelloWithEmptySni()
        val sni = TlsSniParser.extractSni(clientHello)

        assertFalse("SNI should not be valid with empty name", sni.isValid)
    }

    // ── Test 12: TLS 1.2 session resumption ────────────────────────────────────

    @Test
    fun `test TLS 1_2 session resumption`() = kotlinx.coroutines.runBlocking {
        // Session resumption uses a shorter ClientHello
        val clientHello = createTls12SessionResumption("example.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("SNI should be valid for session resumption", sni.isValid)
        assertEquals("SNI should be example.com", "example.com", sni.serverName)
    }

    // ── Test 13: TLS 1.3 with supported_versions extension ─────────────────────

    @Test
    fun `test TLS 1_3 with supported versions extension`() = kotlinx.coroutines.runBlocking {
        val clientHello = createTls13ClientHello("example.com")
        val sni = TlsSniParser.extractSni(clientHello)

        assertTrue("SNI should be valid", sni.isValid)
        assertEquals("TLS version should be 1.3", "1.3", sni.tlsVersion)
    }

    // ── Helper Methods ─────────────────────────────────────────────────────────

    /**
     * Create a minimal TLS 1.2 ClientHello with SNI extension.
     *
     * Structure:
     * - TLS Record: ContentType(1) + Version(2) + Length(2)
     * - Handshake: Type(1) + Length(3)
     * - ClientHello: Version(2) + Random(32) + SessionID(1+0) + CipherSuites(2+2) + Compression(1+1) + Extensions(2+...)
     *   - SNI Extension: Type(2) + Length(2) + ServerNameList(2) + ServerName(2+1+domainLen+domain)
     */
    private fun createTls12ClientHello(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val sniExtension = buildSniExtension(domainBytes)
        val extensions = sniExtension

        // ClientHello body (without extensions)
        val clientHelloBody = buildClientHelloBody(
            tlsVersion = 0x0303, // TLS 1.2
            extensions = extensions
        )

        // Handshake header
        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01, // Handshake type: ClientHello
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody

        // TLS record
        val recordLength = handshake.size
        return byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x01, // TLS 1.0 (record layer)
            (recordLength shr 8).toByte(),
            recordLength.toByte()
        ) + handshake
    }

    /**
     * Create a minimal TLS 1.3 ClientHello with SNI extension.
     */
    private fun createTls13ClientHello(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val sniExtension = buildSniExtension(domainBytes)

        // Add supported_versions extension for TLS 1.3
        val supportedVersions = byteArrayOf(
            0x00, 0x2B, // Type: supported_versions
            0x00, 0x03, // Length: 3
            0x02, // Length of versions list
            0x03, 0x04 // TLS 1.3
        )

        val extensions = sniExtension + supportedVersions

        // ClientHello body
        val clientHelloBody = buildClientHelloBody(
            tlsVersion = 0x0303, // TLS 1.2 (legacy version)
            extensions = extensions
        )

        // Handshake header
        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01, // Handshake type: ClientHello
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody

        // TLS record
        val recordLength = handshake.size
        return byteArrayOf(
            0x16, // Content type: Handshake
            0x03, 0x01, // TLS 1.0 (record layer)
            (recordLength shr 8).toByte(),
            recordLength.toByte()
        ) + handshake
    }

    /**
     * Create a ClientHello with ECH extension.
     */
    private fun createEchClientHello(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val sniExtension = buildSniExtension(domainBytes)

        // Add ECH extension (type 0xFE0D or 0x0024 for encrypted_client_hello)
        val echExtension = byteArrayOf(
            0xFE.toByte(), 0x0D, // Type: ECH (encrypted_client_hello)
            0x00, 0x05, // Length: 5
            0x00, 0x03, // ECH inner length
            0x01, 0x02, 0x03 // Inner data
        )

        val extensions = sniExtension + echExtension

        val clientHelloBody = buildClientHelloBody(
            tlsVersion = 0x0303,
            extensions = extensions
        )

        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01,
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody

        val recordLength = handshake.size
        return byteArrayOf(
            0x16,
            0x03, 0x01,
            (recordLength shr 8).toByte(),
            recordLength.toByte()
        ) + handshake
    }

    /**
     * Create a ClientHello with ECH inner SNI (ECH with inner plaintext SNI).
     */
    private fun createEchWithInnerSniClientHello(): ByteArray {
        val domainBytes = "example.com".toByteArray()
        val sniExtension = buildSniExtension(domainBytes)

        // Add ECH extension with inner SNI
        val echExtension = byteArrayOf(
            0xFE.toByte(), 0x0D, // Type: ECH
            0x00, 0x0B, // Length: 11
            0x00, 0x09, // ECH inner length
            // Inner SNI extension
            0x00, 0x00, // Type: server_name
            0x00, 0x05, // Length: 5
            0x00, 0x03, // Server name list length
            0x00, // Name type: host_name
            0x00, 0x02, // Name length: 2
            0x69, 0x64 // "id" (inner SNI)
        )

        val extensions = sniExtension + echExtension

        val clientHelloBody = buildClientHelloBody(
            tlsVersion = 0x0303,
            extensions = extensions
        )

        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01,
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody

        val recordLength = handshake.size
        return byteArrayOf(
            0x16,
            0x03, 0x01,
            (recordLength shr 8).toByte(),
            recordLength.toByte()
        ) + handshake
    }

    /**
     * Create a ClientHello without SNI extension.
     */
    private fun createClientHelloWithoutSni(): ByteArray {
        val clientHelloBody = buildClientHelloBody(
            tlsVersion = 0x0303,
            extensions = ByteArray(0) // No extensions
        )

        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01,
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody

        val recordLength = handshake.size
        return byteArrayOf(
            0x16,
            0x03, 0x01,
            (recordLength shr 8).toByte(),
            recordLength.toByte()
        ) + handshake
    }

    /**
     * Create a ClientHello with empty SNI.
     */
    private fun createClientHelloWithEmptySni(): ByteArray {
        // SNI extension with empty server name
        val sniExtension = byteArrayOf(
            0x00, 0x00, // Type: server_name
            0x00, 0x05, // Length: 5
            0x00, 0x03, // Server name list length: 3
            0x00, // Name type: host_name
            0x00, 0x00, // Name length: 0 (empty)
            // No name data
        )

        val clientHelloBody = buildClientHelloBody(
            tlsVersion = 0x0303,
            extensions = sniExtension
        )

        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01,
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody

        val recordLength = handshake.size
        return byteArrayOf(
            0x16,
            0x03, 0x01,
            (recordLength shr 8).toByte(),
            recordLength.toByte()
        ) + handshake
    }

    /**
     * Create a TLS 1.2 session resumption ClientHello.
     */
    private fun createTls12SessionResumption(domain: String): ByteArray {
        val domainBytes = domain.toByteArray()
        val sniExtension = buildSniExtension(domainBytes)

        // Session ticket extension
        val sessionTicket = byteArrayOf(
            0x00, 0x23, // Type: session_ticket
            0x00, 0x00 // Length: 0 (empty ticket)
        )

        val extensions = sniExtension + sessionTicket

        val clientHelloBody = buildClientHelloBody(
            tlsVersion = 0x0303,
            extensions = extensions,
            sessionId = byteArrayOf(0x01, 0x02, 0x03, 0x04) // Non-empty session ID
        )

        val handshakeLength = clientHelloBody.size
        val handshake = byteArrayOf(
            0x01,
            (handshakeLength shr 16).toByte(),
            (handshakeLength shr 8).toByte(),
            handshakeLength.toByte()
        ) + clientHelloBody

        val recordLength = handshake.size
        return byteArrayOf(
            0x16,
            0x03, 0x01,
            (recordLength shr 8).toByte(),
            recordLength.toByte()
        ) + handshake
    }

    /**
     * Build the SNI extension bytes.
     */
    private fun buildSniExtension(domainBytes: ByteArray): ByteArray {
        val serverNameListLength = 1 + 2 + domainBytes.size // type + nameLen + name
        val extensionLength = 2 + serverNameListLength // listLen + list

        return byteArrayOf(
            0x00, 0x00, // Type: server_name (0x0000)
            (extensionLength shr 8).toByte(),
            extensionLength.toByte(),
            (serverNameListLength shr 8).toByte(),
            serverNameListLength.toByte(),
            0x00, // Name type: host_name
            (domainBytes.size shr 8).toByte(),
            domainBytes.size.toByte()
        ) + domainBytes
    }

    /**
     * Build the ClientHello body.
     */
    private fun buildClientHelloBody(
        tlsVersion: Int,
        extensions: ByteArray,
        sessionId: ByteArray = ByteArray(0)
    ): ByteArray {
        val random = ByteArray(32) { it.toByte() }
        val cipherSuites = byteArrayOf(
            0x00, 0x02, // Length: 2
            0x00, 0x2F // TLS_RSA_WITH_AES_128_CBC_SHA
        )
        val compression = byteArrayOf(
            0x01, // Length: 1
            0x00 // Null compression
        )

        val extensionsLength = extensions.size

        return byteArrayOf(
            (tlsVersion shr 8).toByte(),
            tlsVersion.toByte()
        ) + random +
                sessionId.size.toByte() + sessionId +
                cipherSuites +
                compression +
                (extensionsLength shr 8).toByte() +
                extensionsLength.toByte() +
                extensions
    }
}
