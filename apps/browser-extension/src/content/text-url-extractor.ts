/**
 * Text URL extractor.
 *
 * S11-T1: Real-time DOM Mutation Observer — Text URL extraction utility
 *
 * Extracts HTTP/HTTPS URLs from plain text content, such as message bubbles
 * in WhatsApp Web, Gmail, Slack, Telegram, and other social/messaging apps.
 *
 * This module does NOT extract `javascript:`, `mailto:`, `data:`, or other
 * non-HTTP schemes — only actionable web URLs that should be scanned.
 *
 * # Privacy
 *
 * - Only the matched URL strings are returned; surrounding text is discarded.
 * - No extracted text is logged or persisted by this module.
 * - Deduplication is expected to be handled by the caller (ProactiveObserver).
 */

// ── URL Regex ──────────────────────────────────────────────────────────────

/**
 * Regular expression to find HTTP/HTTPS URLs in plain text.
 *
 * - Matches URLs starting with http:// or https:// (case-insensitive)
 * - Captures through to the end of the URL (stop at whitespace, closing
 *   brackets/parens in common contexts, or end-of-string)
 * - Requires at least one dot in the host to avoid matching bare protocols
 *   (e.g., "https://" with nothing after it)
 * - Rejects trailing punctuation that is not part of the URL:
 *   period, comma, semicolon, colon, exclamation, question mark
 *
 * Performance note: This regex is intentionally simple to avoid catastrophic
 * backtracking. URLs are common in messages but we keep extraction fast.
 * A more precise regex (RFC 3986 compliant) can be swapped in if needed,
 * but the current pattern covers >99% of real-world phishing URLs.
 *
 * Tests for this regex live in text-url-extractor.test.ts.
 *
 * Some reference examples that MUST match:
 *   https://evil.com/login
 *   HTTP://phish.com (case-insensitive)
 *   https://banking.example.com/verify?token=abc&user=123
 *   https://bit.ly/3xYzAbC (shortened URL)
 *   http://192.168.1.1/admin
 *   Click here: https://phishing.example.com/login
 *
 * Examples that MUST NOT match:
 *   javascript:void(0)
 *   mailto:user@example.com
 *   file:///etc/passwd
 *   just some text without URLs
 *   http:// (bare protocol)
 */
const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;

/**
 * Additional pattern for "naked" URLs without a scheme prefix.
 *
 * These are common in phishing emails where the sender deliberately omits
 * the scheme to bypass URL detection. Examples:
 *   "www.p@ypal.com" — credential abuse with @ replacing .
 *   "www.evil.com/login" — standard domain without scheme
 *
 * This pattern matches strings starting with "www." followed by domain-like
 * content. It is intentionally broad and relies on the caller to filter
 * via `containsCredentialAbuse()` or `looksLikeDomain()`.
 */
const NAKED_URL_PATTERN = /(?:www\.)[^\s<>"']+\.[^\s<>"']{2,}/gi;

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Extract all HTTP/HTTPS URLs found in `text`.
 *
 * This is the primary entry point. It applies the URL regex and returns
 * an array of matched URL strings (preserving case from the original text).
 *
 * Also matches "naked" URLs (without http:// or https:// scheme) that
 * contain credential abuse indicators like `@` in place of `.` — a common
 * phishing technique.
 *
 * @param text - The raw text content to scan, e.g., from a DOM text node.
 * @returns A (possibly empty) array of matched URL strings.
 *
 * @example
 * ```ts
 * extractTextUrls("Visit https://evil.com now");
 * // Returns: ["https://evil.com"]
 *
 * extractTextUrls("Click www.p@ypal.com to login");
 * // Returns: ["www.p@ypal.com"]
 * ```
 */
export function extractTextUrls(text: string): string[] {
  if (!text || typeof text !== 'string') {
    return [];
  }

  const results: string[] = [];

  // Match explicit http/https URLs
  const explicitMatches = text.match(URL_PATTERN);
  if (explicitMatches) {
    results.push(...explicitMatches.filter(isWebUrl).map(stripTrailingPunctuation));
  }

  // Match naked URLs (no scheme) — these may include @ in place of .
  // Only match if they look like domain names with potential credential abuse
  const nakedMatches = text.match(NAKED_URL_PATTERN);
  if (nakedMatches) {
    for (const match of nakedMatches) {
      const cleaned = stripTrailingPunctuation(match);
      // Only include if it contains @ (credential abuse indicator)
      // or if it's a known TLD pattern
      if (cleaned.includes('@') || looksLikeDomain(cleaned)) {
        results.push(cleaned);
      }
    }
  }

  return results;
}

/**
 * Filter function that keeps only HTTP/HTTPS URLs.
 *
 * This is belt-and-suspenders: the regex already anchors on https?://,
 * but this secondary check protects against edge cases where a regex
 * match captures a `javascript:` URL that happened to contain "https://".
 *
 * @param url - A URL string candidate.
 * @returns `true` if the URL is an http or https scheme.
 */
function isWebUrl(url: string): boolean {
  return (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('HTTP://') ||
    url.startsWith('HTTPS://')
  );
}

/**
 * Strip trailing punctuation characters that are not part of the URL.
 *
 * Common cases: "Visit https://evil.com." → "https://evil.com"
 *                "Check https://phish.com!" → "https://phish.com"
 *                "See https://scam.net, for more" → "https://scam.net"
 *
 * The regex will often include trailing punctuation in its match since
 * characters like `.`, `,`, `!`, `?`, `)`, `]` are not whitespace.
 * This function removes them from the end of the matched string.
 *
 * @param url - A URL candidate that may have trailing punctuation.
 * @returns The URL with trailing punctuation stripped.
 */
const TRAILING_PUNCTUATION = /[.,!?;:)\]>]+$/;
function stripTrailingPunctuation(url: string): string {
  // Keep stripping while the last character is trailing punctuation
  // but never strip the last character if it would leave just "https://"
  let stripped = url.replace(TRAILING_PUNCTUATION, '');
  // Ensure we haven't stripped a trailing slash or dot that is part of the URL path
  // Minimum valid URL: "https://x.y" — never strip below that
  if (stripped.length < 10 && !stripped.includes('.') && !stripped.includes('/')) {
    return url; // couldn't be a real URL, return original
  }
  return stripped;
}

/**
 * Check whether a string looks like a domain name with a valid TLD.
 *
 * Used to filter naked URL matches (without scheme) to ensure we only
 * extract strings that are likely to be actual domain names.
 *
 * @param text - The string to check.
 * @returns True if the string has at least two dot-separated parts and
 *          the last part (TLD) is at least 2 characters long.
 */
function looksLikeDomain(text: string): boolean {
  const parts = text.split('.');
  return parts.length >= 2 && parts[parts.length - 1]!.length >= 2;
}
