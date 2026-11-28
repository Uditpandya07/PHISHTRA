import { useState, useRef, useEffect } from 'react';
import { MessageSquare, X, Send, Bot, User, ShieldCheck, LifeBuoy } from 'lucide-react';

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
    id: 'trial',
    keywords: ['trial', 'free', '7 day', '7-day', 'developer', 'download', 'extension', 'install', 'test'],
    answer:
      'Developers can claim a limited-time 7-day free browser extension trial. Register and verify your account on the Sign In page, accept the Fair Use & Anti-Reverse-Engineering Terms, and download your extension key. To keep trials fair, one 7-day trial is allowed per IP address and account.',
  },
  {
    id: 'revoked',
    keywords: ['revoke', 'revoked', 'blocked', 'invalid', 'disabled', 'suspended', 'renew', 'license', 'key'],
    answer:
      'If an administrator revokes your license, the extension locks scanning immediately and displays "License revoked by admin" along with Terms, Contact Support, and Renew options. You can review our Terms at /terms, renew on /pricing, or submit an appeal using the Contact Support form.',
    showContactCta: true,
  },
  {
    id: 'how',
    keywords: ['how', 'work', 'wasm', 'phishing', 'detect', 'block', 'speed', 'ms', 'qr', 'sms', 'lookalike'],
    answer:
      'Phishtra runs locally inside your browser using WebAssembly (WASM) in under 2ms. It checks URLs for lookalike letters (like paypa1.com), suspicious redirects, SMS/QR phishing links, and fake login forms before the page loads.',
  },
  {
    id: 'privacy',
    keywords: ['privacy', 'telemetry', 'track', 'tracking', 'data', 'history', 'gdpr', 'ccpa', 'dpa', 'safe'],
    answer:
      'Phishtra is 100% private by design: visited URLs, passwords, and browsing history never leave your device. Only account registration metadata and license activation records are stored on our licensing server.',
  },
  {
    id: 'account',
    keywords: ['register', 'signup', 'sign up', 'login', 'password', 'forgot', 'reset', 'otp', 'captcha', 'delete'],
    answer:
      'You can register, sign in, or reset your password on /login using SVG CAPTCHA and 6-digit email OTP verification. Logged-in users can also update their profile, change passwords, or permanently delete their account inside the User Portal (/portal).',
  },
  {
    id: 'pricing',
    keywords: ['price', 'pricing', 'cost', 'plan', 'enterprise', 'buy', 'pay', 'subscription'],
    answer:
      'Developers can currently try the browser extension free for 7 days. Full personal and enterprise fleet plans are listed on /pricing, with volume key management in the Admin Console.',
  },
  {
    id: 'contact',
    keywords: ['contact', 'support', 'help', 'complaint', 'issue', 'bug', 'human', 'agent', 'email', 'appeal'],
    answer:
      'You can send a complaint, bug report, or license appeal directly to our team using the Contact Support dialog below. Our admins receive your details immediately and can reply directly to your email.',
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

  const lower = cleanText.toLowerCase();
  let best: KnowledgeEntry | null = null;
  let bestScore = 0;

  for (const entry of KNOWLEDGE_BASE) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (lower.includes(kw)) score += 1;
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
        onClick={() => setIsOpen(true)}
        aria-label="Open Phishtra Help Assistant"
        style={{
          position: 'fixed',
          bottom: 28,
          right: 28,
          zIndex: 9990,
          width: 56,
          height: 56,
          borderRadius: '50%',
          background: '#ffffff',
          color: '#000000',
          border: 'none',
          cursor: 'pointer',
          display: isOpen ? 'none' : 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)',
        }}
      >
        <MessageSquare size={24} />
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
                  background: 'rgba(0, 240, 181, 0.14)',
                  border: '1px solid rgba(0, 240, 181, 0.3)',
                  color: '#00f0b5',
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShieldCheck size={17} />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '14px', color: '#ffffff' }}>Phishtra Assistant</div>
                <div style={{ fontSize: '11px', color: '#00f0b5' }}>Verified Knowledge Base</div>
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
                    color: msg.role === 'user' ? '#ffffff' : '#00f0b5',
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
                        color: '#00f0b5',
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
