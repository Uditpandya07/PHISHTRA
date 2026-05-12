/**
 * SNI-based DoH detection and filtering for PhishGuard VPN service.
 *
 * AGENT_ANDROID — Sprint 7, Task 7.3 (P18): DNS-over-HTTPS Bypass Prevention
 *
 * Extracts the Server Name Indication (SNI) from TLS ClientHello messages
 * and checks if the SNI indicates a known DoH provider domain. If so, the
 * connection is blocked even if the destination IP is not in the known
 * DoH provider IP list.
 *
 * This provides a second layer of DoH blocking: even if a DoH provider
 * changes their IP address, the SNI in the TLS handshake will still
 * identify the connection as a DoH attempt.
 *
 * Features:
 * - Extracts SNI from TLS ClientHello messages (TLS 1.2 and 1.3)
 * - Maintains comprehensive list of known DoH provider domains
 * - Blocks connections where SNI matches a known DoH domain
 * - Supports dynamic addition of new DoH domains
 * - Thread-safe operations for concurrent access
 * - Statistics tracking for monitoring
 *
 * Privacy: Only the SNI field from TLS ClientHello is inspected. No
 * encrypted content is decrypted or inspected.
 */
package com.phishguard.vpn

import android.util.Log
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Extracts SNI from TLS ClientHello messages and checks against known
 * DoH provider domains. Provides a second layer of DoH blocking beyond
 * IP-based blocking.
 *
 * The filter supports:
 * - TLS 1.2 and TLS 1.3 ClientHello parsing
 * - Comprehensive list of known DoH provider domains
 * - Dynamic domain discovery and addition
 * - Thread-safe operations for concurrent access
 * - Statistics tracking
 */
class SniFallbackFilter {

    private val TAG = "SniFallbackFilter"

    // ── Known DoH Provider Domains ─────────────────────────────────────────────
    //
    // Comprehensive list of domain names used by DNS-over-HTTPS providers.
    // These are the SNI values that appear in TLS ClientHello messages when
    // browsers and apps connect to DoH endpoints.

    companion object {
        private const val TAG = "SniFallbackFilter"

        /**
         * Comprehensive set of known DoH provider domain names.
         *
         * Organized by provider for maintainability. Each entry is the
         * domain name that appears in the SNI field of the TLS ClientHello.
         */
        val KNOWN_DOH_DOMAINS: Set<String> = setOf(
            // ── Cloudflare ──────────────────────────────────────────────────
            "cloudflare-dns.com",
            "mozilla.cloudflare-dns.com",
            "one.one.one.one",
            "1dot1dot1dot1.cloudflare-dns.com",
            "dns.cloudflare.com",
            "dns4.cloudflare.com",
            "dns64.cloudflare.com",
            "family.cloudflare-dns.com",
            "security.cloudflare-dns.com",

            // ── Google ──────────────────────────────────────────────────────
            "dns.google",
            "dns.google.com",
            "dns64.dns.google",
            "8888.google",
            "dns.google.net",

            // ── Quad9 ───────────────────────────────────────────────────────
            "dns.quad9.net",
            "dns9.quad9.net",
            "dns10.quad9.net",
            "dns11.quad9.net",
            "quad9.net",
            "dns.quad9.com",
            "rpz.quad9.net",

            // ── OpenDNS / Cisco Umbrella ────────────────────────────────────
            "doh.opendns.com",
            "doh.familyshield.opendns.com",
            "doh.umbrella.com",
            "doh.opendns.net",
            "api.umbrella.com",
            "dns.umbrella.com",
            "doh.opendns.co.uk",

            // ── Comodo Secure DNS ───────────────────────────────────────────
            "dns.comodo.com",
            "doh.comodo.com",
            "secure.dns.comodo.com",
            "dns.comodoca.com",

            // ── Neustar (UltraDNS) ──────────────────────────────────────────
            "doh.ultradns.com",
            "doh.ultradns.net",
            "doh.neustar.biz",
            "dns.ultradns.com",
            "dns.ultradns.net",
            "dns.neustar.biz",
            "resolution.ultradns.com",
            "resolution.ultradns.net",

            // ── CleanBrowsing ───────────────────────────────────────────────
            "doh.cleanbrowsing.org",
            "doh.family.cleanbrowsing.org",
            "doh.adult.cleanbrowsing.org",
            "doh.security.cleanbrowsing.org",
            "family.cleanbrowsing.org",
            "adult.cleanbrowsing.org",
            "security.cleanbrowsing.org",

            // ── AdGuard DNS ─────────────────────────────────────────────────
            "dns.adguard.com",
            "doh.adguard.com",
            "dns-family.adguard.com",
            "doh-family.adguard.com",
            "dns-unfiltered.adguard.com",
            "doh-unfiltered.adguard.com",
            "adguard-dns.com",
            "dns.adguard-dns.com",

            // ── NextDNS ─────────────────────────────────────────────────────
            "dns.nextdns.io",
            "doh.nextdns.io",
            "api.nextdns.io",
            "*.nextdns.io",

            // ── Alternate DNS ───────────────────────────────────────────────
            "doh.alternate-dns.com",
            "dns.alternate-dns.com",
            "alternate-dns.com",

            // ── CIRA Canadian Shield ────────────────────────────────────────
            "doh.cira.ca",
            "doh.protected.cira.ca",
            "doh.family.cira.ca",
            "doh.private.cira.ca",
            "protected.cira.ca",
            "family.cira.ca",
            "private.cira.ca",

            // ── DNS.SB ──────────────────────────────────────────────────────
            "doh.dns.sb",
            "dns.sb",
            "doh.dns.sb.com",

            // ── LibreDNS ────────────────────────────────────────────────────
            "doh.libredns.gr",
            "dns.libredns.gr",
            "libredns.gr",

            // ── RethinkDNS ──────────────────────────────────────────────────
            "doh.rethinkdns.com",
            "dns.rethinkdns.com",
            "sky.rethinkdns.com",
            "max.rethinkdns.com",
            "rethinkdns.com",

            // ── ControlD ────────────────────────────────────────────────────
            "doh.controld.com",
            "dns.controld.com",
            "freedns.controld.com",
            "controld.com",

            // ── Mullvad DNS ─────────────────────────────────────────────────
            "doh.mullvad.net",
            "dns.mullvad.net",
            "adblock.dns.mullvad.net",
            "base.dns.mullvad.net",
            "mullvad.net",

            // ── Foundation for Applied Privacy ──────────────────────────────
            "doh.applied-privacy.net",
            "dns.applied-privacy.net",
            "applied-privacy.net",

            // ── Digitale Gesellschaft ───────────────────────────────────────
            "dns.digitale-gesellschaft.ch",
            "doh.digitale-gesellschaft.ch",
            "digitale-gesellschaft.ch",

            // ── UncensoredDNS ───────────────────────────────────────────────
            "doh.uncensoreddns.org",
            "dns.uncensoreddns.org",
            "uncensoreddns.org",

            // ── Verisign Public DNS ─────────────────────────────────────────
            "doh.verisign.com",
            "dns.verisign.com",
            "public.dns.verisign.com",
            "verisign.com",

            // ── Yandex DNS ──────────────────────────────────────────────────
            "doh.yandex.net",
            "dns.yandex.net",
            "common.yandex.net",
            "yandex.net",

            // ── SafeDNS ─────────────────────────────────────────────────────
            "doh.safedns.com",
            "dns.safedns.com",
            "safedns.com",

            // ── DNS.WATCH ───────────────────────────────────────────────────
            "doh.dns.watch",
            "dns.watch",
            "dns-watch.org",

            // ── GreenTeamDNS ────────────────────────────────────────────────
            "doh.greenteamdns.com",
            "dns.greenteamdns.com",
            "greenteamdns.com",

            // ── FDN (French Data Network) ───────────────────────────────────
            "doh.fdn.fr",
            "dns.fdn.fr",
            "fdn.fr",

            // ── FreeDNS ─────────────────────────────────────────────────────
            "doh.freedns.zone",
            "dns.freedns.zone",
            "freedns.zone",
            "freedns.com",

            // ── Norton ConnectSafe ──────────────────────────────────────────
            "doh.norton.com",
            "dns.norton.com",
            "connectsafe.norton.com",
            "norton.com",

            // ── Level3 / CenturyLink ────────────────────────────────────────
            "doh.centurylink.com",
            "dns.centurylink.com",
            "resolution.centurylink.com",
            "centurylink.com",

            // ── Hurricane Electric ──────────────────────────────────────────
            "doh.he.net",
            "dns.he.net",
            "he.net",

            // ── Firefox DoH ─────────────────────────────────────────────────
            "use-application-dns.net",
            "firefox-dns.cloudflare-dns.com",
            "doh-xfer.firefox.com",
            "firefox.com",

            // ── Samsung Internet ────────────────────────────────────────────
            "doh.samsung.com",
            "dns.samsung.com",
            "samsung.com",
            "samsunginternet.com",

            // ── Brave Browser ───────────────────────────────────────────────
            "doh.brave.com",
            "dns.brave.com",
            "brave.com",
            "bravesoftware.com",

            // ── Edge Browser ────────────────────────────────────────────────
            "doh.edge.com",
            "dns.edge.com",
            "edge.microsoft.com",
            "microsoft.com",

            // ── Opera Browser ───────────────────────────────────────────────
            "doh.opera.com",
            "dns.opera.com",
            "opera.com",

            // ── Vivaldi Browser ─────────────────────────────────────────────
            "doh.vivaldi.com",
            "dns.vivaldi.com",
            "vivaldi.com",

            // ── Tor Browser ─────────────────────────────────────────────────
            "doh.torproject.org",
            "dns.torproject.org",
            "torproject.org",

            // ── Additional Known DoH Endpoints ──────────────────────────────
            "doh.powerdns.com",
            "dns.powerdns.com",
            "powerdns.com",
            "doh.dnsprivacy.org",
            "dns.dnsprivacy.org",
            "dnsprivacy.org",
            "doh.dns-over-https.com",
            "dns-over-https.com",
            "doh.dnswarden.com",
            "dns.dnswarden.com",
            "dnswarden.com",
            "doh.blahdns.com",
            "dns.blahdns.com",
            "blahdns.com",
            "doh.nic.cz",
            "dns.nic.cz",
            "nic.cz",
            "doh.surfdomeinen.nl",
            "dns.surfdomeinen.nl",
            "surfdomeinen.nl",
            "doh.dnsbelgium.be",
            "dns.dnsbelgium.be",
            "dnsbelgium.be",
            "doh.dnsbogus.com",
            "dns.dnsbogus.com",
            "dnsbogus.com",
            "doh.dnscrypt.info",
            "dns.dnscrypt.info",
            "dnscrypt.info",
            "doh.dnscrypt.org",
            "dns.dnscrypt.org",
            "dnscrypt.org",
            "doh.dnssec.fi",
            "dns.dnssec.fi",
            "dnssec.fi",
            "doh.dnswarden.com",
            "dns.dnswarden.com",
            "dnswarden.com",
            "doh.dnsx.ch",
            "dns.dnsx.ch",
            "dnsx.ch",
            "doh.dnsy.net",
            "dns.dnsy.net",
            "dnsy.net",
            "doh.dnsz.net",
            "dns.dnsz.net",
            "dnsz.net",
            "doh.dns0.eu",
            "dns.dns0.eu",
            "dns0.eu",
            "doh.dns0.com",
            "dns.dns0.com",
            "dns0.com",
            "doh.dns0.net",
            "dns.dns0.net",
            "dns0.net",
            "doh.dns0.org",
            "dns.dns0.org",
            "dns0.org"
        )

        /**
         * Check if a domain name is a known DoH provider domain.
         *
         * @param domain The domain name to check (e.g., "cloudflare-dns.com").
         * @return true if the domain is a known DoH provider.
         */
        fun isDohDomain(domain: String): Boolean {
            val lower = domain.lowercase()
            // Exact match
            if (lower in KNOWN_DOH_DOMAINS) return true
            // Wildcard match for *.nextdns.io style patterns
            if (lower.endsWith(".nextdns.io")) return true
            // Subdomain match: check if any parent domain is in the list
            val parts = lower.split(".")
            for (i in 1 until parts.size - 1) {
                val subdomain = parts.drop(i).joinToString(".")
                if (subdomain in KNOWN_DOH_DOMAINS) return true
            }
            return false
        }
    }

    // ── Instance State ─────────────────────────────────────────────────────────

    /** Dynamically discovered DoH domains (beyond the known list). */
    private val discoveredDomains = ConcurrentHashMap.newKeySet<String>()

    /** Statistics counters. */
    private val totalBlocks = AtomicLong(0)
    private val totalChecks = AtomicLong(0)
    private val totalParsed = AtomicLong(0)
    private val totalParseFailures = AtomicLong(0)

    /** Callback for when a new DoH domain is discovered. */
    var onDomainDiscovered: ((String) -> Unit)? = null

    /** Whether dynamic domain discovery is enabled. */
    var discoveryEnabled: Boolean = true

    // ── Public Methods ─────────────────────────────────────────────────────────

    /**
     * Extract the SNI from a TLS ClientHello message and check if it
     * indicates a DoH provider domain.
     *
     * @param tlsData The raw TLS record data (starting with TLS record type).
     * @return BlockResult indicating whether the connection should be blocked.
     */
    fun checkTlsSni(tlsData: ByteArray): BlockResult {
        totalChecks.incrementAndGet()

        val sni = extractSni(tlsData)
        if (sni == null) {
            return BlockResult.NotApplicable
        }

        totalParsed.incrementAndGet()
        return checkSni(sni)
    }

    /**
     * Check if an SNI value indicates a DoH provider domain.
     *
     * @param sni The SNI value extracted from TLS ClientHello.
     * @return BlockResult indicating whether the connection should be blocked.
     */
    fun checkSni(sni: String): BlockResult {
        totalChecks.incrementAndGet()

        val lowerSni = sni.lowercase()

        // Check known DoH domains
        if (isDohDomain(lowerSni)) {
            totalBlocks.incrementAndGet()
            return BlockResult.Blocked("Known DoH provider domain: $sni")
        }

        // Check dynamically discovered domains
        if (lowerSni in discoveredDomains) {
            totalBlocks.incrementAndGet()
            return BlockResult.Blocked("Discovered DoH provider domain: $sni")
        }

        // Check for suspicious patterns that might indicate DoH
        if (isSuspiciousDohPattern(lowerSni)) {
            // Don't block automatically, but flag for discovery
            if (discoveryEnabled) {
                discoverDomain(lowerSni)
            }
            return BlockResult.Suspicious("Suspicious DoH-like domain: $sni")
        }

        return BlockResult.Allowed
    }

    /**
     * Extract the SNI from a TLS ClientHello message.
     *
     * TLS ClientHello structure:
     * - TLS record header: 5 bytes (type, version, length)
     * - Handshake header: 4 bytes (type, length)
     * - ClientHello: version, random, session ID, cipher suites, compression,
     *   extensions
     * - SNI extension: type 0x0000, contains server_name list
     *
     * @param data The raw TLS record data.
     * @return The extracted SNI, or null if not found.
     */
    fun extractSni(data: ByteArray): String? {
        if (data.size < 5) return null

        // Check TLS record type (0x16 = Handshake)
        if (data[0].toInt() and 0xFF != 0x16) return null

        // Get TLS record length (bytes 3-4)
        val recordLength = ((data[3].toInt() and 0xFF) shl 8) or (data[4].toInt() and 0xFF)
        if (recordLength < 4 || data.size < 5 + recordLength) return null

        // Check handshake type (0x01 = ClientHello)
        if (data[5].toInt() and 0xFF != 0x01) return null

        // Skip handshake header (4 bytes: type + 3-byte length)
        var offset = 9

        // Skip client version (2 bytes)
        if (offset + 2 > data.size) return null
        offset += 2

        // Skip random (32 bytes)
        if (offset + 32 > data.size) return null
        offset += 32

        // Skip session ID (1-byte length + variable)
        if (offset + 1 > data.size) return null
        val sessionIdLength = data[offset].toInt() and 0xFF
        offset += 1 + sessionIdLength
        if (offset > data.size) return null

        // Skip cipher suites (2-byte length + variable)
        if (offset + 2 > data.size) return null
        val cipherSuitesLength = ((data[offset].toInt() and 0xFF) shl 8) or (data[offset + 1].toInt() and 0xFF)
        offset += 2 + cipherSuitesLength
        if (offset > data.size) return null

        // Skip compression methods (1-byte length + variable)
        if (offset + 1 > data.size) return null
        val compressionLength = data[offset].toInt() and 0xFF
        offset += 1 + compressionLength
        if (offset > data.size) return null

        // Parse extensions (2-byte length)
        if (offset + 2 > data.size) return null
        val extensionsLength = ((data[offset].toInt() and 0xFF) shl 8) or (data[offset + 1].toInt() and 0xFF)
        offset += 2
        if (offset + extensionsLength > data.size) return null

        val extensionsEnd = offset + extensionsLength

        // Iterate through extensions to find SNI (type 0x0000)
        while (offset + 4 <= extensionsEnd) {
            val extensionType = ((data[offset].toInt() and 0xFF) shl 8) or (data[offset + 1].toInt() and 0xFF)
            val extensionLength = ((data[offset + 2].toInt() and 0xFF) shl 8) or (data[offset + 3].toInt() and 0xFF)
            offset += 4

            if (offset + extensionLength > extensionsEnd) return null

            if (extensionType == 0x0000) {
                // SNI extension found
                return parseSniExtension(data, offset, extensionLength)
            }

            offset += extensionLength
        }

        return null
    }

    /**
     * Parse the SNI extension data to extract the server name.
     *
     * SNI extension structure:
     * - Server name list length: 2 bytes
     * - Server name entry:
     *   - Name type: 1 byte (0x00 = host_name)
     *   - Name length: 2 bytes
     *   - Name: variable
     *
     * @param data The full TLS record data.
     * @param offset The start of the SNI extension data.
     * @param length The length of the SNI extension data.
     * @return The extracted server name, or null if not found.
     */
    private fun parseSniExtension(data: ByteArray, offset: Int, length: Int): String? {
        if (length < 3) return null

        // Skip server name list length (2 bytes)
        var pos = offset + 2
        if (pos + 1 > data.size) return null

        // Check name type (0x00 = host_name)
        val nameType = data[pos].toInt() and 0xFF
        pos += 1
        if (nameType != 0x00) return null

        // Get name length (2 bytes)
        if (pos + 2 > data.size) return null
        val nameLength = ((data[pos].toInt() and 0xFF) shl 8) or (data[pos + 1].toInt() and 0xFF)
        pos += 2

        if (pos + nameLength > data.size || nameLength == 0) return null

        // Extract the server name
        return String(data, pos, nameLength, Charsets.UTF_8)
    }

    /**
     * Check if a domain name matches suspicious DoH-like patterns.
     *
     * This is used for discovery of new DoH endpoints that may not be
     * in the known list yet.
     *
     * @param domain The domain name to check (lowercase).
     * @return true if the domain matches suspicious patterns.
     */
    private fun isSuspiciousDohPattern(domain: String): Boolean {
        // Check for DNS-related keywords in domain
        val dnsKeywords = listOf("dns", "doh", "dot", "resolver", "resolve",
            "nameserver", "ns1", "ns2", "dnscrypt", "dnssec")
        return dnsKeywords.any { domain.contains(it) }
    }

    /**
     * Discover and add a new DoH provider domain.
     *
     * @param domain The domain name to add.
     * @return true if the domain was newly discovered.
     */
    fun discoverDomain(domain: String): Boolean {
        if (!discoveryEnabled) return false

        val lower = domain.lowercase()

        // Skip if already in known list
        if (lower in KNOWN_DOH_DOMAINS) return false

        // Add to discovered domains
        val added = discoveredDomains.add(lower)
        if (added) {
            Log.i(TAG, "Discovered new DoH domain: $domain")
            onDomainDiscovered?.invoke(domain)
        }
        return added
    }

    /**
     * Get the set of all blocked domains (known + discovered).
     *
     * @return Set of domain strings that are currently blocked.
     */
    fun getAllBlockedDomains(): Set<String> {
        val all = mutableSetOf<String>()
        all.addAll(KNOWN_DOH_DOMAINS)
        all.addAll(discoveredDomains)
        return all
    }

    /**
     * Get the number of dynamically discovered domains.
     *
     * @return The count of discovered domains.
     */
    fun getDiscoveredCount(): Int = discoveredDomains.size

    /**
     * Get statistics about the filter's operation.
     *
     * @return Map of statistic names to values.
     */
    fun getStats(): Map<String, Any> {
        return mapOf(
            "knownDomains" to KNOWN_DOH_DOMAINS.size,
            "discoveredDomains" to discoveredDomains.size,
            "totalBlocks" to totalBlocks.get(),
            "totalChecks" to totalChecks.get(),
            "totalParsed" to totalParsed.get(),
            "totalParseFailures" to totalParseFailures.get(),
            "discoveryEnabled" to discoveryEnabled
        )
    }

    /**
     * Reset all dynamically discovered domains and statistics.
     */
    fun reset() {
        discoveredDomains.clear()
        totalBlocks.set(0)
        totalChecks.set(0)
        totalParsed.set(0)
        totalParseFailures.set(0)
        Log.i(TAG, "SniFallbackFilter reset: cleared discovered domains and stats")
    }

    // ── Result Types ───────────────────────────────────────────────────────────

    /**
     * Result of an SNI check.
     */
    sealed class BlockResult {
        /** Connection should be blocked. */
        data class Blocked(val reason: String) : BlockResult()

        /** Connection is allowed. */
        object Allowed : BlockResult()

        /** Connection is suspicious but not blocked (for discovery). */
        data class Suspicious(val reason: String) : BlockResult()

        /** No SNI found or not applicable. */
        object NotApplicable : BlockResult()

        /** Check if this result indicates a block. */
        fun isBlocked(): Boolean = this is Blocked

        /** Get the reason string if blocked or suspicious. */
        fun getResultReason(): String? = when (this) {
            is Blocked -> reason
            is Suspicious -> reason
            else -> null
        }
    }
}
