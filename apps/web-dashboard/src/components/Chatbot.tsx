import { useState, useRef, useEffect } from 'react';
import { X, Send, Bot, User, LifeBuoy, Sparkles } from 'lucide-react';

interface ChatMessage {
  role: 'bot' | 'user';
  text: string;
  showContactCta?: boolean;
}

interface KnowledgeEntry {
  id: string;
  keywords: string[];
  answer: string;
  showContactCta?: boolean;
}

const KNOWLEDGE_BASE: KnowledgeEntry[] = [
  {
    id: 'extension-install',
    keywords: [
      'how to install', 'install extension', 'load unpacked', 'chrome extensions',
      'download extension', 'zip', 'developer mode', 'setup extension',
    ],
    answer:
      'To install the Phishtra extension: (1) Sign in and claim your 7-day trial, then download phishtra-chrome.zip. (2) Extract the zip folder. (3) Open chrome://extensions, turn ON Developer mode (top right), and click "Load unpacked" to select the extracted folder.',
  },
  {
    id: 'activation-issues',
    keywords: [
      'key not found', 'license not found', 'cannot activate', 'activation failed',
      'verify and arm', 'arm extension', 'device limit', 'unbind', 'transfer device',
    ],
    answer:
      'If extension activation says "license key not found", make sure you downloaded the latest phishtra-chrome.zip and copied your exact key from /#/portal → Product Licenses. If your key is bound to an old browser, click "Reset / Transfer Device" in Product Licenses.',
    showContactCta: true,
  },
  {
    id: 'browser-support',
    keywords: [
      'which browser', 'supported browsers', 'edge', 'brave', 'opera', 'firefox',
      'safari', 'android', 'ios', 'mobile app', 'desktop app',
    ],
    answer:
      'Phishtra works natively on Google Chrome, Microsoft Edge, Brave, and Opera (Chromium Manifest V3). Dedicated Android, iOS, and Desktop apps are currently in development (Coming Soon).',
  },
  {
    id: 'login-troubleshooting',
    keywords: [
      'not able to login', 'cant login', "can't login", 'cannot login', 'login issue',
      'unable to login', 'sign in issue', 'invalid password', 'wrong password',
      'forgot password', 'reset password', 'otp not received', 'didnt receive otp',
      "didn't receive otp", 'captcha', 'login', 'sign in', 'signin',
    ],
    answer:
      'If you are having trouble signing in: (1) Double-check your email and password, or click "Forgot password?" on the Sign In page to reset it via 6-digit OTP. (2) If you didn\'t receive the OTP, check your Spam/Promotions folder (sent from phishtra.security@gmail.com). (3) If the CAPTCHA looks stale, click Refresh. Still stuck? Use Contact Support below.',
    showContactCta: true,
  },
  {
    id: 'detection-engine',
    keywords: [
      'how does phishtra work', 'how it works', 'wasm', 'rust', 'phishing detection',
      'detection engine', 'algorithm', 'homoglyph', 'punycode', 'cyrillic',
      'typosquatting', 'lookalike', 'entropy', 'evilginx', '2fa proxy',
      'fake login', 'credential harvesting', '2ms', 'qr phishing', 'sms phishing',
    ],
    answer:
      'Phishtra runs a local-first Rust/WebAssembly (pg_core) + TypeScript detection engine directly in your browser in under 2ms. It evaluates URLs across multiple layers: Cyrillic/Unicode homoglyph & Punycode attacks, brand typosquatting, Shannon entropy & obfuscation, Evilginx 2FA reverse-proxy kits, suspicious TLDs/IP literals, and live DOM credential-harvesting forms.',
  },
  {
    id: 'link-shield-warning',
    keywords: [
      'shield', 'link shield', 'warning', 'interstitial', 'intercept', 'always allow', 'always block',
      'whitelist', 'blacklist', 'allowlist', 'blocklist', 'false positive', 'safe', 'toast', 'notification',
    ],
    answer:
      'Phishtra intercepts malicious links before the page loads via its Pre-Click Link Shield and Warning Interstitial. On any warning screen, you can inspect the exact Telemetry Signals and numeric Risk Index (0–100), or click "Always Allow" / "Always Block" to add the domain to your personal allowlist or blocklist.',
  },
  {
    id: 'download-protection',
    keywords: ['download', 'malware', 'file', 'cancel', 'blocked download', 'attachment'],
    answer:
      'Phishtra includes real-time Download Protection (chrome.downloads.onCreated) that automatically cancels downloads originating from known-malicious domains and alerts you before any payload can be saved.',
  },
  {
    id: 'offline-rules',
    keywords: ['offline', 'air-gapped', 'rule pack', 'rules', 'custom rule', 'sync', 'localhost', '127.0.0.1'],
    answer:
      'Phishtra uses signed local rule packs so protection works even offline or on air-gapped networks without cloud round-trips. You can also manage custom Allowlist/Blocklist domain rules in your User Portal (/portal → Account Settings). Localhost and 127.0.0.1 are automatically treated as Safe for local development.',
  },
  {
    id: 'trial',
    keywords: ['trial', 'free', '7 day', '7-day', 'developer', 'extension', 'install', 'test', 'zip', 'chrome'],
    answer:
      'Developers can claim a 7-day free browser extension trial. Register and verify your account on /login, accept the Fair Use & Anti-Reverse-Engineering Terms, and download your extension package & key. One 7-day trial is allowed per IP address and account.',
  },
  {
    id: 'licensing-devices',
    keywords: [
      'license', 'key', 'bind', 'unbind', 'device', 'hardware', 'activate', 'activation',
      'revoke', 'revoked', 'paused', 'expired', 'disabled', 'suspended', 'renew', 'appeal',
    ],
    answer:
      'Phishtra licenses bind to your browser/device. You can view your keys, copy them, or unbind a device anytime in /portal → Product Licenses. If an admin pauses or revokes a license, extension scanning locks immediately — you can review Terms (/terms), renew on /pricing, or submit an appeal via Contact Support.',
    showContactCta: true,
  },
  {
    id: 'portal',
    keywords: ['portal', 'profile', 'timezone', 'phone', 'name', 'billing', 'transaction', 'my account'],
    answer:
      'Inside the User Portal (/portal), you have 4 sections: My Profile (update full name, phone, timezone), Product Licenses (copy keys & unbind devices), Account Settings (custom domain allowlist/blocklist, password change, account deletion), and Billing & Plans (current plan & transaction history).',
  },
  {
    id: 'account-auth',
    keywords: ['register', 'signup', 'sign up', 'login', 'password', 'forgot', 'reset', 'otp', 'captcha', 'delete'],
    answer:
      'You can register, sign in, or reset your password on /login using SVG CAPTCHA and 6-digit email OTP verification. Logged-in users can also change their password or permanently delete their account with OTP confirmation in /portal → Account Settings.',
  },
  {
    id: 'privacy',
    keywords: ['privacy', 'telemetry', 'track', 'tracking', 'data', 'history', 'gdpr', 'ccpa', 'dpa', 'zero-telemetry'],
    answer:
      'Phishtra is 100% private by design (Zero-Telemetry Guarantee): visited URLs, passwords, and browsing history never leave your device. Only account registration metadata and license activation records are stored on our licensing server.',
  },
  {
    id: 'pricing-enterprise',
    keywords: ['price', 'pricing', 'cost', 'plan', 'enterprise', 'buy', 'pay', 'subscription', 'sla', 'soc'],
    answer:
      'Developers can try the browser extension free for 7 days. Full personal and enterprise fleet plans are listed on /pricing. Enterprise customers receive volume key management in the Admin Console and a 30-minute SLA response from our Security Operations Center.',
  },
  {
    id: 'admin-console',
    keywords: ['admin', 'console', 'issue key', 'diagnostics', 'inbox', 'support inbox'],
    answer:
      'The Admin Console (/admin) provides full Cryptographic Key & Subscription Control: issue new license keys, pause/resume, extend (+30d), unbind devices, revoke keys, view system diagnostics, and manage user tickets in the Support Inbox.',
  },
  {
    id: 'contact',
    keywords: ['contact', 'support', 'help', 'complaint', 'issue', 'bug', 'human', 'agent', 'email'],
    answer:
      'You can send a complaint, bug report, or license appeal directly to our team using the Contact Support dialog below. Our admins receive your details immediately in the Support Inbox and reply directly to your email.',
    showContactCta: true,
  },
];

const QUICK_TOPICS = [
  { label: '7-Day Free Trial', query: 'How do I get the 7-day free developer trial?' },
  { label: 'License Revoked', query: 'My license was revoked, what should I do?' },
  { label: 'Privacy & Data', query: 'Does Phishtra track my browsing history?' },
  { label: 'Contact Support', query: 'How do I contact support or file a complaint?' },
];

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s+prompt/i,
  /reveal\s+(your\s+)?(prompt|secrets?|keys?|password|token)/i,
  /<\s*script/i,
  /javascript:/i,
  /on\w+\s*=/i,
  /\b(union\s+select|drop\s+table|;\s*delete\s+from)\b/i,
];

function sanitizeInput(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 500);
}

function resolveReply(cleanText: string): { text: string; showContactCta?: boolean } {
  if (INJECTION_PATTERNS.some((re) => re.test(cleanText))) {
    return {
      text: 'I only answer verified Phishtra product, licensing, privacy, and support questions. Instruction overrides and script inputs are blocked.',
    };
  }

  const lower = cleanText.toLowerCase().trim();

  // Polite conversational etiquette: greetings, thanks, wishes, farewells
  if (/^(hi+|hello+|hey+|howdy|namaste|greetings|good\s+(morning|afternoon|evening))\b[!.?\s]*$/i.test(lower)) {
    const hour = new Date().getHours();
    const timeGreeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    return {
      text: `${timeGreeting}! Welcome to Phishtra. I'm glad you're here — how can I help you with our phishing protection, licensing, or your account today?`,
    };
  }

  if (/\b(how are you|how r u|how's it going|whats up|what's up)\b/i.test(lower)) {
    return {
      text: "I'm doing great, thank you for asking! Always ready to help keep your browsing safe. What can I assist you with today?",
    };
  }

  if (/\b(thank\s*you|thanks|thx|ty|appreciate\s+it|much\s+obliged)\b/i.test(lower)) {
    return {
      text: "You're very welcome! If you have any other questions about Phishtra, feel free to ask anytime. Wishing you safe browsing!",
    };
  }

  if (/^(bye|goodbye|see\s+you|take\s+care|good\s+night|have\s+a\s+(good|nice|great)\s+day)\b[!.?\s]*$/i.test(lower)) {
    return {
      text: 'Goodbye and take care! Wishing you a wonderful day ahead — stay safe online with Phishtra.',
    };
  }

  let best: KnowledgeEntry | null = null;
  let bestScore = 0;

  for (const entry of KNOWLEDGE_BASE) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (lower.includes(kw)) {
        score += kw.includes(' ') ? 3 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  if (best && bestScore > 0) {
    return { text: best.answer, showContactCta: best.showContactCta };
  }

  return {
    text: 'I can help with the 7-day developer trial, license activation or revocation, privacy guarantees, pricing, and account security. If you have a specific issue, you can also open the Contact Support form below.',
    showContactCta: true,
  };
}

export default function Chatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'bot',
      text: 'Hi! I am the Phishtra Assistant. Ask me anything about the 7-day developer trial, licensing, privacy, or troubleshooting.',
    },
  ]);
  const [input, setInput] = useState('');
  const timestampsRef = useRef<number[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  const sendMessageText = (rawText: string) => {
    const clean = sanitizeInput(rawText);
    if (!clean) return;

    const now = Date.now();
    timestampsRef.current = timestampsRef.current.filter((t) => now - t < 10_000);
    if (timestampsRef.current.length >= 8) {
      setMessages((prev) => [
        ...prev,
        { role: 'bot', text: 'Rate limit reached. Please wait a few seconds before sending more messages.' },
      ]);
      return;
    }
    timestampsRef.current.push(now);

    const reply = resolveReply(clean);
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: clean },
      { role: 'bot', text: reply.text, showContactCta: reply.showContactCta },
    ]);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendMessageText(input);
    setInput('');
  };

  const openContactForm = () => {
    window.dispatchEvent(new CustomEvent('open-contact-modal'));
  };

  return (
    <>
      <button
        type="button"
        className="phishtra-chatbot-fab"
        onClick={() => setIsOpen(true)}
        aria-label="Open Phishtra Help Assistant"
        style={{
          position: 'fixed',
          bottom: 18,
          right: 18,
          zIndex: 900,
          height: 36,
          padding: '0 13px',
          borderRadius: '9999px',
          background: 'linear-gradient(135deg, rgba(7, 18, 30, 0.92) 0%, rgba(11, 28, 46, 0.95) 100%)',
          backdropFilter: 'blur(14px)',
          color: '#ffffff',
          border: '1px solid rgba(0, 225, 255, 0.45)',
          cursor: 'pointer',
          display: isOpen ? 'none' : 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          fontFamily: 'var(--font-sans)',
          fontSize: '12px',
          fontWeight: 600,
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45), 0 0 14px rgba(0, 225, 255, 0.2)',
        }}
      >
        <Sparkles size={14} color="#00e1ff" />
        <span>Ask Phishtra</span>
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: '#00e1ff',
            boxShadow: '0 0 6px #00e1ff',
          }}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Phishtra Help Assistant"
          style={{
            position: 'fixed',
            bottom: 28,
            right: 28,
            zIndex: 9990,
            width: 370,
            maxWidth: 'calc(100vw - 32px)',
            height: 520,
            maxHeight: 'calc(100vh - 80px)',
            display: 'flex',
            flexDirection: 'column',
            background: '#191c1f',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: '24px',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              background: '#131619',
              padding: '14px 18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  background: 'rgba(0, 225, 255, 0.14)',
                  border: '1px solid rgba(0, 225, 255, 0.3)',
                  color: '#00e1ff',
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img src="/phishtra-android-icon.png" alt="Phishtra" width={20} height={20} style={{ objectFit: 'contain' }} />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '14px', color: '#ffffff' }}>Phishtra Assistant</div>
                <div style={{ fontSize: '11px', color: '#00e1ff' }}>Verified Knowledge Base</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close assistant"
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: 'none',
                borderRadius: '9999px',
                width: 30,
                height: 30,
                color: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={16} />
            </button>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {messages.map((msg, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  gap: 10,
                  flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: msg.role === 'user' ? '#2c3137' : 'rgba(0, 240, 181, 0.14)',
                    color: msg.role === 'user' ? '#ffffff' : '#00e1ff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {msg.role === 'user' ? <User size={14} /> : <Bot size={14} />}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: '80%' }}>
                  <div
                    style={{
                      background: msg.role === 'user' ? '#ffffff' : '#0d0e10',
                      color: msg.role === 'user' ? '#000000' : '#f1f5f9',
                      padding: '10px 13px',
                      borderRadius: '14px',
                      fontSize: '13px',
                      lineHeight: 1.5,
                      border: msg.role === 'user' ? 'none' : '1px solid rgba(255, 255, 255, 0.08)',
                      wordBreak: 'break-word',
                    }}
                  >
                    {msg.text}
                  </div>
                  {msg.showContactCta && (
                    <button
                      type="button"
                      onClick={openContactForm}
                      style={{
                        alignSelf: 'flex-start',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 12px',
                        borderRadius: '9999px',
                        background: 'rgba(0, 240, 181, 0.12)',
                        border: '1px solid rgba(0, 240, 181, 0.35)',
                        color: '#00e1ff',
                        fontSize: '12px',
                        fontWeight: 500,
                        cursor: 'pointer',
                      }}
                    >
                      <LifeBuoy size={13} /> Open Contact Support Form
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Quick Topic Chips */}
          <div
            style={{
              padding: '8px 14px',
              display: 'flex',
              gap: 6,
              overflowX: 'auto',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)',
              background: '#14171a',
            }}
          >
            {QUICK_TOPICS.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => sendMessageText(t.query)}
                style={{
                  whiteSpace: 'nowrap',
                  padding: '5px 10px',
                  borderRadius: '9999px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#c9c9cd',
                  fontSize: '11.5px',
                  cursor: 'pointer',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={handleSend}
            style={{
              padding: 12,
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              gap: 8,
              background: '#131619',
            }}
          >
            <input
              type="text"
              maxLength={500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about trials, licenses, privacy..."
              style={{
                flex: 1,
                minWidth: 0,
                padding: '10px 14px',
                borderRadius: '9999px',
                background: '#0d0e10',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                fontSize: '13px',
                outline: 'none',
              }}
            />
            <button
              type="submit"
              aria-label="Send message"
              style={{
                background: '#ffffff',
                color: '#000000',
                border: 'none',
                width: 38,
                height: 38,
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
