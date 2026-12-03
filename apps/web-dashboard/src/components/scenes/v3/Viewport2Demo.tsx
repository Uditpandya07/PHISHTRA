import { useState } from 'react';
import { ShieldAlert, ShieldCheck, Lock } from 'lucide-react';

interface ThreatCase {
  id: string;
  category: 'delivery' | 'bank' | 'proxy' | 'clean';
  title: string;
  url: string;
  targetBrand: string;
  riskScore: number;
  latency: string;
  entropy: number;
  punycodeDecoded: string;
  verdict: 'BLOCKED' | 'SAFE';
  humanReason: string;
  heuristics: string[];
}

const THREAT_CASES: ThreatCase[] = [
  {
    id: '1',
    category: 'delivery',
    title: 'Postal Service SMS Fee Lure',
    url: 'https://usps-post-redelivery-fees.com/tracking?id=940011',
    targetBrand: 'United States Postal Service',
    riskScore: 99.4,
    latency: '1.24 ms',
    entropy: 4.82,
    punycodeDecoded: 'usps-post-redelivery-fees.com (Newly Registered: 18 hours ago)',
    verdict: 'BLOCKED',
    humanReason: 'This site mimics the Postal Service to demand a fake $1.80 redelivery fee and steal your credit card number.',
    heuristics: [
      'Keyword stacking: [usps, post, redelivery, fees]',
      'Domain registration age < 24 hours',
      'Unencrypted credit card submission listener detected',
    ],
  },
  {
    id: '2',
    category: 'bank',
    title: 'SBI Netbanking KYC Phish',
    url: 'https://sbi-rewards-security-login.net/auth/portal',
    targetBrand: 'State Bank of India',
    riskScore: 98.8,
    latency: '1.18 ms',
    entropy: 4.65,
    punycodeDecoded: 'sbi-rewards-security-login.net (Autonomous System: AS-BULLETPROOF)',
    verdict: 'BLOCKED',
    humanReason: 'A fake login page designed to harvest your netbanking credentials and SMS one-time password.',
    heuristics: [
      'Financial entity typosquatting: [sbi, rewards, security]',
      'Subdomain depth > 3 levels',
      'Automated form submission to external unauthorized IP',
    ],
  },
  {
    id: '3',
    category: 'proxy',
    title: 'Evilginx 2FA Proxy Harvester',
    url: 'https://login.microsoftonline-auth2fa.com/kmsi',
    targetBrand: 'Microsoft 365',
    riskScore: 99.7,
    latency: '1.45 ms',
    entropy: 4.91,
    punycodeDecoded: 'microsoftonline-auth2fa.com (Reverse Proxy Tunnel Kit)',
    verdict: 'BLOCKED',
    humanReason: 'An advanced reverse-proxy attack that sits in the middle to hijack your session token even when you use two-factor authentication.',
    heuristics: [
      'Session cookie hijacking relay signature match',
      'Levenshtein distance 1 from login.microsoftonline.com',
      'TLS certificate issuer mismatch (Let’s Encrypt automated bot)',
    ],
  },
  {
    id: '4',
    category: 'clean',
    title: 'Official Google Cloud Console',
    url: 'https://console.cloud.google.com/home/dashboard',
    targetBrand: 'Google LLC',
    riskScore: 0.8,
    latency: '0.62 ms',
    entropy: 3.41,
    punycodeDecoded: 'console.cloud.google.com (Cryptographically Verified eTLD+1)',
    verdict: 'SAFE',
    humanReason: 'Authentic enterprise domain signed by legitimate Google root authority. Zero threat markers detected.',
    heuristics: [
      'Verified corporate eTLD+1 [google.com]',
      'Cryptographic SHA-256 fingerprint verified in local allowlist',
      'Zero anomalous heuristic markers',
    ],
  },
];

export default function Viewport2Demo() {
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'delivery' | 'bank' | 'proxy' | 'clean'>('all');
  const [selectedCase, setSelectedCase] = useState<ThreatCase>(THREAT_CASES[0]);

  const filteredCases = selectedFilter === 'all'
    ? THREAT_CASES
    : THREAT_CASES.filter((c) => c.category === selectedFilter);

  return (
    <section
      style={{
        position: 'relative',
        zIndex: 10,
        padding: '40px 24px 50px',
        maxWidth: '1240px',
        margin: '0 auto',
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: '24px' }}>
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
          INTERACTIVE THREAT FORENSICS LAB
        </span>
        <h2
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(32px, 4.5vw, 56px)',
            fontWeight: 800,
            color: '#ffffff',
            margin: '0 0 16px',
            letterSpacing: '-0.02em',
          }}
        >
          Inspect real zero-day lures in real time.
        </h2>
        <p style={{ color: 'rgba(255, 255, 255, 0.65)', fontSize: '17px', maxWidth: '640px', margin: '0 auto', lineHeight: 1.6 }}>
          Select any live threat vector to see how Phishtra’s on-device heuristics deconstruct deceptive URLs, calculate Shannon entropy, and isolate threats in under 2 milliseconds.
        </p>
      </div>

      {/* 3-Column Interactive Cockpit (From Aura #4) */}
      <div
        className="liquid-glass"
        style={{
          borderRadius: '28px',
          padding: '24px',
          background: 'rgba(5, 9, 22, 0.65)',
          border: '1px solid rgba(0, 240, 255, 0.22)',
          boxShadow: '0 30px 80px rgba(0, 0, 0, 0.6), 0 0 60px rgba(0, 240, 255, 0.12)',
          backdropFilter: 'blur(24px)',
          WebkitBackdropFilter: 'blur(24px)',
        }}
      >
        {/* macOS Style Status Strip */}
        <div
          style={{
            padding: '10px 18px',
            background: 'rgba(3, 7, 16, 0.9)',
            borderRadius: '16px',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src="/phishtra-android-icon.png" alt="Phishtra" width={20} height={20} style={{ objectFit: 'contain', borderRadius: '4px' }} />
            <span style={{ fontSize: '12px', fontFamily: 'var(--font-heading)', fontWeight: 700, letterSpacing: '0.06em', color: '#ffffff' }}>
              PHISHTRA <span style={{ color: '#00e1ff' }}>SHIELD</span>
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '2px 8px',
                borderRadius: '9999px',
                background: 'rgba(0, 225, 255, 0.12)',
                border: '1px solid rgba(0, 225, 255, 0.3)',
                color: '#00e1ff',
                fontSize: '10px',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
              }}
            >
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#00e1ff', boxShadow: '0 0 6px #00e1ff' }} />
              WASM CORE
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
            <span style={{ color: 'var(--primary)' }}>MEMORY: 4.2 MB</span>
            <span style={{ color: 'rgba(255, 255, 255, 0.3)' }}>&bull;</span>
            <span style={{ color: 'var(--success)' }}>CLOUD EGRESS: 0 BYTES</span>
          </div>
        </div>

        {/* 3-Column Cockpit Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '260px 1.1fr 1.3fr',
            gap: '20px',
            alignItems: 'stretch',
          }}
          className="cockpit-3col-grid"
        >
          <style>{`
            @media (max-width: 1024px) {
              .cockpit-3col-grid {
                grid-template-columns: 1fr !important;
              }
            }
          `}</style>

          {/* Column 1: Filter Categories & Counts */}
          <div
            style={{
              padding: '18px',
              borderRadius: '18px',
              background: 'rgba(3, 7, 16, 0.7)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', marginBottom: '8px', letterSpacing: '0.08em' }}>
              Vector Categories
            </span>

            {[
              { id: 'all', label: 'All Threat Vectors', count: '4' },
              { id: 'delivery', label: 'SMS Package Scams', count: '1' },
              { id: 'bank', label: 'Banking Fraud / KYC', count: '1' },
              { id: 'proxy', label: '2FA Reverse Proxies', count: '1' },
              { id: 'clean', label: 'Verified Clean', count: '1' },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => {
                  const catId = cat.id as any;
                  setSelectedFilter(catId);
                  const matching = catId === 'all' ? THREAT_CASES : THREAT_CASES.filter((c) => c.category === catId);
                  if (matching.length > 0) {
                    setSelectedCase(matching[0]);
                  }
                }}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: selectedFilter === cat.id ? 'var(--primary)' : 'transparent',
                  background: selectedFilter === cat.id ? 'var(--primary-glow)' : 'transparent',
                  color: selectedFilter === cat.id ? '#ffffff' : 'rgba(255, 255, 255, 0.7)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '13px',
                  fontWeight: selectedFilter === cat.id ? 700 : 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  textAlign: 'left',
                }}
              >
                <span>{cat.label}</span>
                <span
                  style={{
                    fontSize: '11px',
                    fontFamily: 'var(--font-mono)',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    color: selectedFilter === cat.id ? 'var(--primary)' : 'rgba(255, 255, 255, 0.5)',
                  }}
                >
                  {cat.count}
                </span>
              </button>
            ))}
          </div>

          {/* Column 2: Live Interactive Threat Stream */}
          <div
            style={{
              padding: '18px',
              borderRadius: '18px',
              background: 'rgba(3, 7, 16, 0.7)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.08em' }}>
              Select Stream Item
            </span>

            {filteredCases.map((item) => {
              const isSelected = selectedCase.id === item.id;
              const isDanger = item.verdict === 'BLOCKED';
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedCase(item)}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    border: '1px solid',
                    borderColor: isSelected
                      ? (isDanger ? 'var(--error)' : 'var(--success)')
                      : 'rgba(255, 255, 255, 0.08)',
                    background: isSelected
                      ? (isDanger ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)')
                      : 'rgba(255, 255, 255, 0.02)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#ffffff' }}>
                      {item.title}
                    </span>
                    <span
                      style={{
                        fontSize: '10px',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: isDanger ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                        color: isDanger ? 'var(--error)' : 'var(--success)',
                      }}
                    >
                      {item.verdict}
                    </span>
                  </div>

                  <p style={{ margin: '0 0 6px', fontSize: '11.5px', fontFamily: 'var(--font-mono)', color: 'rgba(255, 255, 255, 0.6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.url}
                  </p>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: 'rgba(255, 255, 255, 0.4)' }}>
                    <span>Target: {item.targetBrand}</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary)' }}>{item.latency}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Column 3: Live Forensic Inspector */}
          <div
            style={{
              padding: '22px',
              borderRadius: '18px',
              background: 'rgba(2, 5, 12, 0.95)',
              border: `1px solid ${selectedCase.verdict === 'BLOCKED' ? 'rgba(239, 68, 68, 0.35)' : 'rgba(16, 185, 129, 0.35)'}`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              {/* Verdict Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {selectedCase.verdict === 'BLOCKED' ? (
                    <ShieldAlert size={20} style={{ color: 'var(--error)' }} />
                  ) : (
                    <ShieldCheck size={20} style={{ color: 'var(--success)' }} />
                  )}
                  <span style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', fontFamily: 'var(--font-heading)' }}>
                    {selectedCase.verdict === 'BLOCKED' ? 'Deflected Threat Forensics' : 'Verified Entity Certificate'}
                  </span>
                </div>

                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '12px',
                    fontWeight: 800,
                    color: selectedCase.verdict === 'BLOCKED' ? 'var(--error)' : 'var(--success)',
                  }}
                >
                  RISK: {selectedCase.riskScore}%
                </span>
              </div>

              {/* Human Plain English Explanation */}
              <p style={{ fontSize: '13.5px', color: 'rgba(255, 255, 255, 0.85)', lineHeight: 1.55, margin: '0 0 16px', background: 'rgba(255, 255, 255, 0.03)', padding: '12px 14px', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                {selectedCase.humanReason}
              </p>

              {/* URL Breakdown & Entropy */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px', fontSize: '11.5px', fontFamily: 'var(--font-mono)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255, 255, 255, 0.6)' }}>
                  <span>Punycode Analysis:</span>
                  <span style={{ color: '#ffffff' }}>{selectedCase.punycodeDecoded}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'rgba(255, 255, 255, 0.6)' }}>
                  <span>Shannon Entropy (H):</span>
                  <span style={{ color: selectedCase.entropy > 4.5 ? 'var(--error)' : 'var(--success)', fontWeight: 700 }}>
                    {selectedCase.entropy} bits/char {selectedCase.entropy > 4.5 ? '(High Deception)' : '(Normal)'}
                  </span>
                </div>
              </div>

              {/* Matched Heuristic Rules */}
              <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '12px' }}>
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>
                  Local Heuristic Triggers:
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {selectedCase.heuristics.map((h, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'rgba(255, 255, 255, 0.85)' }}>
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: selectedCase.verdict === 'BLOCKED' ? 'var(--error)' : 'var(--success)' }} />
                      <span>{h}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Proof Bar */}
            <div
              style={{
                marginTop: '20px',
                paddingTop: '12px',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                color: 'var(--success)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Lock size={12} />
                <span>Zero Cloud Lookups</span>
              </div>
              <span style={{ color: 'var(--primary)' }}>Scan Duration: {selectedCase.latency}</span>
            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
