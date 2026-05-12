package com.phishguard.scanner

/**
 * A streaming, zero-backtracking parser for extracting URLs from text.
 * Runs in O(n) time and does not use Regex to avoid high memory allocation.
 */
object StreamingUrlParser {

    /**
     * Extracts URLs from a given string using a single pass (O(n)).
     * It looks for "http://" or "https://" or "www." sequences and captures until whitespace.
     */
    fun extractUrls(text: String): List<String> {
        val urls = mutableListOf<String>()
        val length = text.length
        var i = 0

        while (i < length) {
            // Find start of a URL
            if (i + 7 <= length && text.substring(i, i + 7).equals("http://", ignoreCase = true)) {
                val start = i
                i += 7
                while (i < length && !text[i].isWhitespace() && text[i] != '<' && text[i] != '>' && text[i] != '"') {
                    i++
                }
                urls.add(text.substring(start, i))
            } else if (i + 8 <= length && text.substring(i, i + 8).equals("https://", ignoreCase = true)) {
                val start = i
                i += 8
                while (i < length && !text[i].isWhitespace() && text[i] != '<' && text[i] != '>' && text[i] != '"') {
                    i++
                }
                urls.add(text.substring(start, i))
            } else if (i + 4 <= length && text.substring(i, i + 4).equals("www.", ignoreCase = true)) {
                val start = i
                i += 4
                while (i < length && !text[i].isWhitespace() && text[i] != '<' && text[i] != '>' && text[i] != '"') {
                    i++
                }
                urls.add(text.substring(start, i))
            } else {
                i++
            }
        }

        return urls
    }
}
