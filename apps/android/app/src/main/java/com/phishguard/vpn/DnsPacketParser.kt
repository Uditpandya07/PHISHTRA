/**
 * DNS packet parser for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 *
 * Parses DNS query packets to extract requested domain names,
 * and generates DNS response packets for blocking (NXDOMAIN).
 *
 * Supports:
 * - Standard DNS queries (UDP port 53)
 * - IPv4 (A) and IPv6 (AAAA) record types
 * - EDNS0 extensions (passthrough)
 * - Compressed domain names
 */
package com.phishguard.vpn

import java.net.InetAddress
import java.nio.ByteBuffer

/**
 * Parsed DNS query information.
 */
data class DnsQuery(
    /** The transaction ID for matching request/response. */
    val transactionId: Int,
    /** The queried domain name (e.g., "example.com"). */
    val domainName: String,
    /** The query type (1=A, 28=AAAA, etc.). */
    val queryType: Int,
    /** The query class (usually 1 = IN). */
    val queryClass: Int,
    /** Whether this is a standard query (not a response). */
    val isStandardQuery: Boolean,
    /** The raw DNS query ID for response matching. */
    val queryId: Int
)

/**
 * Parses DNS query packets and generates DNS response packets.
 *
 * All operations are performed in-memory — no DNS data is logged or stored.
 */
object DnsPacketParser {

    // DNS record types
    const val TYPE_A = 1
    const val TYPE_AAAA = 28
    const val TYPE_CNAME = 5
    const val TYPE_MX = 15
    const val TYPE_TXT = 16
    const val TYPE_NS = 2
    const val TYPE_SOA = 6
    const val TYPE_SRV = 33

    // DNS class
    const val CLASS_IN = 1

    // DNS response codes
    const val RCODE_NOERROR = 0
    const val RCODE_NXDOMAIN = 3
    const val RCODE_SERVFAIL = 2

    // DNS header flags
    private const val FLAG_QR_RESPONSE = 0x8000.toShort()
    private const val FLAG_OPCODE_STANDARD = 0x0000
    private const val FLAG_AA = 0x0400.toShort() // Authoritative Answer
    private const val FLAG_RA = 0x0080.toShort() // Recursion Available

    // Maximum DNS label length
    private const val MAX_LABEL_LENGTH = 63

    // Maximum domain name length
    private const val MAX_DOMAIN_LENGTH = 255

    // DNS header size
    private const val DNS_HEADER_SIZE = 12

    /**
     * Parse a DNS query packet from raw UDP data.
     *
     * @param packetData The raw UDP packet data (excluding UDP header).
     * @return Parsed DnsQuery, or null if the packet is not a valid DNS query.
     */
    fun parseQuery(packetData: ByteArray): DnsQuery? {
        if (packetData.size < DNS_HEADER_SIZE) {
            return null
        }

        return try {
            val buffer = ByteBuffer.wrap(packetData)

            // Parse DNS header
            val transactionId = buffer.getShort().toInt() and 0xFFFF
            val flags = buffer.getShort().toInt() and 0xFFFF

            // Check if this is a standard query (QR bit must be 0 for query)
            val isQuery = (flags and 0x8000) == 0
            if (!isQuery) {
                return null // This is a response, not a query
            }

            // Check opcode (should be standard query = 0)
            val opcode = (flags shr 11) and 0x0F
            if (opcode != 0) {
                return null // Not a standard query
            }

            val questionCount = buffer.getShort().toInt() and 0xFFFF
            val answerCount = buffer.getShort().toInt() and 0xFFFF
            val authorityCount = buffer.getShort().toInt() and 0xFFFF
            val additionalCount = buffer.getShort().toInt() and 0xFFFF

            // Must have at least one question
            if (questionCount < 1) {
                return null
            }

            // Parse the question section
            val domainName = parseDomainName(buffer, packetData) ?: return null
            if (domainName.isEmpty() || domainName.length > MAX_DOMAIN_LENGTH) {
                return null
            }

            // Check remaining buffer for query type and class
            if (buffer.remaining() < 4) {
                return null
            }

            val queryType = buffer.getShort().toInt() and 0xFFFF
            val queryClass = buffer.getShort().toInt() and 0xFFFF

            DnsQuery(
                transactionId = transactionId,
                domainName = domainName.lowercase(),
                queryType = queryType,
                queryClass = queryClass,
                isStandardQuery = true,
                queryId = transactionId
            )
        } catch (e: Exception) {
            // Malformed packet — silently ignore
            null
        }
    }

    /**
     * Generate a DNS response packet with NXDOMAIN (domain not found).
     * This causes the browser to show a "server not found" error.
     *
     * @param query The original DNS query.
     * @return ByteArray containing the DNS response packet.
     */
    fun generateNxdomainResponse(query: DnsQuery): ByteArray {
        return generateResponse(query, RCODE_NXDOMAIN, emptyList())
    }

    fun generateNxdomainResponse(queryPacket: ByteArray): ByteArray {
        val query = parseQuery(queryPacket) ?: return ByteArray(0)
        return generateNxdomainResponse(query)
    }

    /**
     * Generate a DNS response packet pointing to a loopback address.
     * This causes the connection to be redirected to localhost.
     *
     * @param query The original DNS query.
     * @return ByteArray containing the DNS response packet.
     */
    fun generateLoopbackResponse(query: DnsQuery): ByteArray {
        val loopbackIp = InetAddress.getByName("127.0.0.1")
        return generateResponse(query, RCODE_NOERROR, listOf(loopbackIp))
    }

    fun generateLoopbackResponse(queryPacket: ByteArray): ByteArray {
        val query = parseQuery(queryPacket) ?: return ByteArray(0)
        return generateLoopbackResponse(query)
    }

    /**
     * Generate a DNS response packet that forwards to a real DNS server response.
     *
     * @param query The original DNS query.
     * @param responseCode The DNS response code.
     * @param answerIps List of IP addresses for the answer section.
     * @return ByteArray containing the DNS response packet.
     */
    fun generateResponse(
        query: DnsQuery,
        responseCode: Int = RCODE_NOERROR,
        answerIps: List<InetAddress> = emptyList()
    ): ByteArray {
        // Calculate the size: header + question + answer records
        val domainNameBytes = encodeDomainName(query.domainName)
        val questionSize = domainNameBytes.size + 4 // type + class
        val answerSize = answerIps.sumOf { ip ->
            2 + 2 + 4 + 4 + 2 + // name (pointer) + type + class + TTL + data length
                    if (ip.address.size == 4) 4 else 16 // IPv4 or IPv6 address
        }

        val totalSize = DNS_HEADER_SIZE + questionSize + answerSize
        val buffer = ByteBuffer.allocate(totalSize)

        // DNS Header
        buffer.putShort(query.transactionId.toShort())

        // Flags: response + authoritative + recursion available + response code
        val flags = (FLAG_QR_RESPONSE.toInt() or FLAG_AA.toInt() or FLAG_RA.toInt() or responseCode)
        buffer.putShort(flags.toShort())

        // Question count: 1
        buffer.putShort(1.toShort())
        // Answer count
        buffer.putShort(answerIps.size.toShort())
        // Authority count: 0
        buffer.putShort(0.toShort())
        // Additional count: 0
        buffer.putShort(0.toShort())

        // Question section: copy the original question
        buffer.put(domainNameBytes)
        buffer.putShort(query.queryType.toShort())
        buffer.putShort(query.queryClass.toShort())

        // Answer section
        for (ip in answerIps) {
            // Name pointer (points to the question name)
            buffer.putShort(0xC00C.toShort()) // Pointer to offset 12 (start of question name)

            // Type
            buffer.putShort(if (ip.address.size == 4) TYPE_A.toShort() else TYPE_AAAA.toShort())

            // Class (IN)
            buffer.putShort(CLASS_IN.toShort())

            // TTL (300 seconds = 5 minutes)
            buffer.putInt(300)

            // Data length
            buffer.putShort(ip.address.size.toShort())

            // IP address
            buffer.put(ip.address)
        }

        return buffer.array()
    }

    /**
     * Generate a DNS response that forwards the query to a real DNS server.
     * This is used for allowed domains — the response is obtained from the
     * real DNS server and returned to the client.
     *
     * @param query The original DNS query.
     * @param realResponse The response from the real DNS server.
     * @return The real DNS response with the transaction ID from the query.
     */
    fun forwardResponse(query: DnsQuery, realResponse: ByteArray): ByteArray {
        if (realResponse.size < DNS_HEADER_SIZE) {
            return realResponse
        }

        // Replace the transaction ID with the original query's ID
        val response = realResponse.copyOf()
        response[0] = (query.transactionId shr 8).toByte()
        response[1] = (query.transactionId and 0xFF).toByte()

        return response
    }

    /**
     * Check if the given packet data is a DNS query.
     */
    fun isDnsQuery(packetData: ByteArray): Boolean {
        return parseQuery(packetData) != null
    }

    /**
     * Parse a domain name from the DNS packet starting at the current buffer position.
     * Supports DNS name compression (pointers).
     *
     * @param buffer The ByteBuffer positioned at the start of the domain name.
     * @param packetData The original packet data for resolving pointers.
     * @return The parsed domain name as a string, or null on failure.
     */
    private fun parseDomainName(buffer: ByteBuffer, packetData: ByteArray): String? {
        val labels = mutableListOf<String>()
        val visited = mutableSetOf<Int>()
        var currentPos = buffer.position()

        while (true) {
            if (currentPos >= packetData.size) {
                return null
            }

            val length = packetData[currentPos].toInt() and 0xFF

            // Check for compression pointer (top 2 bits are 11)
            if (length and 0xC0 == 0xC0) {
                if (currentPos + 1 >= packetData.size) {
                    return null
                }
                val pointer = ((length and 0x3F) shl 8) or (packetData[currentPos + 1].toInt() and 0xFF)

                // Detect loops in compression pointers
                if (pointer in visited) {
                    return null
                }
                visited.add(pointer)

                if (pointer >= packetData.size) {
                    return null
                }

                // If this is the first pointer, advance the buffer position past the pointer
                if (labels.isEmpty()) {
                    buffer.position(currentPos + 2)
                }

                currentPos = pointer
                continue
            }

            // End of domain name
            if (length == 0) {
                // If we haven't advanced the buffer past a pointer, advance it now
                if (labels.isEmpty()) {
                    buffer.position(currentPos + 1)
                }
                break
            }

            // Regular label
            if (length > MAX_LABEL_LENGTH) {
                return null
            }

            if (currentPos + 1 + length > packetData.size) {
                return null
            }

            val labelBytes = packetData.copyOfRange(currentPos + 1, currentPos + 1 + length)
            val label = try {
                String(labelBytes, Charsets.UTF_8)
            } catch (e: Exception) {
                return null
            }

            // Validate label characters (basic check)
            if (label.isEmpty() || label.any { it.code <= 0x1F }) {
                return null
            }

            labels.add(label)
            currentPos += 1 + length

            // If we haven't encountered a pointer yet, advance the buffer
            if (visited.isEmpty()) {
                buffer.position(currentPos)
            }
        }

        return if (labels.isEmpty()) null else labels.joinToString(".")
    }

    /**
     * Encode a domain name into DNS label format.
     *
     * @param domainName The domain name (e.g., "example.com").
     * @return ByteArray in DNS label format.
     */
    private fun encodeDomainName(domainName: String): ByteArray {
        val labels = domainName.split(".")
        val buffer = java.io.ByteArrayOutputStream()

        for (label in labels) {
            val labelBytes = label.toByteArray(Charsets.UTF_8)
            if (labelBytes.size > MAX_LABEL_LENGTH) {
                // Truncate if too long
                buffer.write(MAX_LABEL_LENGTH)
                buffer.write(labelBytes, 0, MAX_LABEL_LENGTH)
            } else {
                buffer.write(labelBytes.size)
                buffer.write(labelBytes)
            }
        }

        // Root label (terminator)
        buffer.write(0)

        return buffer.toByteArray()
    }
}
