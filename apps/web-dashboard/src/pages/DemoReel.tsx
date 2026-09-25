import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';

export default function DemoReel() {
  const [activeAct, setActiveAct] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const TOTAL_DURATION = 120; // 2 minutes reel

  useEffect(() => {
    let interval: any = null;
    if (isPlaying) {
      interval = setInterval(() => {
        setElapsedSeconds((prev) => {
          if (prev >= TOTAL_DURATION) {
            setIsPlaying(false);
            return TOTAL_DURATION;
          }
          const next = prev + 1;
          // Sync active act based on time
          if (next < 25) setActiveAct(1);
          else if (next < 50) setActiveAct(2);
          else if (next < 70) setActiveAct(3);
          else if (next < 85) setActiveAct(4);
          else if (next < 110) setActiveAct(5);
          else setActiveAct(6);
          return next;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isPlaying]);

  const handleRestart = () => {
    setElapsedSeconds(0);
    setActiveAct(1);
    setIsPlaying(true);
  };

  const jumpToAct = (act: number) => {
    setActiveAct(act);
    if (act === 1) setElapsedSeconds(0);
    if (act === 2) setElapsedSeconds(25);
    if (act === 3) setElapsedSeconds(50);
    if (act === 4) setElapsedSeconds(70);
    if (act === 5) setElapsedSeconds(85);
    if (act === 6) setElapsedSeconds(110);
    setIsPlaying(true);
  };

  return (
    <div style={{ minHeight: '100vh', background: '#02040a', color: '#f8fafc', position: 'relative', overflowX: 'hidden', fontFamily: 'var(--font-sans)' }}>
      {/* Background Ambient Glowing Gradients */}
      <div style={{ position: 'absolute', top: 0, left: '25%', width: '600px', height: '600px', background: 'rgba(0, 240, 255, 0.08)', borderRadius: '50%', filter: 'blur(140px)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: 0, right: '25%', width: '600px', height: '600px', background: 'rgba(121, 40, 202, 0.08)', borderRadius: '50%', filter: 'blur(140px)', pointerEvents: 'none' }} />

      {/* Top Header / Control Bar */}
      <header style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, background: 'rgba(7, 12, 20, 0.88)', backdropFilter: 'blur(16px)', borderBottom: '1px solid #121c2c', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/phishtra-icon-only.png" alt="Phishtra Logo" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: '18px', background: 'linear-gradient(90deg, #00f0ff, #7928ca)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            PHISHTRA MASTER CINEMATIC DEMO REEL
          </span>
          <span style={{ padding: '2px 8px', fontSize: '11px', fontFamily: 'var(--font-mono)', borderRadius: '4px', background: 'rgba(0, 240, 255, 0.15)', color: '#00f0ff', border: '1px solid rgba(0, 240, 255, 0.3)' }}>
            Real Screenrecordings & MP4 Edition
          </span>
        </div>

        {/* Act Selector Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#070c14', padding: '4px', borderRadius: '12px', border: '1px solid #121c2c' }}>
          {[
            { id: 1, label: '1. Mobile Opening' },
            { id: 2, label: '2. Real Detection' },
            { id: 3, label: '3. Multi-Channel' },
            { id: 4, label: '4. Brand Reveal' },
            { id: 5, label: '5. Real App Suite' },
            { id: 6, label: '6. Outro & CTA' },
          ].map((act) => (
            <button
              key={act.id}
              onClick={() => jumpToAct(act.id)}
              style={{
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: activeAct === act.id ? 700 : 500,
                borderRadius: '8px',
                cursor: 'pointer',
                border: activeAct === act.id ? '1px solid #00f0ff' : '1px solid transparent',
                background: activeAct === act.id ? '#00f0ff' : 'transparent',
                color: activeAct === act.id ? '#02040a' : '#94a3b8',
                transition: 'all 0.2s ease',
              }}
            >
              {act.label}
            </button>
          ))}
        </div>

        {/* Playback Controls & Progress Indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: '#94a3b8' }}>
            {Math.floor(elapsedSeconds / 60)}:
            {(elapsedSeconds % 60).toString().padStart(2, '0')} / 2:00
          </div>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            style={{ padding: '8px', borderRadius: '8px', background: '#0f172a', border: '1px solid #1e293b', color: '#00f0ff', cursor: 'pointer' }}
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause style={{ width: '16px', height: '16px' }} /> : <Play style={{ width: '16px', height: '16px' }} />}
          </button>
          <button
            onClick={handleRestart}
            style={{ padding: '8px', borderRadius: '8px', background: '#0f172a', border: '1px solid #1e293b', color: '#94a3b8', cursor: 'pointer' }}
            title="Restart Reel"
          >
            <RotateCcw style={{ width: '16px', height: '16px' }} />
          </button>
        </div>
      </header>

      {/* Main Reel Viewport Container */}
      <main style={{ paddingTop: '95px', paddingBottom: '60px', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingLeft: '16px', paddingRight: '16px' }}>
        <AnimatePresence mode="wait">
          {activeAct === 1 && <Act1RealMobileVideo key="act1" />}
          {activeAct === 2 && <Act2RealDetectionVideo key="act2" />}
          {activeAct === 3 && <Act3MultiChannelCounter key="act3" elapsed={elapsedSeconds - 50} />}
          {activeAct === 4 && <Act4BrandReveal key="act4" />}
          {activeAct === 5 && <Act5RealAppSuiteVideo key="act5" />}
          {activeAct === 6 && <Act6OutroCTA key="act6" onRestart={handleRestart} />}
        </AnimatePresence>
      </main>

      {/* Bottom Timeline Bar */}
      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 100, background: 'rgba(2, 4, 10, 0.95)', borderTop: '1px solid #121c2c', padding: '8px 24px' }}>
        <div style={{ width: '100%', background: '#0f172a', height: '6px', borderRadius: '999px', overflow: 'hidden' }}>
          <div
            style={{
              background: 'linear-gradient(90deg, #00f0ff, #7928ca)',
              height: '100%',
              transition: 'width 0.3s linear',
              width: `${(elapsedSeconds / TOTAL_DURATION) * 100}%`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   ACT 1: REAL ANDROID MOBILE PHONE OPENING VIDEO
   ========================================================================= */
function Act1RealMobileVideo() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      style={{
        width: '100%',
        maxWidth: '960px',
        background: 'rgba(7, 12, 20, 0.92)',
        border: '1px solid #1c2a3e',
        borderRadius: '24px',
        padding: '28px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        backdropFilter: 'blur(20px)',
        textAlign: 'center',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '16px', borderBottom: '1px solid #121c2c', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src="/phishtra-android-icon.png" alt="Android Icon" style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
          <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '2px', color: '#00f0ff', fontWeight: 700 }}>
            ACT 1: REAL MOBILE PHONE HOME SCREEN & NOTIFICATION TAP
          </span>
        </div>
        <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: '#10b981', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '4px 8px', borderRadius: '4px' }}>
          Live Android Recording
        </div>
      </div>

      {/* Embedded Real MP4 Video Player */}
      <div style={{ position: 'relative', width: '100%', height: '440px', borderRadius: '16px', overflow: 'hidden', background: '#02040a', border: '1px solid #121c2c' }}>
        <video
          src="/demo-act1-android.mp4"
          autoPlay
          loop
          muted
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>
    </motion.div>
  );
}

/* =========================================================================
   ACT 2: REAL PHISHTRA LINK SHIELD DETECTION & WARNING BLOCK VIDEO
   ========================================================================= */
function Act2RealDetectionVideo() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      style={{
        width: '100%',
        maxWidth: '960px',
        background: 'rgba(7, 12, 20, 0.92)',
        border: '1px solid #1c2a3e',
        borderRadius: '24px',
        padding: '28px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        backdropFilter: 'blur(20px)',
        textAlign: 'center',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '16px', borderBottom: '1px solid #121c2c', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src="/phishtra-icon-only.png" alt="Phishtra Icon" style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
          <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '2px', color: '#f87171', fontWeight: 700 }}>
            ACT 2: REAL LINK SHIELD BADGE & NAVIGATION BLOCK
          </span>
        </div>
        <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: '#ef4444', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '4px 8px', borderRadius: '4px' }}>
          Live Engine Interception
        </div>
      </div>

      {/* Embedded Real MP4 Video Player */}
      <div style={{ position: 'relative', width: '100%', height: '440px', borderRadius: '16px', overflow: 'hidden', background: '#02040a', border: '1px solid #121c2c' }}>
        <video
          src="/demo-act2-detection.mp4"
          autoPlay
          loop
          muted
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>
    </motion.div>
  );
}

/* =========================================================================
   ACT 3: ACCELERATING MULTI-CHANNEL COUNTER MONTAGE
   ========================================================================= */
function Act3MultiChannelCounter({ elapsed }: { elapsed: number }) {
  const count = Math.min(254890, Math.floor(100 + Math.max(0, elapsed) * 8400));
  const isHighSpeed = elapsed > 10;

  const channels = [
    { title: 'Banking & UPI Gateway', url: 'sbi-rewards-login-verify.net', brand: 'SBI / HDFC' },
    { title: 'WhatsApp / SMS Link Scam', url: 'wa-claim-gift-card2026.org', brand: 'WhatsApp' },
    { title: 'E-Commerce Flash Sale', url: 'amazon-prime-fest-deals.xyz', brand: 'Amazon' },
    { title: 'Social Media Credential Trap', url: 'instagram-blue-badge-auth.co', brand: 'Instagram' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      style={{
        width: '100%',
        maxWidth: '960px',
        background: 'rgba(7, 12, 20, 0.92)',
        border: '1px solid #1c2a3e',
        borderRadius: '24px',
        padding: '28px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        backdropFilter: 'blur(20px)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '16px', borderBottom: '1px solid #121c2c', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src="/phishtra-icon-only.png" alt="Phishtra Logo" style={{ width: '20px', height: '20px', objectFit: 'contain' }} />
          <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '2px', color: '#00f0ff', fontWeight: 700 }}>
            ACT 3: ACCELERATING MULTI-CHANNEL COUNTER
          </span>
        </div>
        <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: '#10b981', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '4px 8px', borderRadius: '4px' }}>
          Real-Time Threat Scan Acceleration
        </div>
      </div>

      <div style={{ textAlign: 'center', padding: '24px 0' }}>
        <div style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '2px' }}>
          Cumulative Offline Threat Inspections
        </div>
        <div style={{ fontSize: '56px', fontWeight: 900, fontFamily: 'var(--font-mono)', margin: '8px 0', background: 'linear-gradient(90deg, #00f0ff, #7928ca)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          {count.toLocaleString()}+
        </div>
        <div style={{ fontSize: '12px', color: '#64748b', fontFamily: 'var(--font-mono)' }}>Scanned on-device with 0ms Cloud Latency</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px', marginTop: '16px' }}>
        {channels.map((chan, idx) => (
          <motion.div
            key={chan.title}
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: idx * 0.15 }}
            style={{
              padding: '16px',
              borderRadius: '16px',
              border: isHighSpeed ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid #121c2c',
              background: '#02040a',
              transition: 'all 0.3s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#f1f5f9' }}>{chan.title}</span>
              <span
                style={{
                  fontSize: '10px',
                  fontFamily: 'var(--font-mono)',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  fontWeight: 700,
                  background: isHighSpeed ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                  color: isHighSpeed ? '#6ee7b7' : '#fca5a5',
                  border: isHighSpeed ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                }}
              >
                {isHighSpeed ? 'PROTECTED BY PHISHTRA' : 'THREAT BLOCKED'}
              </span>
            </div>
            <p style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: '#00f0ff' }}>{chan.url}</p>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}

/* =========================================================================
   ACT 4: BRAND REVEAL & 3D LOGO PORTAL
   ========================================================================= */
function Act4BrandReveal() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      style={{ width: '100%', maxWidth: '800px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px' }}
    >
      <div style={{ width: '260px', height: '260px', margin: '16px 0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <video
          src="/hero-portal-3d.mp4"
          autoPlay
          loop
          muted
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '24px' }}
        />
      </div>

      <img src="/phishtra-logo-wordmark.png" alt="Phishtra Wordmark" style={{ height: '54px', maxWidth: '320px', objectFit: 'contain', margin: '16px auto' }} />

      <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc', maxWidth: '640px', lineHeight: '1.4' }}>
        The Offline-First, Zero-Data-Leakage Anti-Phishing Protection Engine
      </h2>

      <p style={{ fontSize: '13px', color: '#94a3b8', marginTop: '12px', maxWidth: '500px', fontFamily: 'var(--font-mono)' }}>
        Inspecting URLs locally on your device with Rust WebAssembly & ML before your browser or app loads them.
      </p>
    </motion.div>
  );
}

/* =========================================================================
   ACT 5: REAL APPLICATION & EXTENSION SUITE VIDEO
   ========================================================================= */
function Act5RealAppSuiteVideo() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      style={{
        width: '100%',
        maxWidth: '960px',
        background: 'rgba(7, 12, 20, 0.92)',
        border: '1px solid #1c2a3e',
        borderRadius: '24px',
        padding: '28px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        backdropFilter: 'blur(20px)',
        textAlign: 'center',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '16px', borderBottom: '1px solid #121c2c', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src="/phishtra-icon-only.png" alt="Phishtra Logo" style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
          <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '2px', color: '#00f0ff', fontWeight: 700 }}>
            ACT 5: REAL CHROME EXTENSION POPUP, SETTINGS & DIAGNOSTICS HUB
          </span>
        </div>
        <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: '#00f0ff', background: 'rgba(0, 240, 255, 0.1)', border: '1px solid rgba(0, 240, 255, 0.3)', padding: '4px 8px', borderRadius: '4px' }}>
          Real Application Suite
        </div>
      </div>

      {/* Embedded Real MP4 Video Player */}
      <div style={{ position: 'relative', width: '100%', height: '440px', borderRadius: '16px', overflow: 'hidden', background: '#02040a', border: '1px solid #121c2c' }}>
        <video
          src="/demo-act5-realapps.mp4"
          autoPlay
          loop
          muted
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>
    </motion.div>
  );
}

/* =========================================================================
   ACT 6: OUTRO & CALL TO ACTION
   ========================================================================= */
function Act6OutroCTA({ onRestart }: { onRestart: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      style={{
        width: '100%',
        maxWidth: '800px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '20px',
        background: 'rgba(7, 12, 20, 0.92)',
        border: '1px solid #1c2a3e',
        borderRadius: '24px',
        padding: '36px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        backdropFilter: 'blur(20px)',
      }}
    >
      <img src="/phishtra-logo-full.png" alt="Phishtra Full Logo" style={{ height: '70px', maxWidth: '280px', objectFit: 'contain', margin: '0 auto' }} />

      <h2 style={{ fontSize: '28px', fontWeight: 800, color: '#f8fafc' }}>
        Protect Your Digital World with Phishtra
      </h2>

      <p style={{ fontSize: '14px', color: '#cbd5e1', maxWidth: '460px', margin: '0 auto' }}>
        Available across Chrome, Edge, Android, iOS, and Desktop. Zero-tracking. Instant local protection.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '12px', margin: '12px 0' }}>
        {['Chrome Web Store', 'Edge Add-ons', 'Android APK', 'iOS App Store', 'Windows Desktop'].map((platform) => (
          <span
            key={platform}
            style={{
              padding: '8px 16px',
              borderRadius: '12px',
              background: '#02040a',
              border: '1px solid #121c2c',
              fontSize: '12px',
              fontWeight: 600,
              color: '#00f0ff',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <CheckCircle2 style={{ width: '16px', height: '16px', color: '#00f0ff' }} /> {platform}
          </span>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px', marginTop: '12px' }}>
        <button
          onClick={onRestart}
          style={{
            padding: '12px 24px',
            borderRadius: '12px',
            background: '#00f0ff',
            color: '#02040a',
            fontWeight: 700,
            fontSize: '14px',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 0 20px rgba(0, 240, 255, 0.3)',
          }}
        >
          <RotateCcw style={{ width: '16px', height: '16px' }} /> Replay Master Demo Reel
        </button>
      </div>
    </motion.div>
  );
}
