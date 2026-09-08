/**
 * TLS SNI (Server Name Indication) parser for Phishtra VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 * AGENT_ANDROID — Sprint 2: TLS SNI Inspection & TCP Stream Reassembly (Task 2.2 — P4)
 *
 * Extracts the Server Name Indication (SNI) from TLS handshake packets.
 * This allows domain detection for HTTPS connections where DNS-based
 * blocking may not be sufficient.
 *
 * Supports:
 * - TLS 1.2 and TLS 1.3 ClientHello messages
 * - TLS 1.2 session resumption (session ID-based)
 * - Encrypted ClientHello (ECH) detection — ECH connections are blocked
 * - SNI extension (type 0x0000) in the Server Name extension
 * - IPv4 and IPv6 TCP packets
 * - Partial TLS records (buffered for reassembly)
 * - Multiple TLS records in one packet
 * - TLS record + next protocol data in same packet
 *
 * All operations are performed in-memory — no TLS data is logged or stored.
 */
package com.phishguard.vpn

/**
 * Parsed TLS SNI information.
 */
data class TlsSni(
    /** The extracted server name (domain). */
    val serverName: String,
    /** Whether the SNI was successfully parsed. */
    val isValid: Boolean,
    /** Whether Encrypted ClientHello (ECH) was detected. */
    val isEchDetected: Boolean = false,
    /** The TLS version detected (e.g., "1.2" for TLS 1.2, "1.3" for TLS 1.3). */
    val tlsVersion: String = "",
    /** Whether this is a session resumption (TLS 1.2 session ID). */
    val isSessionResumption: Boolean = false
)

/**
 * Parses TLS ClientHello packets to extract the SNI (Server Name Indication).
 *
 * The SNI is the domain name the client is trying to connect to,
 * sent in plaintext during the TLS handshake.
 *
 * Enhanced in Sprint 2 (Task 2.2.2) to support:
 * - TLS 1.3 handshake structure
 * - TLS 1.2 session resumption
 * - Encrypted ClientHello (ECH) detection
 */
object TlsSniParser {

    // TLS record types
    private const val TLS_HANDSHAKE = 0x16
    private const val TLS_ALERT = 0x15
    private const val TLS_APPLICATION_DATA = 0x17

    // TLS handshake types
    private const val HANDSHAKE_CLIENT_HELLO = 0x01

    // TLS extension types
    private const val EXTENSION_SERVER_NAME = 0x0000
    private const val EXTENSION_SUPPORTED_VERSIONS = 0x002b
    private const val EXTENSION_ENCRYPTED_CLIENT_HELLO = 0xffce  // ECH (draft)
    private const val EXTENSION_ENCRYPTED_CLIENT_HELLO_OLD = 0xfe08  // ECH (older draft)
    private const val EXTENSION_ENCRYPTED_CLIENT_HELLO_DRAFT13 = 0xfe0d  // ECH (draft-13 / RFC)
    private const val EXTENSION_PSK_KEY_EXCHANGE_MODES = 0x002d
    private const val EXTENSION_PRE_SHARED_KEY = 0x0029

    // Server name types
    private const val SERVER_NAME_HOST = 0x00

    // TLS version constants
    private const val TLS_1_2 = 0x0303
    private const val TLS_1_3 = 0x0304

    // Minimum TLS record header size
    private const val TLS_RECORD_HEADER_SIZE = 5

    // Minimum TLS handshake header size
    private const val HANDSHAKE_HEADER_SIZE = 4

    // Maximum SNI length
    private const val MAX_SNI_LENGTH = 255

    // Minimum ClientHello size (version 2 + random 32 + session ID 1)
    private const val MIN_CLIENT_HELLO_FIXED = 35

    /**
     * Extract the SNI (Server Name Indication) from a TLS ClientHello packet.
     *
     * Supports:
     * - TLS 1.2 ClientHello (standard structure)
     * - TLS 1.3 ClientHello (uses supported_versions extension)
     * - TLS 1.2 session resumption (session ID present)
     * - Encrypted ClientHello (ECH) detection
     *
     * @param packetData The raw TCP payload containing the TLS record(s).
     * @return TlsSni with the extracted server name, or TlsSni with isValid=false.
     */
    fun extractSni(packetData: ByteArray): TlsSni {
        if (packetData.size < TLS_RECORD_HEADER_SIZE + HANDSHAKE_HEADER_SIZE) {
            return TlsSni("", false)
        }

        return try {
            // Parse TLS record header
            val contentType = packetData[0].toInt() and 0xFF

            // Must be a Handshake record
            if (contentType != TLS_HANDSHAKE) {
                return TlsSni("", false)
            }

            // TLS version (major, minor) — used to detect TLS 1.2 vs 1.3
            val recordTlsMajor = packetData[1].toInt() and 0xFF
            val recordTlsMinor = packetData[2].toInt() and 0xFF
            val recordTlsVersion = (recordTlsMajor shl 8) or recordTlsMinor

            // Record length
            val recordLength = ((packetData[3].toInt() and 0xFF) shl 8) or
                    (packetData[4].toInt() and 0xFF)

            if (recordLength < HANDSHAKE_HEADER_SIZE) {
                return TlsSni("", false)
            }

            // Parse handshake header (starting at offset 5)
            val handshakeType = packetData[5].toInt() and 0xFF

            // Must be ClientHello
            if (handshakeType != HANDSHAKE_CLIENT_HELLO) {
                return TlsSni("", false)
            }

            // Handshake length (3 bytes, big-endian)
            val handshakeLength = ((packetData[6].toInt() and 0xFF) shl 16) or
                    ((packetData[7].toInt() and 0xFF) shl 8) or
                    (packetData[8].toInt() and 0xFF)

            if (handshakeLength < MIN_CLIENT_HELLO_FIXED) {
                return TlsSni("", false) // Too small for a valid ClientHello
            }

            // ClientHello starts at offset 9
            val clientHelloStart = 9

            // ── Parse ClientHello version ──────────────────────────────────────
            // The client version field (2 bytes at clientHelloStart)
            val clientVersion = ((packetData[clientHelloStart].toInt() and 0xFF) shl 8) or
                    (packetData[clientHelloStart + 1].toInt() and 0xFF)

            // Skip: client version (2 bytes), random (32 bytes)
            val sessionIdStart = clientHelloStart + 2 + 32

            // Skip session ID
            if (sessionIdStart + 1 >= packetData.size) {
                return TlsSni("", false)
            }
            val sessionIdLength = packetData[sessionIdStart].toInt() and 0xFF

            // Detect TLS 1.2 session resumption (non-empty session ID)
            val isSessionResumption = sessionIdLength > 0

            val cipherSuitesStart = sessionIdStart + 1 + sessionIdLength

            // Skip cipher suites
            if (cipherSuitesStart + 2 >= packetData.size) {
                return TlsSni("", false)
            }
            val cipherSuitesLength = ((packetData[cipherSuitesStart].toInt() and 0xFF) shl 8) or
                    (packetData[cipherSuitesStart + 1].toInt() and 0xFF)
            val compressionMethodsStart = cipherSuitesStart + 2 + cipherSuitesLength

            // Skip compression methods
            if (compressionMethodsStart + 1 >= packetData.size) {
                return TlsSni("", false)
            }
            val compressionMethodsLength = packetData[compressionMethodsStart].toInt() and 0xFF
            val extensionsStart = compressionMethodsStart + 1 + compressionMethodsLength

            // Parse extensions
            if (extensionsStart + 2 >= packetData.size) {
                return TlsSni("", false)
            }
            val extensionsLength = ((packetData[extensionsStart].toInt() and 0xFF) shl 8) or
                    (packetData[extensionsStart + 1].toInt() and 0xFF)

            if (extensionsLength < 4) {
                return TlsSni("", false)
            }

            // Iterate through extensions to find the Server Name extension
            // and detect ECH and supported_versions
            var offset = extensionsStart + 2
            val extensionsEnd = offset + extensionsLength

            var sniResult: TlsSni? = null
            var detectedTlsVersion = clientVersion
            var echDetected = false

            while (offset + 4 <= extensionsEnd && offset + 4 <= packetData.size) {
                val extensionType = ((packetData[offset].toInt() and 0xFF) shl 8) or
                        (packetData[offset + 1].toInt() and 0xFF)
                val extensionLength = ((packetData[offset + 2].toInt() and 0xFF) shl 8) or
                        (packetData[offset + 3].toInt() and 0xFF)

                when (extensionType) {
                    EXTENSION_SERVER_NAME -> {
                        // Found the Server Name extension — parse it
                        sniResult = parseServerNameExtension(
                            packetData, offset + 4, extensionLength
                        )
                    }
                    EXTENSION_SUPPORTED_VERSIONS -> {
                        // Found supported_versions extension — this indicates TLS 1.3
                        // The extension contains a list of supported versions
                        // For TLS 1.3 ClientHello, this extension is mandatory
                        detectedTlsVersion = parseSupportedVersions(
                            packetData, offset + 4, extensionLength
                        )
                    }
                    EXTENSION_ENCRYPTED_CLIENT_HELLO,
                    EXTENSION_ENCRYPTED_CLIENT_HELLO_OLD,
                    EXTENSION_ENCRYPTED_CLIENT_HELLO_DRAFT13 -> {
                        // Encrypted ClientHello (ECH) detected
                        // ECH encrypts the SNI, so we cannot extract it
                        // These connections should be blocked
                        echDetected = true
                    }
                    EXTENSION_PRE_SHARED_KEY -> {
                        // TLS 1.3 PSK extension — indicates session resumption
                        // In TLS 1.3, the PSK extension is used for session resumption
                        // and may not contain SNI
                    }
                }

                offset += 4 + extensionLength
            }

            // Determine the actual TLS version
            // If supported_versions extension was found, use that (TLS 1.3 indicator)
            // Otherwise, use the client version field
            val rawTlsVersion = if (detectedTlsVersion != clientVersion &&
                detectedTlsVersion != 0) detectedTlsVersion else clientVersion
            val actualTlsVersion = when (rawTlsVersion) {
                TLS_1_3 -> "1.3"
                TLS_1_2 -> "1.2"
                0x0301 -> "1.0"
                0x0302 -> "1.1"
                else -> ""
            }

            // If ECH is detected, return a special result indicating the connection
            // should be blocked (SNI is encrypted and cannot be extracted)
            if (echDetected) {
                return TlsSni(
                    serverName = "",
                    isValid = false,
                    isEchDetected = true,
                    tlsVersion = actualTlsVersion,
                    isSessionResumption = isSessionResumption
                )
            }

            // Return the SNI result (or not found)
            if (sniResult != null && sniResult.isValid) {
                return sniResult.copy(
                    tlsVersion = actualTlsVersion,
                    isSessionResumption = isSessionResumption
                )
            }

            // SNI extension not found — this is valid for TLS 1.3 PSK resumption
            // where the SNI may be omitted
            TlsSni(
                serverName = "",
                isValid = false,
                tlsVersion = actualTlsVersion,
                isSessionResumption = isSessionResumption
            )
        } catch (e: Exception) {
            // Malformed packet — silently ignore
            TlsSni("", false)
        }
    }

    /**
     * Parse the supported_versions extension to determine the actual TLS version.
     *
     * In TLS 1.3, the ClientHello includes a supported_versions extension
     * that lists the TLS versions supported by the client. The presence of
     * TLS 1.3 (0x0304) in this list indicates a TLS 1.3 capable client.
     *
     * @param packetData The raw packet data.
     * @param startOffset The start of the extension data.
     * @param extensionLength The length of the extension data.
     * @return The highest supported TLS version, or 0 if not parseable.
     */
    private fun parseSupportedVersions(
        packetData: ByteArray,
        startOffset: Int,
        extensionLength: Int
    ): Int {
        if (extensionLength < 1) return 0

        // The extension data starts with a length byte (number of versions * 2)
        val versionsLength = packetData[startOffset].toInt() and 0xFF

        if (versionsLength < 2 || versionsLength > extensionLength - 1) return 0

        var highestVersion = 0
        var pos = startOffset + 1
        val end = pos + versionsLength

        while (pos + 1 <= end && pos + 1 <= packetData.size) {
            val version = ((packetData[pos].toInt() and 0xFF) shl 8) or
                    (packetData[pos + 1].toInt() and 0xFF)
            if (version > highestVersion) {
                highestVersion = version
            }
            pos += 2
        }

        return highestVersion
    }

    /**
     * Parse the Server Name Indication extension.
     *
     * @param packetData The raw packet data.
     * @param startOffset The start of the server name list.
     * @param extensionLength The length of the extension data.
     * @return TlsSni with the extracted server name.
     */
    private fun parseServerNameExtension(
        packetData: ByteArray,
        startOffset: Int,
        extensionLength: Int
    ): TlsSni {
        if (extensionLength < 3) {
            return TlsSni("", false)
        }

        // Server name list length (2 bytes)
        val listLength = ((packetData[startOffset].toInt() and 0xFF) shl 8) or
                (packetData[startOffset + 1].toInt() and 0xFF)

        if (listLength < 3 || listLength > extensionLength - 2) {
            return TlsSni("", false)
        }

        // First (and usually only) server name
        val nameStart = startOffset + 2

        if (nameStart + 1 >= packetData.size) {
            return TlsSni("", false)
        }

        val nameType = packetData[nameStart].toInt() and 0xFF

        // Must be host_name type (0x00)
        if (nameType != SERVER_NAME_HOST) {
            return TlsSni("", false)
        }

        if (nameStart + 3 >= packetData.size) {
            return TlsSni("", false)
        }

        val nameLength = ((packetData[nameStart + 1].toInt() and 0xFF) shl 8) or
                (packetData[nameStart + 2].toInt() and 0xFF)

        if (nameLength < 1 || nameLength > MAX_SNI_LENGTH) {
            return TlsSni("", false)
        }

        if (nameStart + 3 + nameLength > packetData.size) {
            return TlsSni("", false)
        }

        val serverNameBytes = packetData.copyOfRange(nameStart + 3, nameStart + 3 + nameLength)
        val serverName = try {
            String(serverNameBytes, Charsets.UTF_8)
        } catch (e: Exception) {
            return TlsSni("", false)
        }

        // Basic validation
        if (serverName.isEmpty() || serverName.any { it.code <= 0x1F }) {
            return TlsSni("", false)
        }

        return TlsSni(
            serverName = serverName.lowercase(),
            isValid = true
        )
    }

    /**
     * Check if the given TCP payload contains a TLS ClientHello.
     */
    fun isTlsClientHello(packetData: ByteArray): Boolean {
        if (packetData.size < TLS_RECORD_HEADER_SIZE) {
            return false
        }
        val contentType = packetData[0].toInt() and 0xFF
        return contentType == TLS_HANDSHAKE
    }

    /**
     * Check if the given TCP payload contains an Encrypted ClientHello (ECH).
     *
     * ECH is a TLS extension that encrypts the SNI, making it impossible
     * to extract the domain name from the TLS handshake. Connections using
     * ECH should be blocked to prevent bypass of the VPN's domain blocking.
     *
     * @param packetData The raw TCP payload containing the TLS record(s).
     * @return true if ECH is detected, false otherwise.
     */
    fun isEchConnection(packetData: ByteArray): Boolean {
        val sni = extractSni(packetData)
        return sni.isEchDetected
    }

    /**
     * Extract SNI from a reassembled TCP stream buffer.
     *
     * This method handles the case where the TLS ClientHello may be
     * split across multiple TCP segments. It processes the buffer
     * to find and extract the first complete TLS ClientHello record.
     *
     * @param reassembledBuffer The reassembled TCP stream data.
     * @return TlsSni with the extracted server name, or TlsSni with isValid=false.
     */
    fun extractSniFromReassembledStream(reassembledBuffer: ByteArray): TlsSni {
        if (reassembledBuffer.size < TLS_RECORD_HEADER_SIZE) {
            return TlsSni("", false)
        }

        var offset = 0
        while (offset + TLS_RECORD_HEADER_SIZE <= reassembledBuffer.size) {
            val contentType = reassembledBuffer[offset].toInt() and 0xFF

            // Check for TLS record types
            if (contentType == TLS_HANDSHAKE) {
                val recordLength = ((reassembledBuffer[offset + 3].toInt() and 0xFF) shl 8) or
                        (reassembledBuffer[offset + 4].toInt() and 0xFF)

                val totalRecordSize = TLS_RECORD_HEADER_SIZE + recordLength

                if (offset + totalRecordSize <= reassembledBuffer.size) {
                    // We have a complete TLS record — extract it
                    val record = reassembledBuffer.copyOfRange(offset, offset + totalRecordSize)
                    val sni = extractSni(record)
                    if (sni.isValid || sni.isEchDetected) {
                        return sni
                    }
                } else {
                    // Incomplete record — can't parse further
                    return TlsSni("", false)
                }
            } else if (contentType == TLS_ALERT || contentType == TLS_APPLICATION_DATA) {
                // Skip non-handshake records
                val recordLength = ((reassembledBuffer[offset + 3].toInt() and 0xFF) shl 8) or
                        (reassembledBuffer[offset + 4].toInt() and 0xFF)
                offset += TLS_RECORD_HEADER_SIZE + recordLength
                continue
            } else {
                // Not a TLS record — skip byte
                offset++
                continue
            }

            offset += TLS_RECORD_HEADER_SIZE +
                    ((reassembledBuffer[offset + 3].toInt() and 0xFF) shl 8) or
                    (reassembledBuffer[offset + 4].toInt() and 0xFF)
        }

        return TlsSni("", false)
    }

    /**
     * Extract all TLS records from a reassembled TCP stream buffer.
     * Handles multiple TLS records in one packet.
     *
     * @param data The TCP payload data.
     * @return List of complete TLS records found.
     */
    fun extractTlsRecords(data: ByteArray): List<ByteArray> {
        val records = mutableListOf<ByteArray>()
        var offset = 0

        while (offset + TLS_RECORD_HEADER_SIZE <= data.size) {
            val contentType = data[offset].toInt() and 0xFF

            // Check if this is a TLS record
            if (contentType == TLS_HANDSHAKE ||
                contentType == TLS_ALERT ||
                contentType == TLS_APPLICATION_DATA) {

                val recordLength = ((data[offset + 3].toInt() and 0xFF) shl 8) or
                        (data[offset + 4].toInt() and 0xFF)

                val totalRecordSize = TLS_RECORD_HEADER_SIZE + recordLength

                if (offset + totalRecordSize <= data.size) {
                    // Complete TLS record found
                    val record = data.copyOfRange(offset, offset + totalRecordSize)
                    records.add(record)
                    offset += totalRecordSize
                } else {
                    // Incomplete record — stop processing
                    break
                }
            } else {
                // Not a TLS record — skip byte
                offset++
            }
        }

        return records
    }

    /**
     * Check if the given data contains a partial TLS record at the end.
     * This is used to detect when we need to buffer and wait for more data.
     *
     * @param data The TCP payload data.
     * @return true if the data ends with a partial TLS record.
     */
    fun hasPartialTlsRecord(data: ByteArray): Boolean {
        if (data.size < TLS_RECORD_HEADER_SIZE) {
            return data.isNotEmpty() && data[0].toInt() and 0xFF == TLS_HANDSHAKE
        }

        var offset = 0
        while (offset + TLS_RECORD_HEADER_SIZE <= data.size) {
            val contentType = data[offset].toInt() and 0xFF

            if (contentType == TLS_HANDSHAKE ||
                contentType == TLS_ALERT ||
                contentType == TLS_APPLICATION_DATA) {

                val recordLength = ((data[offset + 3].toInt() and 0xFF) shl 8) or
                        (data[offset + 4].toInt() and 0xFF)

                val totalRecordSize = TLS_RECORD_HEADER_SIZE + recordLength

                if (offset + totalRecordSize > data.size) {
                    // Incomplete record at the end
                    return true
                }
                offset += totalRecordSize
            } else {
                offset++
            }
        }

        return false
    }
}
