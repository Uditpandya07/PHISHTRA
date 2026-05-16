package com.phishguard.scanner

/**
 * A streaming, zero-backtracking parser for extracting URLs from text.
 * Runs in O(n) time and does not use Regex to avoid high memory allocation.
 */
object StreamingUrlParser {

    data class UrlToken(val start: Int, val end: Int) {
        fun materialize(text: CharSequence): CharSequence = text.subSequence(start, end)
    }

    /**
     * Extracts URLs from a given string using a single pass (O(n)).
     * It looks for "http://" or "https://" or "www." sequences and captures until whitespace.
     */
    fun extractUrls(text: CharSequence): List<UrlToken> {
        val urls = mutableListOf<UrlToken>()
        val length = text.length
        var i = 0

        while (i < length) {
            // Find start of a URL
            if (i + 7 <= length && text.regionMatches(i, "http://", 0, 7, ignoreCase = true)) {
                val start = i
                i += 7
                while (i < length && !text[i].isWhitespace() && text[i] != '<' && text[i] != '>' && text[i] != '"') {
                    i++
                }
                urls.add(UrlToken(start, i))
            } else if (i + 8 <= length && text.regionMatches(i, "https://", 0, 8, ignoreCase = true)) {
                val start = i
                i += 8
                while (i < length && !text[i].isWhitespace() && text[i] != '<' && text[i] != '>' && text[i] != '"') {
                    i++
                }
                urls.add(UrlToken(start, i))
            } else if (i + 4 <= length && text.regionMatches(i, "www.", 0, 4, ignoreCase = true)) {
                val start = i
                i += 4
                while (i < length && !text[i].isWhitespace() && text[i] != '<' && text[i] != '>' && text[i] != '"') {
                    i++
                }
                urls.add(UrlToken(start, i))
            } else {
                i++
            }
        }

        return urls
    }
}
