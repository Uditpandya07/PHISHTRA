import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  Audio,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
  Easing,
  Img,
  staticFile,
} from 'remotion';
import {
  ShieldAlert,
  ShieldCheck,
  Shield,
  Lock,
  Cpu,
  Globe,
  ScanLine,
  FileCode2,
  MousePointer2,
  CloudOff,
  Server,
  Download,
  CheckCircle2,
  XCircle,
  ArrowRight,
  KeyRound,
  SlidersHorizontal,
} from 'lucide-react';

const FONT_HEADING = "'Space Grotesk', 'Inter', system-ui, sans-serif";
const FONT_SANS = "'Inter', system-ui, sans-serif";
const FONT_MONO = "'JetBrains Mono', ui-monospace, monospace";

const FontLoader: React.FC = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap');
  `}</style>
);

// ============================================================================
// BEAT 1: THE REAL-WORLD THREAT (0.0s - 4.0s | Frames 0 - 240)
// Split editorial composition: urgent message on left + 3D stacked threat cards
// ============================================================================
const THREAT_CARDS = [
  {
    tag: 'HOMOGLYPH LOOKALIKE',
    title: 'Apple ID Security Alert',
    url: 'https://xn--pple-43d.com/verify',
    detail: 'Cyrillic "а" spoofed inside domain',
    color: '#f87171',
    delay: 18,
    yOffset: -115,
    zRot: -2,
  },
  {
    tag: '2FA PROXY KIT',
    title: 'Sign in to view Invoice_Q4.pdf',
    url: 'https://login.microsoft-sync2fa.com',
    detail: 'Reverse-proxy session cookie relay',
    color: '#fb923c',
    delay: 34,
    yOffset: 15,
    zRot: 1.5,
  },
  {
    tag: 'CREDENTIAL HARVESTER',
    title: 'Bank KYC Update Required',
    url: 'https://sbi-rewards-claim.net/kyc',
    detail: 'Cross-host password exfiltration',
    color: '#f87171',
    delay: 50,
    yOffset: 145,
    zRot: -1,
  },
];

const Beat1ThreatHook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const textIn = spring({ frame, fps, config: { damping: 18, stiffness: 90 } });
  const exit = interpolate(frame, [218, 240], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const camDrift = interpolate(frame, [0, 240], [1, 1.04]);

  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(circle at 28% 50%, #0d192b 0%, #050810 68%, #020308 100%)',
        padding: '0 110px',
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 60,
        opacity: exit,
        transform: `scale(${camDrift})`,
      }}
    >
      {/* Subtle architectural grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `
            linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px)
          `,
          backgroundSize: '64px 64px',
        }}
      />

      {/* Left: Direct, Urgent Message */}
      <div
        style={{
          flex: 1,
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          opacity: textIn,
          transform: `translateY(${interpolate(textIn, [0, 1], [32, 0])}px)`,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            alignSelf: 'flex-start',
            padding: '8px 16px',
            borderRadius: 9999,
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            fontFamily: FONT_MONO,
            fontSize: 15,
            fontWeight: 700,
            color: '#f87171',
          }}
        >
          <ShieldAlert size={16} /> MODERN PHISHING BYPASSES BLOCKLISTS
        </div>

        <div
          style={{
            fontFamily: FONT_HEADING,
            fontSize: 82,
            fontWeight: 700,
            lineHeight: 1.04,
            letterSpacing: '-0.035em',
            color: '#ffffff',
          }}
        >
          One wrong click
          <br />
          <span style={{ color: '#00e1ff' }}>costs everything.</span>
        </div>

        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: 25,
            color: 'rgba(255, 255, 255, 0.72)',
            lineHeight: 1.5,
            maxWidth: 640,
          }}
        >
          Lookalike domains and 2FA proxy kits spin up in seconds—long before cloud blocklists ever know they exist.
        </div>
      </div>

      {/* Right: 3D Stacked Threat Feed */}
      <div
        style={{
          width: 680,
          height: 620,
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          perspective: 1200,
          zIndex: 2,
        }}
      >
        {THREAT_CARDS.map((card) => {
          const cardIn = spring({ frame: frame - card.delay, fps, config: { damping: 18, stiffness: 88 } });
          return (
            <div
              key={card.url}
              style={{
                position: 'absolute',
                width: 620,
                padding: '24px 28px',
                borderRadius: 18,
                background: 'rgba(11, 16, 28, 0.94)',
                border: '1px solid rgba(239, 68, 68, 0.32)',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
                opacity: cardIn,
                transform: `translateY(${card.yOffset + interpolate(cardIn, [0, 1], [60, 0])}px) rotateY(-8deg) rotateZ(${card.zRot}deg)`,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
                <span style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 700, color: card.color }}>
                  {card.tag}
                </span>
                <span style={{ fontFamily: FONT_HEADING, fontSize: 22, fontWeight: 700, color: '#ffffff' }}>
                  {card.title}
                </span>
                <span style={{ fontFamily: FONT_MONO, fontSize: 16, color: '#cbd5e1' }}>
                  {card.url}
                </span>
                <span style={{ fontFamily: FONT_SANS, fontSize: 14, color: '#94a3b8' }}>
                  {card.detail}
                </span>
              </div>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShieldAlert size={24} color="#f87171" />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// BEAT 2: PHISHTRA IN LIVE ACTION (4.0s - 9.5s | Frames 240 - 570)
// 3D Browser with tabs, extension toolbar, cursor click -> scanner wipe ->
// Phishtra's full Warning Interstitial with Risk Index & matched telemetry
// ============================================================================
const Beat2LiveIntercept: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const winIn = spring({ frame, fps, config: { damping: 18, stiffness: 88 } });
  const cursorX = interpolate(frame, [42, 112], [440, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const cursorY = interpolate(frame, [42, 112], [250, 102], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const cursorScale = interpolate(frame, [113, 119, 126], [1, 0.8, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ripple = interpolate(frame, [115, 150], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const scanX = interpolate(frame, [130, 188], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.25, 1, 0.5, 1),
  });
  const isBlocked = frame >= 165;
  const shieldIn = spring({ frame: frame - 165, fps, config: { damping: 16, stiffness: 110 } });

  const rotY = interpolate(frame, [0, 330], [-8, -2]);
  const rotX = interpolate(frame, [0, 330], [6, 2]);
  const camScale = interpolate(frame, [0, 330], [0.97, 1.03]);

  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(circle at 50% 42%, #0c192d 0%, #050810 74%)',
        justifyContent: 'center',
        alignItems: 'center',
        perspective: 1600,
      }}
    >
      {/* 3D Browser Window */}
      <div
        style={{
          width: 1360,
          height: 760,
          borderRadius: 22,
          background: '#0b101b',
          border: isBlocked ? '1px solid rgba(239, 68, 68, 0.5)' : '1px solid rgba(255, 255, 255, 0.16)',
          boxShadow: '0 45px 120px rgba(0, 0, 0, 0.8)',
          overflow: 'hidden',
          position: 'relative',
          opacity: winIn,
          transform: `scale(${camScale}) rotateX(${rotX}deg) rotateY(${rotY}deg) translateY(${interpolate(winIn, [0, 1], [50, 0])}px)`,
        }}
      >
        {/* Tab Strip */}
        <div
          style={{
            height: 46,
            background: '#060911',
            display: 'flex',
            alignItems: 'flex-end',
            padding: '0 18px',
            gap: 8,
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
          }}
        >
          <div style={{ display: 'flex', gap: 8, alignSelf: 'center', marginRight: 14 }}>
            <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#475569' }} />
            <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#475569' }} />
            <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#475569' }} />
          </div>
          <div style={{ padding: '8px 18px', borderRadius: '10px 10px 0 0', background: '#0e1525', color: '#94a3b8', fontFamily: FONT_SANS, fontSize: 13 }}>
            Inbox (3)
          </div>
          <div
            style={{
              padding: '8px 20px',
              borderRadius: '10px 10px 0 0',
              background: '#131c2e',
              color: isBlocked ? '#f87171' : '#ffffff',
              fontFamily: FONT_SANS,
              fontSize: 13,
              fontWeight: 600,
              borderTop: isBlocked ? '2px solid #f87171' : '2px solid #00e1ff',
            }}
          >
            {isBlocked ? 'Blocked by Phishtra' : 'Account Verification'}
          </div>
        </div>

        {/* Address Bar + Extension Toolbar */}
        <div
          style={{
            height: 54,
            background: '#0e1525',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            padding: '0 20px',
            gap: 16,
          }}
        >
          <div
            style={{
              flex: 1,
              height: 36,
              borderRadius: 9999,
              background: '#060911',
              border: isBlocked ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(255, 255, 255, 0.1)',
              display: 'flex',
              alignItems: 'center',
              padding: '0 16px',
              gap: 10,
              fontFamily: FONT_MONO,
              fontSize: 16,
              color: isBlocked ? '#f87171' : '#e2e8f0',
            }}
          >
            <Lock size={14} color={isBlocked ? '#f87171' : '#64748b'} />
            <span>https://xn--pple-43d.com/auth/login</span>
          </div>

          {/* Phishtra Extension Badge in Toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: 9999,
              background: isBlocked ? 'rgba(239, 68, 68, 0.16)' : 'rgba(0, 225, 255, 0.14)',
              border: isBlocked ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(0, 225, 255, 0.4)',
              fontFamily: FONT_MONO,
              fontSize: 13,
              fontWeight: 700,
              color: isBlocked ? '#f87171' : '#00e1ff',
            }}
          >
            <Shield size={15} />
            {isBlocked ? 'THREAT BLOCKED' : 'PHISHTRA ON'}
          </div>
        </div>

        {/* Viewport Content */}
        <div
          style={{
            height: 660,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 40,
            position: 'relative',
          }}
        >
          {!isBlocked ? (
            <div
              style={{
                width: 540,
                padding: 40,
                borderRadius: 20,
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
              }}
            >
              <div style={{ fontFamily: FONT_HEADING, fontSize: 28, fontWeight: 700, color: '#ffffff' }}>
                Verify your account credentials
              </div>
              <div style={{ fontFamily: FONT_SANS, fontSize: 16, color: '#94a3b8' }}>
                Enter your email and password to unlock access.
              </div>
              <div style={{ padding: '14px 16px', borderRadius: 10, background: '#070b14', border: '1px solid rgba(255,255,255,0.1)', fontFamily: FONT_MONO, fontSize: 15, color: '#cbd5e1' }}>
                alex.mercer@company.com
              </div>
              <div style={{ padding: '14px 16px', borderRadius: 10, background: '#070b14', border: '1px solid rgba(255,255,255,0.1)', fontFamily: FONT_MONO, fontSize: 15, color: '#64748b' }}>
                ••••••••••••
              </div>
              <div
                style={{
                  marginTop: 4,
                  padding: '15px 24px',
                  borderRadius: 12,
                  background: '#2563eb',
                  color: '#ffffff',
                  fontFamily: FONT_SANS,
                  fontSize: 17,
                  fontWeight: 600,
                  textAlign: 'center',
                  position: 'relative',
                }}
              >
                Sign In Securely
                {ripple > 0 && ripple < 1 && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: -ripple * 26,
                      borderRadius: 16,
                      border: '2px solid rgba(0, 225, 255, 0.85)',
                      opacity: 1 - ripple,
                    }}
                  />
                )}
              </div>
            </div>
          ) : (
            /* Real Phishtra Warning Interstitial UI */
            <div
              style={{
                width: 1120,
                padding: 40,
                borderRadius: 20,
                background: 'linear-gradient(135deg, #160c14 0%, #0b101b 100%)',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                display: 'grid',
                gridTemplateColumns: '1.1fr 0.9fr',
                gap: 36,
                opacity: shieldIn,
                transform: `scale(${interpolate(shieldIn, [0, 1], [0.92, 1])})`,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18, justifyContent: 'center' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, color: '#f87171', fontFamily: FONT_MONO, fontSize: 14, fontWeight: 700 }}>
                  <ShieldAlert size={20} /> PHISHTRA PRE-CLICK INTERCEPT
                </div>
                <div style={{ fontFamily: FONT_HEADING, fontSize: 42, fontWeight: 700, color: '#ffffff', lineHeight: 1.1 }}>
                  Deceptive Login Page Blocked
                </div>
                <div style={{ fontFamily: FONT_SANS, fontSize: 18, color: '#cbd5e1', lineHeight: 1.55 }}>
                  This page impersonates a trusted brand using lookalike characters and requests credentials over an untrusted host.
                </div>
                <div style={{ display: 'flex', gap: 14, marginTop: 8 }}>
                  <div style={{ padding: '14px 26px', borderRadius: 9999, background: '#00e1ff', color: '#040812', fontFamily: FONT_SANS, fontSize: 16, fontWeight: 700 }}>
                    Back to Safety
                  </div>
                  <div style={{ padding: '14px 22px', borderRadius: 9999, border: '1px solid rgba(255,255,255,0.16)', color: '#94a3b8', fontFamily: FONT_SANS, fontSize: 15 }}>
                    Inspect Signals
                  </div>
                </div>
              </div>

              <div
                style={{
                  padding: 26,
                  borderRadius: 16,
                  background: 'rgba(6, 9, 17, 0.85)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 12 }}>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: '#94a3b8' }}>LOCAL RISK INDEX</span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 28, fontWeight: 700, color: '#f87171' }}>96 / 100</span>
                </div>
                {[
                  { code: 'HOMOGLYPH_SKELETON', desc: 'xn--pple-43d.com mimics apple.com' },
                  { code: 'CREDENTIAL_FORM_MATCH', desc: 'Password input on unverified host' },
                  { code: 'LOCAL_WASM_VERDICT', desc: 'Blocked in browser memory (0 B sent)' },
                ].map((sig) => (
                  <div key={sig.code} style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 700, color: '#00e1ff' }}>{sig.code}</div>
                    <div style={{ fontFamily: FONT_SANS, fontSize: 14, color: '#cbd5e1', marginTop: 3 }}>{sig.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {frame < 164 && (
            <div
              style={{
                position: 'absolute',
                transform: `translate(${cursorX}px, ${cursorY}px) scale(${cursorScale})`,
                zIndex: 30,
                filter: 'drop-shadow(0 8px 16px rgba(0,0,0,0.6))',
              }}
            >
              <MousePointer2 size={38} fill="#ffffff" color="#050810" strokeWidth={1.8} />
            </div>
          )}
        </div>

        {/* Vertical Scanner Wipe */}
        {scanX > 0 && scanX < 1 && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${scanX * 100}%`,
              width: 6,
              background: '#00e1ff',
              boxShadow: '0 0 42px 14px rgba(0, 225, 255, 0.7)',
              zIndex: 40,
            }}
          />
        )}
      </div>

      {/* Bottom Caption */}
      <div style={{ position: 'absolute', bottom: 42, fontFamily: FONT_HEADING, fontSize: 32, fontWeight: 600, color: '#ffffff' }}>
        Stopped <span style={{ color: '#00e1ff' }}>before your password ever leaves.</span>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// BEAT 3: HARD WHITE CONTRAST + 3-CARD PROTECTION BENTO (9.5s - 15.0s | Frames 570 - 900)
// Rich EyesOn white bento showcase + 4-stage inspection pipeline
// ============================================================================
const STAGES = [
  { label: 'URL Parse', icon: Globe },
  { label: 'Homoglyph', icon: ScanLine },
  { label: 'Rule Pack', icon: FileCode2 },
  { label: 'DOM Shield', icon: ShieldCheck },
];

const BENTO_PROOFS = [
  {
    badge: 'LOOKALIKE SHIELD',
    title: 'Catches spoofed domains',
    example: 'аррӏе.com -> apple.com',
    desc: 'Unicode skeleton math detects mixed-script attacks offline.',
    icon: ScanLine,
    delay: 85,
  },
  {
    badge: 'DOM CREDENTIAL GUARD',
    title: 'Inspects login forms live',
    example: '<input type="password">',
    desc: 'Flags password forms posting to mismatched or untrusted hosts.',
    icon: KeyRound,
    delay: 110,
  },
  {
    badge: 'DOWNLOAD PROTECTION',
    title: 'Cancels malicious payloads',
    example: 'invoice_update.exe',
    desc: 'Stops downloads from flagged hosts before files hit your disk.',
    icon: Download,
    delay: 135,
  },
];

const Beat3WhiteShowcase: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerIn = spring({ frame, fps, config: { damping: 18, stiffness: 95 } });
  const trackProgress = interpolate(frame, [40, 175], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(160deg, #ffffff 0%, #f1f5f9 100%)',
        padding: '64px 100px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Top Heading */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          opacity: headerIn,
          transform: `translateY(${interpolate(headerIn, [0, 1], [24, 0])}px)`,
        }}
      >
        <div>
          <div style={{ fontFamily: FONT_MONO, fontSize: 15, fontWeight: 700, color: '#0284c7', letterSpacing: '0.06em', marginBottom: 10 }}>
            LOCAL MULTI-LAYER ENGINE
          </div>
          <div style={{ fontFamily: FONT_HEADING, fontSize: 68, fontWeight: 700, color: '#050810', letterSpacing: '-0.035em', lineHeight: 1.05 }}>
            Every attack surface. <span style={{ color: '#0284c7' }}>Before it loads.</span>
          </div>
        </div>
        <div style={{ fontFamily: FONT_SANS, fontSize: 20, color: '#475569', maxWidth: 380, textAlign: 'right', lineHeight: 1.45 }}>
          Four deterministic stages inspect links, forms, and downloads inside browser memory.
        </div>
      </div>

      {/* Middle: Horizontal 4-Stage Pipeline Track */}
      <div style={{ position: 'relative', padding: '10px 60px' }}>
        <div style={{ position: 'absolute', top: 52, left: 130, right: 130, height: 4, background: '#e2e8f0', borderRadius: 4 }} />
        <div
          style={{
            position: 'absolute',
            top: 52,
            left: 130,
            width: `${trackProgress * 1340}px`,
            height: 4,
            background: 'linear-gradient(90deg, #0284c7, #00e1ff)',
            borderRadius: 4,
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative', zIndex: 2 }}>
          {STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const active = trackProgress >= idx / (STAGES.length - 1) - 0.05;
            return (
              <div key={stage.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, width: 180 }}>
                <div
                  style={{
                    width: 84,
                    height: 84,
                    borderRadius: '50%',
                    background: active ? '#050810' : '#ffffff',
                    border: active ? '2px solid #0284c7' : '2px solid #cbd5e1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: active ? '0 16px 36px rgba(2, 132, 199, 0.2)' : '0 6px 18px rgba(15, 23, 42, 0.05)',
                  }}
                >
                  <Icon size={32} color={active ? '#00e1ff' : '#64748b'} />
                </div>
                <span style={{ fontFamily: FONT_HEADING, fontSize: 21, fontWeight: 700, color: active ? '#050810' : '#64748b' }}>
                  {stage.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom: 3 Dense Bento Proof Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 28 }}>
        {BENTO_PROOFS.map((card) => {
          const Icon = card.icon;
          const cardIn = spring({ frame: frame - card.delay, fps, config: { damping: 18, stiffness: 90 } });
          return (
            <div
              key={card.badge}
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: 20,
                padding: '28px 30px',
                boxShadow: '0 20px 50px rgba(15, 23, 42, 0.07)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                opacity: cardIn,
                transform: `translateY(${interpolate(cardIn, [0, 1], [44, 0])}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 700, color: '#0284c7' }}>{card.badge}</span>
                <Icon size={20} color="#0284c7" />
              </div>
              <div style={{ fontFamily: FONT_HEADING, fontSize: 26, fontWeight: 700, color: '#050810' }}>{card.title}</div>
              <div style={{ fontFamily: FONT_MONO, fontSize: 15, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', padding: '8px 12px', borderRadius: 8 }}>
                {card.example}
              </div>
              <div style={{ fontFamily: FONT_SANS, fontSize: 16, color: '#475569', lineHeight: 1.5 }}>{card.desc}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// BEAT 4: WHY PHISHTRA VS CLOUD EXTENSIONS (15.0s - 20.5s | Frames 900 - 1230)
// High-contrast split: Cloud Surveillance vs. On-Device Rust/WASM Privacy
// ============================================================================
const Beat4PrivacySplit: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const leftIn = spring({ frame, fps, config: { damping: 18, stiffness: 88 } });
  const rightIn = spring({ frame: frame - 18, fps, config: { damping: 18, stiffness: 88 } });
  const pulse = (frame % 75) / 75;

  return (
    <AbsoluteFill
      style={{
        background: '#050810',
        padding: '64px 100px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Header */}
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: FONT_HEADING, fontSize: 62, fontWeight: 700, color: '#ffffff', letterSpacing: '-0.03em' }}>
          Why send your browsing history <span style={{ color: '#00e1ff' }}>to the cloud?</span>
        </div>
        <div style={{ fontFamily: FONT_SANS, fontSize: 22, color: 'rgba(255,255,255,0.68)', marginTop: 10 }}>
          Most security extensions upload every URL you visit. Phishtra never does.
        </div>
      </div>

      {/* 2-Panel Comparison */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 36, height: 640 }}>
        {/* Left: Legacy Cloud Extensions */}
        <div
          style={{
            borderRadius: 24,
            background: '#0d0c14',
            border: '1px solid rgba(239, 68, 68, 0.28)',
            padding: 44,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: leftIn,
            transform: `translateY(${interpolate(leftIn, [0, 1], [40, 0])}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 16, fontWeight: 700, color: '#f87171' }}>LEGACY CLOUD EXTENSIONS</span>
            <Server size={24} color="#f87171" />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, padding: '28px', borderRadius: 16, background: 'rgba(239, 68, 68, 0.06)', border: '1px dashed rgba(239, 68, 68, 0.3)' }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 18, color: '#ffffff' }}>Your Browser</div>
            <ArrowRight size={24} color="#f87171" />
            <div style={{ fontFamily: FONT_MONO, fontSize: 18, color: '#f87171', fontWeight: 700 }}>Remote Cloud API</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              'Visited URLs logged on third-party servers',
              '150–400ms cloud lookup delay per link',
              'Fails open when offline or air-gapped',
            ].map((item) => (
              <div key={item} style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: FONT_SANS, fontSize: 20, color: '#cbd5e1' }}>
                <XCircle size={22} color="#f87171" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Phishtra Local WASM */}
        <div
          style={{
            borderRadius: 24,
            background: 'linear-gradient(155deg, #091729 0%, #070d18 100%)',
            border: '1px solid rgba(0, 225, 255, 0.45)',
            padding: 44,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'relative',
            overflow: 'hidden',
            opacity: rightIn,
            transform: `translateY(${interpolate(rightIn, [0, 1], [40, 0])}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 16, fontWeight: 700, color: '#00e1ff' }}>PHISHTRA (ON-DEVICE WASM)</span>
            <Cpu size={24} color="#00e1ff" />
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '28px 32px',
              borderRadius: 16,
              background: 'rgba(0, 225, 255, 0.08)',
              border: '1px solid rgba(0, 225, 255, 0.3)',
              position: 'relative',
            }}
          >
            <div>
              <div style={{ fontFamily: FONT_MONO, fontSize: 44, fontWeight: 700, color: '#00e1ff', lineHeight: 1 }}>0 B</div>
              <div style={{ fontFamily: FONT_SANS, fontSize: 16, color: '#e2e8f0', marginTop: 6 }}>Outbound URL Telemetry</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 28, fontWeight: 700, color: '#34d399' }}>0.00%</div>
              <div style={{ fontFamily: FONT_SANS, fontSize: 15, color: '#94a3b8' }}>Real-Web Block FP (0/1,289)</div>
            </div>
            <div
              style={{
                position: 'absolute',
                inset: -pulse * 12,
                borderRadius: 20,
                border: '1px solid rgba(0, 225, 255, 0.25)',
                opacity: 1 - pulse,
                pointerEvents: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              '100% of URL & DOM checks stay in browser RAM',
              'Full protection offline via signed rule packs',
              'Rust/WASM core (pg_core) built for speed',
            ].map((item) => (
              <div key={item} style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: FONT_SANS, fontSize: 20, color: '#ffffff' }}>
                <CheckCircle2 size={22} color="#34d399" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// BEAT 5: READY TODAY + USER PORTAL ECOSYSTEM (20.5s - 25.5s | Frames 1230 - 1530)
// Shows the complete product: 4 ready browsers + custom allowlist/blocklist & plans
// ============================================================================
const Beat5Ecosystem: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const leftIn = spring({ frame, fps, config: { damping: 18, stiffness: 88 } });
  const rightIn = spring({ frame: frame - 20, fps, config: { damping: 18, stiffness: 88 } });

  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(circle at 75% 45%, #0c1a2e 0%, #050810 72%)',
        padding: '72px 100px',
        display: 'grid',
        gridTemplateColumns: '1fr 1.05fr',
        gap: 60,
        alignItems: 'center',
      }}
    >
      {/* Left: Browsers Ready Today */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 28,
          opacity: leftIn,
          transform: `translateY(${interpolate(leftIn, [0, 1], [32, 0])}px)`,
        }}
      >
        <div style={{ fontFamily: FONT_MONO, fontSize: 15, fontWeight: 700, color: '#00e1ff', letterSpacing: '0.06em' }}>
          READY IN 10 SECONDS
        </div>
        <div style={{ fontFamily: FONT_HEADING, fontSize: 64, fontWeight: 700, color: '#ffffff', lineHeight: 1.05, letterSpacing: '-0.03em' }}>
          Protect your browser <span style={{ color: '#00e1ff' }}>today.</span>
        </div>
        <div style={{ fontFamily: FONT_SANS, fontSize: 22, color: 'rgba(255,255,255,0.72)', lineHeight: 1.5 }}>
          Install on Chromium browsers now, manage custom allowlists and blocklists, and sync licenses across devices.
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 8 }}>
          {['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Opera'].map((b) => (
            <div
              key={b}
              style={{
                padding: '18px 20px',
                borderRadius: 14,
                background: '#0b111e',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontFamily: FONT_HEADING, fontSize: 20, fontWeight: 600, color: '#ffffff' }}>{b}</span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, color: '#34d399', background: 'rgba(16,185,129,0.12)', padding: '4px 10px', borderRadius: 9999 }}>
                READY
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Right: 3D-Tilted User Portal & Plans Card */}
      <div
        style={{
          perspective: 1400,
          opacity: rightIn,
        }}
      >
        <div
          style={{
            borderRadius: 22,
            background: '#0a0f1a',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: '0 40px 100px rgba(0,0,0,0.7)',
            padding: 36,
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
            transform: `rotateY(-7deg) rotateX(3deg) translateY(${interpolate(rightIn, [0, 1], [40, 0])}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <SlidersHorizontal size={20} color="#00e1ff" />
              <span style={{ fontFamily: FONT_HEADING, fontSize: 22, fontWeight: 700, color: '#ffffff' }}>Phishtra User Portal</span>
            </div>
            <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: '#00e1ff' }}>7-DAY FREE TRIAL</span>
          </div>

          {/* Custom Rules Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: '#94a3b8' }}>CUSTOM DOMAIN POLICIES</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderRadius: 12, background: '#060911', border: '1px solid rgba(16,185,129,0.28)' }}>
              <span style={{ fontFamily: FONT_MONO, fontSize: 16, color: '#ffffff' }}>internal-sso.company.com</span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: '#34d399', fontWeight: 700 }}>ALLOWLISTED</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderRadius: 12, background: '#060911', border: '1px solid rgba(239,68,68,0.28)' }}>
              <span style={{ fontFamily: FONT_MONO, fontSize: 16, color: '#ffffff' }}>fake-payroll-login.top</span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: '#f87171', fontWeight: 700 }}>BLOCKED</span>
            </div>
          </div>

          {/* Tiers Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            {[
              { name: 'Developer Trial', sub: '1 Device · 7 Days' },
              { name: 'Pro Shield', sub: '5 Devices · Sync' },
              { name: 'Enterprise', sub: '50 Devices · GPO' },
            ].map((tier, idx) => (
              <div
                key={tier.name}
                style={{
                  padding: '16px 14px',
                  borderRadius: 12,
                  background: idx === 1 ? 'rgba(0, 225, 255, 0.08)' : '#060911',
                  border: idx === 1 ? '1px solid rgba(0, 225, 255, 0.4)' : '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <div style={{ fontFamily: FONT_HEADING, fontSize: 16, fontWeight: 700, color: '#ffffff' }}>{tier.name}</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: idx === 1 ? '#00e1ff' : '#94a3b8', marginTop: 4 }}>{tier.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// BEAT 6: IRRESISTIBLE BRAND LOCKUP & CTA (25.5s - 30.0s | Frames 1530 - 1800)
// ============================================================================
const Beat6FinalCTA: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoIn = spring({ frame, fps, config: { damping: 18, stiffness: 90 } });
  const ctaIn = spring({ frame: frame - 24, fps, config: { damping: 20, stiffness: 85 } });

  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(circle at 50% 45%, #0e2038 0%, #050810 68%, #020308 100%)',
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28, textAlign: 'center', maxWidth: 1000 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 24,
            opacity: logoIn,
            transform: `scale(${interpolate(logoIn, [0, 1], [0.9, 1])})`,
          }}
        >
          <Img src={staticFile('phishtra-android-icon.png')} style={{ width: 92, height: 92, objectFit: 'contain' }} />
          <span style={{ fontFamily: FONT_HEADING, fontSize: 88, fontWeight: 700, letterSpacing: '0.02em', color: '#ffffff', textTransform: 'uppercase' }}>
            PHISH<span style={{ color: '#00e1ff' }}>TRA</span>
          </span>
        </div>

        <div
          style={{
            fontFamily: FONT_HEADING,
            fontSize: 46,
            fontWeight: 600,
            color: '#ffffff',
            letterSpacing: '-0.02em',
            opacity: ctaIn,
            transform: `translateY(${interpolate(ctaIn, [0, 1], [22, 0])}px)`,
          }}
        >
          Stop phishing before the page loads.
        </div>

        <div
          style={{
            marginTop: 8,
            padding: '18px 38px',
            borderRadius: 9999,
            background: '#00e1ff',
            color: '#040812',
            fontFamily: FONT_SANS,
            fontSize: 22,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            boxShadow: '0 20px 50px rgba(0, 225, 255, 0.28)',
            opacity: ctaIn,
            transform: `translateY(${interpolate(ctaIn, [0, 1], [22, 0])}px)`,
          }}
        >
          <span>Start Your Free 7-Day Trial</span>
          <ArrowRight size={22} />
        </div>

        <div style={{ fontFamily: FONT_MONO, fontSize: 18, color: '#94a3b8', letterSpacing: '0.04em', opacity: ctaIn }}>
          phishtra.com · Chrome, Edge, Brave &amp; Opera · Zero URL Telemetry
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// MASTER COMPOSITION (1800 frames @ 60fps = 30.0s + synced soundtrack.wav)
// ============================================================================
export const PhishtraLaunch: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#050810' }}>
      <FontLoader />
      <Audio src={staticFile('soundtrack.wav')} volume={0.85} />
      <Sequence from={0} durationInFrames={240}>
        <Beat1ThreatHook />
      </Sequence>
      <Sequence from={240} durationInFrames={330}>
        <Beat2LiveIntercept />
      </Sequence>
      <Sequence from={570} durationInFrames={330}>
        <Beat3WhiteShowcase />
      </Sequence>
      <Sequence from={900} durationInFrames={330}>
        <Beat4PrivacySplit />
      </Sequence>
      <Sequence from={1230} durationInFrames={300}>
        <Beat5Ecosystem />
      </Sequence>
      <Sequence from={1530} durationInFrames={270}>
        <Beat6FinalCTA />
      </Sequence>
    </AbsoluteFill>
  );
};
