import { useRef } from 'react';
import { Lock, Globe, CheckCircle2, Zap, Sparkles } from 'lucide-react';

interface PillarData {
  index: string;
  tag: string;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  metricNumber: string;
  metricLabel: string;
  icon: React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties }>;
  glowColor: string;
}

const PILLARS: PillarData[] = [
  {
    index: '01',
    tag: 'PRE-CLICK NEURAL INTERCEPTION',
    title: 'Neutralize Threats Before The Socket Connects',
    subtitle: 'Evaluation occurs in local browser memory in under 2 milliseconds.',
    description: 'Traditional security waits until after your browser has sent an HTTP request to malicious servers, giving attackers your IP address and device fingerprint. Phishtra intercepts URLs at the event hook level, parsing lexical entropy and homoglyphs before the first byte leaves your NIC.',
    highlights: [
      'Sub-2ms evaluation in local WebAssembly',
      'Homoglyph and Punycode Unicode expansion',
      'Zero battery drain & zero page rendering delay',
      'Catches brand lookalikes blacklists have never seen',
    ],
    metricNumber: '1.42ms',
    metricLabel: 'Average Local Scan Latency',
    icon: Zap,
    glowColor: 'rgba(0, 240, 255, 0.25)',
  },
  {
    index: '02',
    tag: '100% AIR-GAPPED PRIVACY',
    title: 'Your Private Data Never Leaves Your Device',
    subtitle: 'Zero cloud relays. Zero centralized logs. Cryptographically verifiable.',
    description: 'Your browsing history is sacred. Unlike commercial extensions that monetize user clickstreams or store URLs in centralized cloud databases, Phishtra contains a complete offline heuristic model signed with Ed25519 cryptography. Turn off your Wi-Fi—Phishtra still protects you.',
    highlights: [
      '0.00 KB network egress to cloud security servers',
      'Zero cookies, zero analytics trackers, zero telemetry',
      'Ed25519 cryptographically signed offline rulepacks',
      'Compliant with strict GDPR, HIPAA, and Zero-Trust standards',
    ],
    metricNumber: '0 Bytes',
    metricLabel: 'Cloud Telemetry Egress',
    icon: Lock,
    glowColor: 'rgba(16, 185, 129, 0.25)',
  },
  {
    index: '03',
    tag: 'UNIVERSAL PLATFORM SHIELD',
    title: 'Uniform Defense Across All Your Devices',
    subtitle: 'Chrome, Safari, Edge, Firefox, Android, and iOS.',
    description: 'Phishing doesn’t stop at your laptop. Scammers target SMS delivery notifications, banking QR codes, and messaging apps on your phone. Phishtra delivers a single cohesive protection ecosystem so your entire digital life is shielded wherever you click.',
    highlights: [
      'Chromium extensions (Chrome, Edge, Brave, Opera)',
      'Native Safari App Extension for macOS and iOS',
      'Android Accessibility Pre-Click SMS & Browser Sentinel',
      'Unified cross-device policy synchronization',
    ],
    metricNumber: '6 Platforms',
    metricLabel: 'Uniform Ecosystem Coverage',
    icon: Globe,
    glowColor: 'rgba(121, 40, 202, 0.25)',
  },
];

function StickyCard({ pillar, index }: { pillar: PillarData; index: number }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const Icon = pillar.icon;

  return (
    <div
      ref={cardRef}
      style={{
        position: 'sticky',
        top: `calc(110px + ${index * 24}px)`,
        marginBottom: '48px',
        zIndex: index + 1,
      }}
    >
      <div
        className="liquid-glass"
        style={{
          borderRadius: '32px',
          padding: '48px 40px',
          background: 'rgba(8, 12, 22, 0.92)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          boxShadow: `0 30px 80px rgba(0, 0, 0, 0.6), 0 0 40px ${pillar.glowColor}`,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Background Subtle Gradient Glow */}
        <div
          style={{
            position: 'absolute',
            top: '-20%',
            right: '-10%',
            width: '450px',
            height: '450px',
            borderRadius: '50%',
            background: pillar.glowColor,
            filter: 'blur(90px)',
            pointerEvents: 'none',
          }}
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.2fr 0.8fr',
            gap: '40px',
            alignItems: 'center',
            position: 'relative',
            zIndex: 2,
          }}
          className="sticky-pillar-grid"
        >
          <style>{`
            @media (max-width: 900px) {
              .sticky-pillar-grid {
                grid-template-columns: 1fr !important;
                gap: 28px !important;
              }
            }
          `}</style>

          {/* Left Column: Core Narrative */}
          <div>
            {/* Header Badge */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '14px',
                  fontWeight: 800,
                  color: 'var(--primary)',
                  padding: '4px 12px',
                  borderRadius: '8px',
                  background: 'rgba(0, 240, 255, 0.12)',
                  border: '1px solid rgba(0, 240, 255, 0.3)',
                }}
              >
                PILLAR {pillar.index}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  letterSpacing: '0.1em',
                  color: 'rgba(255, 255, 255, 0.6)',
                }}
              >
                {pillar.tag}
              </span>
            </div>

            <h3
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(26px, 3.2vw, 42px)',
                fontWeight: 800,
                color: '#ffffff',
                lineHeight: 1.15,
                margin: '0 0 14px',
                letterSpacing: '-0.02em',
              }}
            >
              {pillar.title}
            </h3>

            <p style={{ color: 'rgba(255, 255, 255, 0.72)', fontSize: '15.5px', lineHeight: 1.65, margin: '0 0 24px' }}>
              {pillar.description}
            </p>

            {/* Feature Checklist */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {pillar.highlights.map((h, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', color: '#ffffff' }}>
                  <CheckCircle2 size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                  <span>{h}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: High-Grade Visual Metric Display */}
          <div
            style={{
              padding: '36px 32px',
              borderRadius: '24px',
              background: 'rgba(3, 6, 14, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              alignItems: 'center',
              textAlign: 'center',
              boxShadow: 'inset 0 1px 1px rgba(255, 255, 255, 0.1)',
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '18px',
                background: pillar.glowColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                marginBottom: '20px',
                boxShadow: `0 0 25px ${pillar.glowColor}`,
              }}
            >
              <Icon size={32} />
            </div>

            <div style={{ marginBottom: '14px' }}>
              <span
                style={{
                  fontSize: 'clamp(36px, 4vw, 54px)',
                  fontWeight: 800,
                  color: '#ffffff',
                  fontFamily: 'var(--font-mono)',
                  lineHeight: 1,
                  letterSpacing: '-0.03em',
                }}
              >
                {pillar.metricNumber}
              </span>
              <p style={{ margin: '8px 0 0', fontSize: '13px', color: 'rgba(255, 255, 255, 0.6)', fontFamily: 'var(--font-sans)' }}>
                {pillar.metricLabel}
              </p>
            </div>

            <div
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                fontSize: '12px',
                fontFamily: 'var(--font-mono)',
                color: 'var(--primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <Sparkles size={14} />
              <span>ACTIVE ARCHITECTURAL STANDARD</span>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

export default function StickyPillars() {
  return (
    <section
      style={{
        position: 'relative',
        zIndex: 12,
        padding: '40px 24px 40px',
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
          THE THREE PILLARS OF ZERO TRUST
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
          Engineered for an uncompromised web.
        </h2>
        <p style={{ color: 'rgba(255, 255, 255, 0.65)', fontSize: '17px', maxWidth: '640px', margin: '0 auto', lineHeight: 1.6 }}>
          Explore the three core architectural foundations that guarantee lightning speed, complete privacy, and continuous protection.
        </p>
      </div>

      <div>
        {PILLARS.map((pillar, index) => (
          <StickyCard key={pillar.index} pillar={pillar} index={index} />
        ))}
      </div>
    </section>
  );
}
