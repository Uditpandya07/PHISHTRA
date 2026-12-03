import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldCheck, ShieldAlert, CheckCircle2, ChevronDown, ChevronUp, Lock, Zap, Shield, ArrowUpRight } from 'lucide-react';

interface EverydayScenario {
  id: string;
  category: string;
  name: string;
  incomingText: string;
  url: string;
  isThreat: boolean;
  threatTitle: string;
  humanExplanation: string;
  techDetails: {
    rule: string;
    latency: string;
    engine: string;
  };
}

const SCENARIOS: EverydayScenario[] = [
  {
    id: 'package',
    category: 'Delivery Scam',
    name: 'Fake Delivery SMS',
    incomingText: 'USPS Notice: Your package is on hold due to an incomplete address. Pay redelivery fee:',
    url: 'https://usps-post-redelivery-fees.com/tracking',
    isThreat: true,
    threatTitle: 'Fake Delivery Website Blocked',
    humanExplanation: 'This website is pretending to be the official Postal Service to steal your credit card details. Phishtra stopped it in 1.4 milliseconds before the page could load.',
    techDetails: {
      rule: 'pg-rules: Postal impersonation regex & high-entropy domain age < 48h',
      latency: '1.42 ms',
      engine: 'Rust WebAssembly (On-Device Memory)',
    },
  },
  {
    id: 'bank',
    category: 'Banking Lure',
    name: 'Urgent Bank Alert',
    incomingText: 'Security Notice: Your netbanking account has been locked. Verify identity immediately:',
    url: 'https://sbi-rewards-security-login.net/auth',
    isThreat: true,
    threatTitle: 'Bank Credential Stealer Blocked',
    humanExplanation: 'This link is a fake login form designed to harvest your bank password and one-time code. Phishtra blocked it instantly without sending data to any cloud.',
    techDetails: {
      rule: 'pg-features: Banking keyword matrix & unencrypted credential POST',
      latency: '1.18 ms',
      engine: 'Rust WebAssembly (On-Device Memory)',
    },
  },
  {
    id: 'netflix',
    category: 'Account Trap',
    name: 'Streaming Account Hold',
    incomingText: 'Netflix Support: Your monthly subscription payment failed. Update billing to avoid cancellation:',
    url: 'https://netflx-account-renew-auth.com/billing',
    isThreat: true,
    threatTitle: 'Lookalike Website Blocked',
    humanExplanation: 'Notice the missing letter "i" in "netflx". Scammers use typosquatting to impersonate brands you trust. Phishtra caught the character discrepancy instantly.',
    techDetails: {
      rule: 'pg-url: Levenshtein distance 1 from trusted brand [netflix.com]',
      latency: '0.94 ms',
      engine: 'Rust WebAssembly (On-Device Memory)',
    },
  },
  {
    id: 'wikipedia',
    category: 'Trusted Entity',
    name: 'Official Educational Site',
    incomingText: 'Recommended research reading on open-source encryption and cybersecurity standards:',
    url: 'https://en.wikipedia.org/wiki/Computer_security',
    isThreat: false,
    threatTitle: 'Verified Safe Official Website',
    humanExplanation: 'This is an authentic, verified global entity. Zero tracking scripts or suspicious redirects detected. Safe to browse.',
    techDetails: {
      rule: 'pg-policy: Cryptographic SHA-256 match against verified allowlist',
      latency: '0.62 ms',
      engine: 'Rust WebAssembly (On-Device Memory)',
    },
  },
];

// The Exact 32 Bar Heights from the Apogee Specification
const BAR_HEIGHTS = [
  23, 40, 53, 40, 33, 14, 7, 17, 75, 65,
  88, 75, 65, 47, 33, 88, 4, 7, 9, 14,
  95, 65, 79, 37, 7, 40, 17, 20, 62, 47,
  92, 72,
];

export default function PhishtraCockpitMockup() {
  const [activeScenario, setActiveScenario] = useState<EverydayScenario>(SCENARIOS[0]);
  const [showTechTelemetry, setShowTechTelemetry] = useState(false);
  const [mouseTilt, setMouseTilt] = useState({ x: 0, y: 0 });

  const maxBarHeight = Math.max(...BAR_HEIGHTS);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setMouseTilt({ x: x * 3, y: -y * 3 });
  };

  const handleMouseLeave = () => {
    setMouseTilt({ x: 0, y: 0 });
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: '1180px',
        margin: '0 auto',
        perspective: '1200px',
      }}
    >
      <style>{`
        .scenario-pill-btn {
          height: 38px;
          padding: 0 18px;
          border-radius: 999px;
          font-family: var(--font-sans);
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.2s ease;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.03);
          color: var(--text-secondary);
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .scenario-pill-btn:hover {
          border-color: var(--primary);
          color: #ffffff;
          background: rgba(255, 255, 255, 0.07);
        }
        .scenario-pill-btn.active {
          background: var(--primary-glow);
          border-color: var(--primary);
          color: var(--primary);
          font-weight: 700;
          box-shadow: 0 0 18px var(--primary-glow);
        }
        .cockpit-split-grid {
          display: grid;
          grid-template-columns: 1.15fr 0.85fr;
          gap: 28px;
          align-items: stretch;
        }
        @media (max-width: 960px) {
          .cockpit-split-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      {/* Interactive Scenario Selection Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          flexWrap: 'wrap',
          marginBottom: '24px',
        }}
      >
        <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
          Interactive Threat Scenarios:
        </span>
        {SCENARIOS.map((scenario) => (
          <button
            key={scenario.id}
            onClick={() => setActiveScenario(scenario)}
            className={`scenario-pill-btn ${activeScenario.id === scenario.id ? 'active' : ''}`}
          >
            {scenario.name}
          </button>
        ))}
      </div>

      {/* 3D Tilted Cockpit Chassis */}
      <motion.div
        animate={{
          rotateX: mouseTilt.y,
          rotateY: mouseTilt.x,
        }}
        transition={{ type: 'spring', stiffness: 220, damping: 25 }}
        className="liquid-glass"
        style={{
          borderRadius: '28px',
          padding: '24px',
          border: '1px solid rgba(255, 255, 255, 0.12)',
        }}
      >
        {/* Top macOS Browser Frame Header */}
        <div
          style={{
            padding: '12px 18px',
            background: 'rgba(3, 7, 18, 0.9)',
            borderRadius: '16px',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          {/* Traffic Lights & Active Shield Tab */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div style={{ display: 'flex', gap: '7px' }}>
              <div style={{ width: '11px', height: '11px', borderRadius: '50%', backgroundColor: '#ff5f56' }} />
              <div style={{ width: '11px', height: '11px', borderRadius: '50%', backgroundColor: '#ffbd2e' }} />
              <div style={{ width: '11px', height: '11px', borderRadius: '50%', backgroundColor: '#27c93f' }} />
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '5px 14px',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                fontSize: '12px',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-sans)',
                fontWeight: 500,
              }}
            >
              <img src="/phishtra-android-icon.png" alt="Phishtra" width={16} height={16} style={{ objectFit: 'contain' }} />
              <span>Phishtra Smart Shield &bull; Armed</span>
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: 'var(--success)', boxShadow: '0 0 8px var(--success)' }} />
            </div>
          </div>

          {/* Privacy Guarantee Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              color: 'var(--success)',
              background: 'rgba(16, 185, 129, 0.12)',
              padding: '4px 14px',
              borderRadius: '999px',
              border: '1px solid rgba(16, 185, 129, 0.3)',
            }}
          >
            <Lock size={12} />
            <span>100% On-Device &bull; Zero Cloud Egress</span>
          </div>
        </div>

        {/* Address Bar */}
        <div
          style={{
            padding: '10px 18px',
            borderRadius: '14px',
            background: 'rgba(2, 4, 10, 0.9)',
            border: `1px solid ${activeScenario.isThreat ? 'rgba(239, 68, 68, 0.35)' : 'rgba(16, 185, 129, 0.35)'}`,
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px 10px',
            overflow: 'hidden',
            fontFamily: 'var(--font-mono)',
            fontSize: '13px',
          }}
        >
          {activeScenario.isThreat ? (
            <ShieldAlert size={18} style={{ color: 'var(--error)', flexShrink: 0 }} />
          ) : (
            <ShieldCheck size={18} style={{ color: 'var(--success)', flexShrink: 0 }} />
          )}

          <span style={{ color: 'var(--text-muted)' }}>https://</span>
          <span style={{ color: activeScenario.isThreat ? 'var(--error)' : 'var(--text-primary)', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', wordBreak: 'break-all', flex: '1 1 140px' }}>
            {activeScenario.url.replace('https://', '')}
          </span>

          <span
            style={{
              marginLeft: 'auto',
              padding: '3px 10px',
              borderRadius: '6px',
              fontSize: '11px',
              fontWeight: 800,
              fontFamily: 'var(--font-mono)',
              backgroundColor: activeScenario.isThreat ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
              border: `1px solid ${activeScenario.isThreat ? 'var(--error)' : 'var(--success)'}`,
              color: activeScenario.isThreat ? 'var(--error)' : 'var(--success)',
            }}
          >
            {activeScenario.isThreat ? 'THREAT DEFLECTED' : 'VERIFIED SAFE'}
          </span>
        </div>

        {/* Dual Cockpit Grid: Left = Human Protection, Right = Apogee Living Histogram */}
        <div className="cockpit-split-grid">
          
          {/* Left Column: Human Protection Experience */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '20px',
              padding: '24px',
              borderRadius: '20px',
              background: activeScenario.isThreat ? 'rgba(239, 68, 68, 0.04)' : 'rgba(16, 185, 129, 0.04)',
              border: `1px solid ${activeScenario.isThreat ? 'rgba(239, 68, 68, 0.25)' : 'rgba(16, 185, 129, 0.25)'}`,
            }}
          >
            {/* Incoming Simulated Link */}
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '8px',
                  background: 'rgba(0, 240, 255, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--primary)',
                  flexShrink: 0,
                }}
              >
                <Zap size={16} />
              </div>
              <div>
                <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Simulated Incoming Link ({activeScenario.category}):
                </span>
                <p style={{ margin: '2px 0 0 0', fontSize: '13px', color: '#ffffff', lineHeight: 1.4 }}>
                  "{activeScenario.incomingText}"
                </p>
              </div>
            </div>

            {/* Verdict Explanation */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '12px',
                    backgroundColor: activeScenario.isThreat ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                    border: `1px solid ${activeScenario.isThreat ? 'var(--error)' : 'var(--success)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: activeScenario.isThreat ? 'var(--error)' : 'var(--success)',
                    flexShrink: 0,
                  }}
                >
                  {activeScenario.isThreat ? <ShieldAlert size={22} /> : <ShieldCheck size={22} />}
                </div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '20px',
                    fontWeight: 700,
                    color: '#ffffff',
                    margin: 0,
                  }}
                >
                  {activeScenario.threatTitle}
                </h3>
              </div>

              <p style={{ fontSize: '14px', color: 'rgba(255, 255, 255, 0.8)', lineHeight: 1.6, margin: '0 0 18px 0' }}>
                {activeScenario.humanExplanation}
              </p>

              {/* Action Buttons (Apogee 20-27px Breathing Room) */}
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                {activeScenario.isThreat ? (
                  <>
                    <button
                      className="btn-apogee-primary"
                      style={{
                        height: '46px',
                        padding: '0 24px',
                        background: 'var(--error)',
                        color: '#ffffff',
                        boxShadow: '0 4px 20px rgba(239, 68, 68, 0.35)',
                      }}
                    >
                      <Shield size={16} /> Return to Safety
                    </button>
                    <button
                      onClick={() => setShowTechTelemetry(!showTechTelemetry)}
                      className="btn-apogee-ghost"
                      style={{
                        height: '46px',
                        padding: '0 20px',
                        fontSize: '13px',
                      }}
                    >
                      {showTechTelemetry ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      {showTechTelemetry ? 'Hide Forensics' : 'Why was this blocked?'}
                    </button>
                  </>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--success)', fontSize: '14px', fontWeight: 600 }}>
                    <CheckCircle2 size={18} /> Official Verified Domain &bull; Zero Risk Detected
                  </div>
                )}
              </div>
            </div>

            {/* Optional On-Demand Technical Details */}
            <AnimatePresence>
              {showTechTelemetry && activeScenario.isThreat && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  style={{
                    paddingTop: '16px',
                    borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    fontSize: '12px',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                    <span>Rule Match: <strong style={{ color: 'var(--text-primary)' }}>{activeScenario.techDetails.rule}</strong></span>
                    <span>Speed: <strong style={{ color: 'var(--primary)' }}>{activeScenario.techDetails.latency}</strong></span>
                  </div>
                  <div>
                    <span>Execution: <strong style={{ color: 'var(--success)' }}>{activeScenario.techDetails.engine}</strong> (100% In-Memory)</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

          </div>

          {/* Right Column: Apogee-Grade 32-Bar Neural Latency Histogram */}
          <div
            style={{
              padding: '24px sm:32px',
              borderRadius: '20px',
              background: 'rgba(10, 14, 24, 0.65)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            {/* Header */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <p style={{ margin: 0, fontSize: '14px', fontFamily: 'var(--font-sans)', color: 'rgba(255, 255, 255, 0.6)', fontWeight: 500 }}>
                  Neural Execution Latency
                </p>
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--primary)', letterSpacing: '0.05em' }}>
                  WASM IN-MEMORY
                </span>
              </div>

              {/* Amount with Dimmed Cents Span (Apogee Rule) */}
              <div style={{ marginBottom: '10px' }}>
                <span style={{ color: '#ffffff', fontSize: '38px', fontWeight: 700, lineHeight: 1, fontFamily: 'var(--font-mono)' }}>
                  1.42
                </span>
                <span style={{ color: 'rgba(255, 255, 255, 0.25)', fontSize: '38px', fontWeight: 700, lineHeight: 1, fontFamily: 'var(--font-mono)' }}>
                  ms
                </span>
              </div>

              {/* Delta Row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
                <span
                  style={{
                    padding: '4px 8px',
                    borderRadius: '6px',
                    background: 'rgba(16, 185, 129, 0.15)',
                    color: '#34d399',
                    fontSize: '12px',
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '2px',
                  }}
                >
                  <ArrowUpRight size={13} /> +99.2% Faster
                </span>
                <span style={{ color: 'rgba(255, 255, 255, 0.6)', fontSize: '12px' }}>
                  vs. traditional cloud antivirus (240ms)
                </span>
              </div>
            </div>

            {/* Living 32-Bar Animated Histogram Chart Block */}
            <div style={{ position: 'relative', marginTop: '10px' }}>
              
              {/* Vertical Gridlines (20%, 40%, 60%, 80%, 100%) */}
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      width: '1px',
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                      left: `${((i + 1) / 5) * 100}%`,
                    }}
                  />
                ))}
              </div>

              {/* 32 Growing Histogram Bars */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: '2px',
                  height: '90px',
                  position: 'relative',
                  zIndex: 2,
                }}
              >
                {BAR_HEIGHTS.map((h, i) => {
                  const isProjected = i >= 28; // Last 4 bars dimmed per Apogee spec
                  const heightPercent = (h / maxBarHeight) * 100;
                  return (
                    <div
                      key={i}
                      className="animate-bar-grow"
                      style={{
                        flex: 1,
                        borderRadius: '1px',
                        transformOrigin: 'bottom',
                        height: `${heightPercent}%`,
                        backgroundColor: isProjected ? 'rgba(0, 240, 255, 0.2)' : 'var(--primary)',
                        boxShadow: isProjected ? 'none' : '0 0 8px rgba(0, 240, 255, 0.4)',
                        animationDelay: `${600 + i * 25}ms`,
                      }}
                    />
                  );
                })}
              </div>

              {/* Time/Pipeline Axis */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: '12px',
                  fontSize: '10px',
                  fontFamily: 'var(--font-mono)',
                  color: 'rgba(255, 255, 255, 0.6)',
                }}
              >
                <span>pg-url</span>
                <span>pg-features</span>
                <span>pg-rules</span>
                <span style={{ opacity: 0.4 }}>pg-model</span>
                <span style={{ opacity: 0.4 }}>pg-policy</span>
              </div>

            </div>

          </div>

        </div>

      </motion.div>
    </div>
  );
}
