/**
 * URL utility functions for the Phishtra browser extension.
 *
 * S11-T4: Unwrap redirector URLs (Gmail, Outlook, etc.) to reveal the actual
 * target destination. This prevents phishing links hidden behind tracking
 * redirectors from being treated as safe simply because the redirector domain
 * appears legitimate.
 *
 * # Privacy
 *
 * - Only the query parameters of redirector URLs are inspected — no data is
 *   sent to any external service.
 * - If the unwrapped URL cannot be determined, the original URL is returned
 *   unchanged, ensuring the navigation proceeds normally.
 */

/**
 * Common query parameter names used by redirector services to encode the
 * actual destination URL.
 */
const REDIRECT_PARAMS = [
  'url',
  'u',
  'redirect',
  'redirect_uri',
  'redirect_to',
  'to',
  'next',
  'continue',
  'return',
  'return_to',
  'return_url',
  'target',
  'destination',
  'dest',
  'link',
  'href',
  'out',
  'q',
  'r',
  'ru',
  'follow',
  'goto',
];

/**
 * Known redirector domains where the destination is always in a query param.
 * Matches are case-insensitive hostname suffix checks.
 */
const KNOWN_REDIRECTOR_DOMAINS = [
  'linkedin.com',      // LinkedIn outbound redirect (/redir/redirect, /safety/go)
  'lnkd.in',           // LinkedIn shortener
  'google.com',        // Gmail link tracking (google.com/url?q=...)
  'google.co.in',
  'google.co.uk',
  'youtube.com',       // YouTube outbound redirect (/redirect?q=...)
  'youtu.be',          // Shortened YouTube URLs may redirect
  'facebook.com',      // Facebook link shim (/l.php?u=...)
  'l.facebook.com',
  'lm.facebook.com',
  'twitter.com',       // Twitter / X
  'x.com',
  't.co',              // Twitter/X shortener
  'slack.com',
  'slack-redir.net',   // Slack outbound redirect
  'zoom.us',           // Zoom post-attendee / redirect
  'zoom.com',
  'reddit.com',
  'out.reddit.com',    // Reddit outbound tracking
  'steamcommunity.com',// Steam link filter
  'vk.com',            // VK link redirect (/away.php)
  'ow.ly',             // Hootsuite shortener
  'bit.ly',            // Bitly shortener
  'tinyurl.com',       // TinyURL
  't.co',              // Twitter/X shortener
  'buff.ly',           // Buffer shortener
  'lnkd.in',           // LinkedIn shortener
  'rb.gy',             // Rebrandly
  'shorturl.at',
  'is.gd',
  'v.gd',
  'cli.re',
  'cutt.ly',
  'tiny.cc',
  'bl.ink',
  'tr.im',
  'shorte.st',
  'adf.ly',            // Ad-focused shortener
  'bit.do',
  'mcaf.ee',           // McAfee shortener
  's.id',
  's2r.co',
  'smu.to',
  'soo.gd',
  'ssl.gstatic.com',   // Google static redirector
  'go.microsoft.com',  // Microsoft link tracking
  'aka.ms',            // Microsoft shortener
  '1url.com',
  '2.gp',
  'bc.vc',
  'budurl.com',
  'cektkp.com',
  'clk.im',
  'cur.lv',
  'db.tt',
  'digbig.com',
  'dy.fi',
  'easyurl.net',
  'fetchurl.com',
  'hex.io',
  'href.li',
  'hurl.it',
  'j.gs',
  'korta.nu',
  'korturl.com',
  'lc-s.co',
  'limex.com',
  'link.zip.net',
  'lru.jp',
  'met.gong.me',
  'migre.me',
  'mirror.im',
  'moourl.com',
  'nav.cx',
  'notlong.com',
  'ok.ax',
  'oo.pe',
  'ping.sg',
  'pnt.me',
  'poprl.com',
  'post.ly',
  'q.gs',
  'qlnk.net',
  'qr.net',
  'qurl.com',
  'redir.ec',
  'redirectme.net',
  'ri.ms',
  'safe.mn',
  'shrink.gs',
  'shrinkster.com',
  'shrt.in',
  'shrtco.de',
  'shw.me',
  'snpurl.biz',
  'sp2.ro',
  'spnotify.com',
  'sqrl.it',
  'starturl.com',
  'surl.co.uk',
  'tny.im',
  'to.ly',
  'traceurl.com',
  'u.to',
  'ub0.cc',
  'url.ie',
  'url4.eu',
  'url5.org',
  'urlborg.com',
  'urlcover.com',
  'urlcut.com',
  'urlenco.de',
  'urlhawk.com',
  'urlhut.com',
  'urlkiss.com',
  'urlot.com',
  'urlpire.com',
  'urls.net',
  'urlshorteningservicefortwitter.com',
  'urlsly.com',
  'urlx.ie',
  'urlz.net',
  'v.ht',
  'vzturl.com',
  'wapurl.co.uk',
  'wipi.es',
  'wl.gd',
  'wp.me',
  'x.co',
  'x.nu',
  'xgd.in',
  'xib.pl',
  'xrl.us',
  'xt3.me',
  'yep.it',
  'yogh.me',
  'yourls.org',
  'yu2.it',
  'yyv.co',
  'z0r.de',
  'zi.ma',
  'zi.pe',
  'zii.biz',
  'zn.my',
  'zxq.net',
];

/**
 * Unwrap a redirector/tracking URL to reveal the actual destination.
 *
 * Detects known redirector patterns (e.g., Gmail's `google.com/url?q=...`,
 * Outlook's `go.microsoft.com/fwlink/?LinkID=...&url=...`) and extracts the
 * true target URL from the relevant query parameter.
 *
 * For known shortener domains (bit.ly, t.co, etc.) that do not expose the
 * target in a query parameter, the original URL is returned since the
 * destination can only be determined by following the redirect (which is
 * not done here for privacy/performance reasons).
 *
 * @param url - The URL to inspect and potentially unwrap.
 * @returns The unwrapped URL if a redirector pattern was detected, otherwise
 *          the original URL unchanged.
 */
export function unwrapRedirectorUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    // Check if this is a known redirector domain
    const isKnownRedirector = KNOWN_REDIRECTOR_DOMAINS.some((domain) => {
      return hostname === domain || hostname.endsWith('.' + domain);
    });

    if (!isKnownRedirector) {
      return url; // Not a known redirector — return unchanged
    }

    // Extract the target URL from common redirect query parameters
    for (const param of REDIRECT_PARAMS) {
      const value = parsed.searchParams.get(param);
      if (value) {
        // The value may itself be a full URL — decode and use it
        try {
          const decoded = decodeURIComponent(value);
          // Validate that it's a proper URL
          new URL(decoded);
          return decoded;
        } catch {
          // The value is not a valid URL — skip this param and try the next
          continue;
        }
      }
    }

    // No valid redirect param found — check for Google's special "url"
    // parameter format: google.com/url?q=https://example.com&...
    // (sometimes encoded as 'q' instead of 'url')
    if (hostname === 'google.com' || hostname.endsWith('.google.com')) {
      const qValue = parsed.searchParams.get('q');
      if (qValue) {
        try {
          const decoded = decodeURIComponent(qValue);
          new URL(decoded);
          return decoded;
        } catch {
          // Not a valid URL — ignore
        }
      }
    }

    // If we got here, it's a known redirector but we couldn't extract a URL
    return url;
  } catch {
    // URL parsing failed — return unchanged
    return url;
  }
}
