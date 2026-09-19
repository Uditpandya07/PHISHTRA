import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ShieldCheck, ShieldAlert, Lock } from 'lucide-react';

const THREAT_ROW_1 = [
  { url: 'https://xn--pple-43d.com', label: 'Cyrillic Homoglyph Attack', tag: 'BLOCKED', latency: '0.12ms' },
  { url: 'https://sbi-rewards-claim.net', label: 'Banking Credential Lure', tag: 'DEFLECTED', latency: '0.34ms' },
  { url: 'https://login.microsoft-sync2fa.com', label: 'Evilginx 2FA Proxy Kit', tag: 'ISOLATED', latency: '0.45ms' },
  { url: 'https://usps-post-redelivery.org', label: 'SMS Delivery Fee Scam', tag: 'BLOCKED', latency: '0.22ms' },
  { url: 'https://netflx-account-verify.info', label: 'Brand Typosquatting', tag: 'NEUTRALIZED', latency: '0.18ms' },
  { url: 'https://chase-security-alert-otp.com', label: 'OTP Interception Tunnel', tag: 'BLOCKED', latency: '0.51ms' },
];

const SAFE_ROW_2 = [
  { url: 'https://paypal.com', label: 'PayPal Inc.', tag: 'VERIFIED', latency: '0.00ms' },
  { url: 'https://apple.com', label: 'Apple Inc.', tag: 'ALLOWLIST', latency: '0.00ms' },
  { url: 'https://sbi.co.in', label: 'State Bank of India', tag: 'TRUSTED', latency: '0.00ms' },
  { url: 'https://netflix.com', label: 'Netflix Inc.', tag: 'ALLOWLIST', latency: '0.00ms' },
  { url: 'https://github.com', label: 'GitHub LLC', tag: 'VERIFIED', latency: '0.00ms' },
  { url: 'https://google.com', label: 'Google LLC', tag: 'ALLOWLIST', latency: '0.00ms' },
];

export default function ThreatMarqueeManifesto() {
  const sectionRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });

  // Bi-directional marquee offsets (from Jack #2)
  const xRow1 = useTransform(scrollYProgress, [0, 1], [-40, 40]);
  const xRow2 = useTransform(scrollYProgress, [0, 1], [40, -40]);

  // Character-by-character scrub text
  const manifestoText = "Every link you click is evaluated in local memory in under 2 milliseconds. Your passwords, private messages, and browsing history never leave your device. Ever.";
  const words = manifestoText.split(' ');

  return (
    <section
      ref={sectionRef}
      style={{
        padding: '40px 0 30px',
        position: 'relative',
        zIndex: 10,
        overflow: 'hidden',
        background: 'transparent',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
      }}
    >
      <div style={{ maxWidth: '1240px', margin: '0 auto', padding: '0 24px', textAlign: 'center', marginBottom: '20px' }}>
        <span
          style={{
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            textTransform: 'uppercase',
            letterSpacing: '0.12em',
            color: 'var(--primary)',
            background: 'var(--primary-glow)',
            padding: '5px 14px',
            borderRadius: '999px',
            border: '1px solid var(--primary)',
            display: 'inline-block',
            marginBottom: '16px',
          }}
        >
          LIVE PRE-CLICK DEFENSE IN ACTION
        </span>
        <h2
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(28px, 4.2vw, 48px)',
            fontWeight: 800,
            color: '#ffffff',
            margin: '0 0 14px 0',
          }}
        >
          Deflecting Zero-Day Threats In Real Time
        </h2>
        <p style={{ color: 'rgba(255, 255, 255, 0.65)', fontSize: '16px', maxWidth: '600px', margin: '0 auto' }}>
          Watch real-world malicious lures get neutralized on-device while official entities are verified instantaneously.
        </p>
      </div>

      {/* Marquee Wrapper Container (Prevents Document Horizon Expansion & Video Background Zooming) */}
      <div style={{ width: '100%', overflow: 'hidden', position: 'relative' }}>
        {/* Row 1: Deflected Threats (Glides Right on scroll) */}
        <motion.div
          style={{
            display: 'flex',
            gap: '16px',
            x: xRow1,
            width: 'max-content',
            marginBottom: '16px',
          }}
        >
          {[...THREAT_ROW_1, ...THREAT_ROW_1].map((item, idx) => (
            <div
              key={idx}
              className="liquid-glass"
              style={{
                padding: '12px 18px',
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                minWidth: '270px',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                background: 'rgba(10, 14, 24, 0.7)',
              }}
            >
              <div
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '8px',
                  background: 'rgba(239, 68, 68, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--error)',
                  flexShrink: 0,
                }}
              >
                <ShieldAlert size={15} />
              </div>
              <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontSize: '10.5px', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--error)' }}>
                    [{item.tag}] {item.latency}
                  </span>
                </div>
                <p style={{ margin: '2px 0 0', fontSize: '11.5px', color: '#ffffff', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.url}
                </p>
                <span style={{ fontSize: '9.5px', color: 'rgba(255, 255, 255, 0.5)' }}>{item.label}</span>
              </div>
            </div>
          ))}
        </motion.div>

        {/* Row 2: Verified Safe Allowlist (Glides Left on scroll) */}
        <motion.div
          style={{
            display: 'flex',
            gap: '16px',
            x: xRow2,
            width: 'max-content',
            marginBottom: '40px',
          }}
        >
          {[...SAFE_ROW_2, ...SAFE_ROW_2].map((item, idx) => (
            <div
              key={idx}
              className="liquid-glass"
              style={{
                padding: '12px 18px',
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                minWidth: '270px',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                background: 'rgba(10, 14, 24, 0.7)',
              }}
            >
              <div
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '8px',
                  background: 'rgba(16, 185, 129, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--success)',
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={15} />
              </div>
              <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontSize: '10.5px', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--success)' }}>
                    [{item.tag}] {item.latency}
                  </span>
                </div>
                <p style={{ margin: '2px 0 0', fontSize: '11.5px', color: '#ffffff', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.url}
                </p>
                <span style={{ fontSize: '9.5px', color: 'rgba(255, 255, 255, 0.5)' }}>{item.label}</span>
              </div>
            </div>
          ))}
        </motion.div>
      </div>

      {/* Character-by-Character Scroll-Scrubbed Privacy Manifesto (from Jack #2 & NovaAI #7) */}
      <div
        style={{
          maxWidth: '880px',
          margin: '0 auto',
          padding: '24px 24px 10px',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 16px',
            borderRadius: '999px',
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#34d399',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            marginBottom: '28px',
          }}
        >
          <Lock size={14} />
          <span>ZERO CLOUD TELEMETRY MANIFESTO</span>
        </div>

        <p
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(24px, 3.8vw, 44px)',
            fontWeight: 700,
            lineHeight: 1.35,
            color: '#ffffff',
            margin: 0,
            letterSpacing: '-0.02em',
          }}
        >
          {words.map((word, i) => (
            <span
              key={i}
              style={{
                display: 'inline-block',
                marginRight: '0.25em',
                color: i < words.length * 0.7 ? '#ffffff' : 'var(--primary)',
                opacity: 0.95,
              }}
            >
              {word}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}
