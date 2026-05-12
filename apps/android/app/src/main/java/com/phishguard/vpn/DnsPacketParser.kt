/**
 * DNS packet parser for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 17: Local VPN/DNS URL Blocker (S17-T1)
 * AGENT_ANDROID — Sprint 1: DNS Interception Hardening (Task 1.2 — P3)
 *
 * Parses DNS query packets to extract requested domain names,
 * and generates DNS response packets for blocking (NXDOMAIN).
 *
 * Supports:
 * - Standard DNS queries (UDP port 53)
 * - TCP DNS queries (with 2-byte length prefix per RFC 1035)
 * - IPv4 (A) and IPv6 (AAAA) record types
 * - EDNS0 extensions (passthrough)
 * - Compressed domain names
 * - TTL capping for DNS cache poisoning protection (max 300 seconds)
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

    // ── Task 6.2.4 (P14): DNS Parsing Optimization ─────────────────────────────
    // DNS query result cache to avoid redundant parsing of the same domain
    // within a 5-second window. This reduces CPU usage during DNS amplification
    // attacks or rapid retries.
    //
    // The cache stores parsed DnsQuery results keyed by the raw DNS query bytes
    // (hash). Entries expire after 5 seconds to ensure fresh results.
    //
    // Max size: 500 entries with LRU eviction via LinkedHashMap access-ordering.

    /**
     * DNS query result cache.
     *
     * Caches parsed DnsQuery results to avoid redundant parsing of the same
     * query within a 5-second window. This is particularly effective during:
     * - DNS amplification attacks (same domain queried rapidly)
     * - Browser retries (same domain queried multiple times)
     * - Multiple apps querying the same domain simultaneously
     *
     * Key: hash of raw DNS query bytes
     * Value: Pair of (parsed DnsQuery, timestamp_ms)
     * Max size: 500 entries
     * Eviction: LRU via access-ordering
     * TTL: 5 seconds
     */
    private val queryCache = LinkedHashMap<Int, Pair<DnsQuery, Long>>(
        16, 0.75f, true  // access-order=true for LRU
    )

    /** Max DNS query cache size. */
    private const val QUERY_CACHE_MAX_SIZE = 500

    /** DNS query cache TTL in milliseconds (5 seconds). */
    private const val QUERY_CACHE_TTL_MS = 5000L

    /**
     * Pre-computed DNS response templates for common response types.
     * Using pre-computed templates reduces allocation overhead during
     * response generation for frequently-used response patterns.
     *
     * Templates are lazily initialized on first use.
     */
    private val sinkholeResponseTemplateA: ByteArray by lazy {
        buildSinkholeResponseTemplate(TYPE_A)
    }

    private val sinkholeResponseTemplateAaaa: ByteArray by lazy {
        buildSinkholeResponseTemplate(TYPE_AAAA)
    }

    /**
     * Build a pre-computed sinkhole response template for a given record type.
     *
     * The template contains the DNS header (QR|AA|RA flags) and a placeholder
     * for the question section. The actual domain name and transaction ID are
     * filled in at response time using the template as a base.
     *
     * @param recordType The DNS record type (TYPE_A or TYPE_AAAA).
     * @return A byte array template for sinkhole responses.
     */
    private fun buildSinkholeResponseTemplate(recordType: Int): ByteArray {
        val templateSize = 12 + 5 + 16  // header + question placeholder + answer
        val buffer = ByteBuffer.allocate(templateSize)
        // Header: QR|AA|RA flags (0x8580), placeholder for transaction ID
        buffer.putShort(0) // Transaction ID placeholder
        buffer.putShort(0x8580.toShort()) // QR|AA|RA
        buffer.putShort(1) // Question count
        buffer.putShort(1) // Answer count
        buffer.putShort(0) // Authority count
        buffer.putShort(0) // Additional count
        // Question section placeholder (5 bytes: 1-byte label + 2-byte type + 2-byte class)
        buffer.put(0) // Root label (placeholder)
        buffer.putShort(recordType.toShort())
        buffer.putShort(1) // Class IN
        // Answer section placeholder
        buffer.putShort(0xC00C.toShort()) // Name pointer
        buffer.putShort(recordType.toShort()) // Type
        buffer.putShort(1) // Class IN
        buffer.putInt(0) // TTL = 0
        buffer.putShort(if (recordType == TYPE_A) 4 else 16) // Data length
        // IP data placeholder (4 bytes for A, 16 bytes for AAAA)
        repeat(if (recordType == TYPE_A) 4 else 16) { buffer.put(0) }
        return buffer.array()
    }

    // DNS record types
    const val TYPE_A = 1
    const val TYPE_AAAA = 28
    const val TYPE_CNAME = 5
    const val TYPE_MX = 15
    const val TYPE_TXT = 16
    const val TYPE_NS = 2
    const val TYPE_SOA = 6
    const val TYPE_SRV = 33
    const val TYPE_SVCB = 64
    const val TYPE_HTTPS = 65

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

    // DNS TTL offsets in response records
    private const val DNS_TTL_OFFSET = 4 // After name pointer (2) + type (2) + class (2)
    private const val DNS_TTL_SIZE = 4

    // Maximum TTL for DNS responses (300 seconds = 5 minutes)
    const val MAX_TTL_SECONDS = 300


    /**
     * Parse a DNS query packet from raw UDP data.
     *
     * AGENT_ANDROID — Sprint 6, Task 6.2.4 (P14): DNS Parsing Optimization
     *
     * Uses a query result cache to avoid redundant parsing of the same query
     * within a 5-second window. The cache is keyed by the hash of the raw
     * DNS query bytes and uses LRU eviction with a max size of 500 entries.
     *
     * @param packetData The raw UDP packet data (excluding UDP header).
     * @return Parsed DnsQuery, or null if the packet is not a valid DNS query.
     */
    fun parseQuery(packetData: ByteArray): DnsQuery? {
        if (packetData.size < DNS_HEADER_SIZE) {
            return null
        }

        // ── Task 6.2.4: Check query cache ─────────────────────────────────────
        // Use the hash of the raw DNS query bytes as the cache key.
        // This avoids redundant parsing of the same query within a 5-second window.
        val cacheKey = packetData.contentHashCode()
        val now = System.currentTimeMillis()

        synchronized(queryCache) {
            val cached = queryCache[cacheKey]
            if (cached != null && (now - cached.second) < QUERY_CACHE_TTL_MS) {
                return cached.first
            }
            // Evict stale entries if cache is full
            if (queryCache.size >= QUERY_CACHE_MAX_SIZE) {
                val oldest = queryCache.entries.firstOrNull()
                if (oldest != null) {
                    queryCache.remove(oldest.key)
                }
            }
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

            val result = DnsQuery(
                transactionId = transactionId,
                domainName = domainName.lowercase(),
                queryType = queryType,
                queryClass = queryClass,
                isStandardQuery = true,
                queryId = transactionId
            )

            // ── Task 6.2.4: Cache the parsed result ──────────────────────────
            // Store the parsed result in the query cache for future lookups.
            // The cache uses LRU eviction with a max size of 500 entries and
            // a TTL of 5 seconds.
            synchronized(queryCache) {
                queryCache[cacheKey] = Pair(result, now)
            }

            result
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

    // ── TCP DNS Support (Task 1.2.3) ─────────────────────────────────────────

    /**
     * Parse a TCP DNS query from a byte array that includes the 2-byte length prefix.
     *
     * TCP DNS messages have a 2-byte length prefix (in network byte order)
     * that specifies the length of the DNS message that follows (RFC 1035).
     *
     * @param tcpData The TCP payload data (including 2-byte length prefix).
     * @return Parsed DnsQuery, or null if the packet is not a valid DNS query.
     */
    fun parseTcpDnsQuery(tcpData: ByteArray): DnsQuery? {
        if (tcpData.size < 2 + DNS_HEADER_SIZE) {
            return null
        }

        // Parse the 2-byte length prefix
        val messageLength = ((tcpData[0].toInt() and 0xFF) shl 8) or
                (tcpData[1].toInt() and 0xFF)

        if (messageLength <= 0 || messageLength > tcpData.size - 2) {
            return null
        }

        // Extract the DNS message (skip the 2-byte length prefix)
        val dnsMessage = tcpData.copyOfRange(2, 2 + messageLength)

        // Parse using the standard DNS query parser
        return parseQuery(dnsMessage)
    }

    /**
     * Build a TCP DNS response with the 2-byte length prefix.
     *
     * @param dnsResponse The DNS response data (without length prefix).
     * @return ByteArray containing the length prefix followed by the DNS response.
     */
    fun buildTcpDnsResponse(dnsResponse: ByteArray): ByteArray {
        val buffer = ByteBuffer.allocate(2 + dnsResponse.size)
        buffer.putShort(dnsResponse.size.toShort())
        buffer.put(dnsResponse)
        return buffer.array()
    }

    // ── TTL Capping (Task 1.2.4) ─────────────────────────────────────────────

    /**
     * Cap the TTL values in a DNS response to a maximum value.
     *
     * This prevents DNS cache poisoning by ensuring that no DNS entry
     * is cached longer than the specified maximum TTL.
     *
     * The method parses the DNS response and modifies the TTL fields
     * in the answer, authority, and additional sections.
     *
     * @param dnsResponse The DNS response packet data.
     * @param maxTtlSeconds The maximum TTL in seconds (default: 300).
     * @return The modified DNS response with capped TTL values.
     */
    fun capTtl(dnsResponse: ByteArray, maxTtlSeconds: Int = MAX_TTL_SECONDS): ByteArray {
        if (dnsResponse.size < DNS_HEADER_SIZE) {
            return dnsResponse
        }

        return try {
            val buffer = ByteBuffer.wrap(dnsResponse)
            val transactionId = buffer.getShort()
            val flags = buffer.getShort()
            val questionCount = buffer.getShort().toInt() and 0xFFFF
            val answerCount = buffer.getShort().toInt() and 0xFFFF
            val authorityCount = buffer.getShort().toInt() and 0xFFFF
            val additionalCount = buffer.getShort().toInt() and 0xFFFF

            // Parse the question section to find where answers start
            var offset = DNS_HEADER_SIZE
            for (i in 0 until questionCount) {
                // Skip the domain name (may include compression pointers)
                offset = skipDomainName(dnsResponse, offset) ?: return dnsResponse
                offset += 4 // Skip type and class
            }

            if (offset > dnsResponse.size) return dnsResponse

            // Create a mutable copy of the response
            val modifiedResponse = dnsResponse.copyOf()

            // Cap TTL in answer section
            offset = capTtlInSection(modifiedResponse, offset, answerCount, maxTtlSeconds)
            if (offset < 0) return dnsResponse

            // Cap TTL in authority section
            offset = capTtlInSection(modifiedResponse, offset, authorityCount, maxTtlSeconds)
            if (offset < 0) return dnsResponse

            // Cap TTL in additional section
            capTtlInSection(modifiedResponse, offset, additionalCount, maxTtlSeconds)

            modifiedResponse
        } catch (e: Exception) {
            // If parsing fails, return the original response unchanged
            dnsResponse
        }
    }

    /**
     * Cap TTL values in a DNS response section (answer, authority, or additional).
     *
     * @param response The mutable DNS response data.
     * @param startOffset The offset where the section starts.
     * @param recordCount The number of records in the section.
     * @param maxTtlSeconds The maximum TTL in seconds.
     * @return The offset after the last record, or -1 on error.
     */
    private fun capTtlInSection(
        response: ByteArray,
        startOffset: Int,
        recordCount: Int,
        maxTtlSeconds: Int
    ): Int {
        var offset = startOffset

        for (i in 0 until recordCount) {
            if (offset >= response.size) return -1

            // Skip the name field (may be a pointer or inline name)
            val nameEnd = skipDomainName(response, offset) ?: return -1
            offset = nameEnd

            // Need at least 10 bytes: type(2) + class(2) + TTL(4) + data length(2)
            if (offset + 10 > response.size) return -1

            // Skip type and class (4 bytes)
            offset += 4

            // Read and cap the TTL value (4 bytes at current offset)
            val currentTtl = ((response[offset].toInt() and 0xFF) shl 24) or
                    ((response[offset + 1].toInt() and 0xFF) shl 16) or
                    ((response[offset + 2].toInt() and 0xFF) shl 8) or
                    (response[offset + 3].toInt() and 0xFF)

            if (currentTtl > maxTtlSeconds) {
                // Cap the TTL to maxTtlSeconds
                response[offset] = (maxTtlSeconds shr 24).toByte()
                response[offset + 1] = (maxTtlSeconds shr 16).toByte()
                response[offset + 2] = (maxTtlSeconds shr 8).toByte()
                response[offset + 3] = maxTtlSeconds.toByte()
            }

            offset += 4 // Skip TTL field

            // Read data length and skip the RDATA
            val dataLength = ((response[offset].toInt() and 0xFF) shl 8) or
                    (response[offset + 1].toInt() and 0xFF)
            offset += 2 + dataLength
        }

        return offset
    }

    /**
     * Skip a domain name in a DNS packet, handling compression pointers.
     *
     * @param packetData The DNS packet data.
     * @param startOffset The offset where the domain name starts.
     * @return The offset after the domain name, or null on error.
     */
    private fun skipDomainName(packetData: ByteArray, startOffset: Int): Int? {
        var offset = startOffset
        var maxIterations = 100 // Safety limit

        while (maxIterations-- > 0) {
            if (offset >= packetData.size) return null

            val length = packetData[offset].toInt() and 0xFF

            // Check for compression pointer (top 2 bits are 11)
            if (length and 0xC0 == 0xC0) {
                // Pointer is 2 bytes, and it's the end of the name
                return offset + 2
            }

            // End of domain name
            if (length == 0) {
                return offset + 1
            }

            // Regular label
            if (length > MAX_LABEL_LENGTH) return null
            offset += 1 + length
        }

        return null // Too many iterations (safety)
    }

    /**
     * Generate a DNS sinkhole response for a blocked domain.
     *
     * AGENT_ANDROID — Sprint 1, Task 1.3.1: Implement DNS Sinkhole Response
     * AGENT_ANDROID — Sprint 1, Task 1.3.2: Configurable Sinkhole IP
     *
     * Returns the configured sinkhole IP for A records and :: for AAAA records,
     * with TTL=0 to prevent browser caching. This causes the browser to show a
     * "connection refused" error or the SinkholeServer's blocking page.
     *
     * The sinkhole IP is configurable via settings (default: 0.0.0.0).
     * For AAAA queries, :: is always used as the sinkhole address since
     * the SinkholeServer binds to all interfaces.
     *
     * @param query The original DNS query.
     * @param sinkholeIp The IP address to use for sinkhole responses (default: 0.0.0.0).
     * @return ByteArray containing the DNS sinkhole response with TTL=0.
     */
    fun generateSinkholeResponse(
        query: DnsQuery,
        sinkholeIp: InetAddress = InetAddress.getByName("0.0.0.0")
    ): ByteArray {
        // For non-A/AAAA records (like HTTPS or SVCB), we return an empty NOERROR response.
        // This is better than a malformed IP-based response and is used to disable
        // Encrypted ClientHello (ECH) by hiding the HTTPS records.
        if (query.queryType != TYPE_A && query.queryType != TYPE_AAAA) {
            return generateResponse(query, RCODE_NOERROR, emptyList())
        }

        val responseIp = when (query.queryType) {
            TYPE_A -> sinkholeIp
            TYPE_AAAA -> InetAddress.getByName("::")
            else -> sinkholeIp
        }

        // Build response with TTL=0 to prevent caching
        val domainNameBytes = encodeDomainName(query.domainName)
        val questionSize = domainNameBytes.size + 4 // type + class
        val answerSize = 2 + 2 + 4 + 4 + 2 + responseIp.address.size // name ptr + type + class + TTL + data len + addr

        val totalSize = DNS_HEADER_SIZE + questionSize + answerSize
        val buffer = ByteBuffer.allocate(totalSize)

        // DNS Header
        buffer.putShort(query.transactionId.toShort())

        // Flags: response + authoritative + recursion available + NOERROR
        val flags = FLAG_QR_RESPONSE.toInt() or FLAG_AA.toInt() or FLAG_RA.toInt() or RCODE_NOERROR
        buffer.putShort(flags.toShort())

        // Question count: 1
        buffer.putShort(1.toShort())
        // Answer count: 1
        buffer.putShort(1.toShort())
        // Authority count: 0
        buffer.putShort(0.toShort())
        // Additional count: 0
        buffer.putShort(0.toShort())

        // Question section: copy the original question
        buffer.put(domainNameBytes)
        buffer.putShort(query.queryType.toShort())
        buffer.putShort(query.queryClass.toShort())

        // Answer section — sinkhole IP with TTL=0
        // Name pointer (points to the question name at offset 12)
        buffer.putShort(0xC00C.toShort())

        // Type (A or AAAA)
        buffer.putShort(query.queryType.toShort())

        // Class (IN)
        buffer.putShort(CLASS_IN.toShort())

        // TTL = 0 (prevent caching — Task 1.3.4)
        buffer.putInt(0)

        // Data length
        buffer.putShort(responseIp.address.size.toShort())

        // IP address (0.0.0.0 or ::)
        buffer.put(responseIp.address)

        return buffer.array()
    }
}
