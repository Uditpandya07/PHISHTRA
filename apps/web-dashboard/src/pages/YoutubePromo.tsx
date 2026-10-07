import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  Zap,
  Lock,
  Cpu,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw
} from 'lucide-react';

export default function YoutubePromo() {
  const [scene, setScene] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [progress, setProgress] = useState<number>(0);
  const [counter, setCounter] = useState<number>(100);

  const TOTAL_DURATION = 70;

  useEffect(() => {
    let interval: any = null;
    if (isPlaying) {
      interval = setInterval(() => {
        setProgress((prev) => {
          if (prev >= TOTAL_DURATION) {
            setIsPlaying(false);
            return TOTAL_DURATION;
          }
          const next = prev + 0.2;
          
          if (next >= 45 && next <= 58) {
            setCounter(Math.floor(100 + (next - 45) * 19200));
          }

          if (next < 10) setScene(1);
          else if (next < 22) setScene(2);
          else if (next < 45) setScene(3);
          else if (next < 58) setScene(4);
          else setScene(5);

          return next;
        });
      }, 200);
    }
    return () => clearInterval(interval);
  }, [isPlaying]);

  const handleRestart = () => {
    setProgress(0);
    setScene(1);
    setIsPlaying(true);
    setCounter(100);
  };

  const jumpToScene = (s: number) => {
    setScene(s);
    if (s === 1) setProgress(0);
    if (s === 2) setProgress(10);
    if (s === 3) setProgress(22);
    if (s === 4) setProgress(45);
    if (s === 5) setProgress(58);
    setIsPlaying(true);
  };

  return (
    <div style={{ width: '100vw', height: '100vh', background: '#02040a', color: '#f8fafc', position: 'relative', overflow: 'hidden', fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}>

      {/* Ambient Animated Gradient Aura */}
      <div style={{ position: 'absolute', top: '-20%', left: '10%', width: '70vw', height: '70vw', background: 'radial-gradient(circle, rgba(0,240,255,0.12) 0%, rgba(121,40,202,0.08) 50%, rgba(0,0,0,0) 80%)', filter: 'blur(120px)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: '-20%', right: '10%', width: '70vw', height: '70vw', background: 'radial-gradient(circle, rgba(239,68,68,0.1) 0%, rgba(0,240,255,0.06) 50%, rgba(0,0,0,0) 80%)', filter: 'blur(140px)', pointerEvents: 'none' }} />

      {/* Floating Control Bar Overlay (Discrete Top Right) */}
      <div style={{ position: 'absolute', top: '20px', right: '20px', zIndex: 1000, display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(7, 12, 20, 0.85)', backdropFilter: 'blur(16px)', padding: '8px 16px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)' }}>
        <button onClick={() => setIsPlaying(!isPlaying)} style={{ background: 'none', border: 'none', color: '#00f0ff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700 }}>
          {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          <span>{isPlaying ? 'PAUSE' : 'PLAY'}</span>
        </button>
        <div style={{ width: '1px', height: '16px', background: '#1e293b' }} />
        <button onClick={handleRestart} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
          <RotateCcw size={14} /> REPLAY
        </button>
        <div style={{ width: '1px', height: '16px', background: '#1e293b' }} />
        <div style={{ display: 'flex', gap: '6px' }}>
          {[1, 2, 3, 4, 5].map((s) => (
            <button
              key={s}
              onClick={() => jumpToScene(s)}
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: 700,
                border: scene === s ? '1px solid #00f0ff' : '1px solid transparent',
                background: scene === s ? '#00f0ff' : '#0f172a',
                color: scene === s ? '#02040a' : '#94a3b8',
                cursor: 'pointer'
              }}
            >
              S{s}
            </button>
          ))}
        </div>
      </div>

      {/* MAIN YOUTUBE CANVAS VIEWPORT */}
      <main style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <AnimatePresence mode="wait">
          
          {/* =========================================================================
             SCENE 1: THE PHISHING THREAT & COLD HOOK (0s - 10s)
             ========================================================================= */}
          {scene === 1 && (
            <motion.div
              key="scene1"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              transition={{ duration: 0.8 }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px', textAlign: 'center', position: 'relative' }}
            >
              <motion.div
                initial={{ y: -30, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.2 }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', padding: '6px 16px', borderRadius: '999px', color: '#fca5a5', fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '2px', marginBottom: '24px' }}
              >
                <AlertTriangle size={16} /> THE HOMOGRAPH THREAT SCENARIO
              </motion.div>

              <motion.h1
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.4 }}
                style={{ fontSize: '56px', fontWeight: 900, lineHeight: '1.1', maxWidth: '900px', background: 'linear-gradient(180deg, #ffffff 0%, #94a3b8 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}
              >
                1 IN 3 CYBER ATTACKS START WITH A SPOOFED LINK YOU CANNOT SEE.
              </motion.h1>

              <motion.p
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.6 }}
                style={{ fontSize: '18px', color: '#64748b', marginTop: '16px', maxWidth: '640px' }}
              >
                Attackers use invisible Cyrillic characters to clone trusted domain names. Traditional cloud scanners miss them until it's too late.
              </motion.p>

              <motion.div
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.9 }}
                style={{ marginTop: '40px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(239, 68, 68, 0.5)', borderRadius: '24px', padding: '24px 36px', boxShadow: '0 20px 50px rgba(239,68,68,0.2)', backdropFilter: 'blur(20px)', display: 'flex', alignItems: 'center', gap: '24px' }}
              >
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '11px', color: '#fca5a5', fontFamily: 'monospace', textTransform: 'uppercase', letterSpacing: '1px' }}>Incoming Email Alert</div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#fff', marginTop: '4px' }}>Bank Security: Urgent Verification Required</div>
                  <div style={{ fontSize: '14px', color: '#00f0ff', fontFamily: 'monospace', marginTop: '6px' }}>https://paypaI-security-verify-account.com/login</div>
                </div>
                <div style={{ background: '#ef4444', color: '#fff', padding: '8px 16px', borderRadius: '12px', fontSize: '12px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px', whiteSpace: 'nowrap' }}>
                  SPOOF DETECTED
                </div>
              </motion.div>
            </motion.div>
          )}

          {/* =========================================================================
             SCENE 2: THE HERO BRAND REVEAL (10s - 22s)
             ========================================================================= */}
          {scene === 2 && (
            <motion.div
              key="scene2"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              transition={{ duration: 0.8 }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px', textAlign: 'center' }}
            >
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 1, ease: 'easeOut' }}
                style={{ width: '220px', height: '220px', borderRadius: '32px', overflow: 'hidden', boxShadow: '0 0 80px rgba(0, 240, 255, 0.4), 0 0 160px rgba(121, 40, 202, 0.2)', marginBottom: '28px' }}
              >
                <video
                  src="/hero-portal-3d.mp4"
                  autoPlay
                  loop
                  muted
                  playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </motion.div>

              <motion.img
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.4 }}
                src="/phishtra-logo-wordmark.png"
                alt="Phishtra Wordmark"
                style={{ height: '64px', maxWidth: '380px', objectFit: 'contain' }}
              />

              <motion.h2
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.6 }}
                style={{ fontSize: '32px', fontWeight: 900, marginTop: '20px', background: 'linear-gradient(90deg, #00f0ff 0%, #7928ca 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}
              >
                OFFLINE-FIRST. ZERO DATA LEAKAGE. TOTAL ON-DEVICE DEFENSE.
              </motion.h2>

              <motion.p
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.8 }}
                style={{ fontSize: '16px', color: '#94a3b8', marginTop: '12px', maxWidth: '680px' }}
              >
                Powered by a compiled Rust WebAssembly core running local machine learning inference directly inside your browser and mobile device.
              </motion.p>
            </motion.div>
          )}

          {/* =========================================================================
             SCENE 3: LIVE REAL PRODUCT SHOWCASE (22s - 45s)
             ========================================================================= */}
          {scene === 3 && (
            <motion.div
              key="scene3"
              initial={{ opacity: 0, x: 100 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -100 }}
              transition={{ duration: 0.6 }}
              style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '60px', gap: '60px' }}
            >
              <div style={{ flex: '1', maxWidth: '520px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#00f0ff', fontFamily: 'monospace', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '12px' }}>
                  SCENE 3A: ANDROID MOBILE LINK SHIELD
                </div>
                <div style={{ width: '100%', height: '400px', background: '#070c14', borderRadius: '24px', border: '1px solid rgba(0,240,255,0.4)', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.8)' }}>
                  <video
                    src="/demo-act1-android.mp4"
                    autoPlay
                    loop
                    muted
                    playsInline
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>
              </div>

              <div style={{ flex: '1', maxWidth: '520px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#7928ca', fontFamily: 'monospace', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '12px' }}>
                  SCENE 3B: CHROME EXTENSION & WASM DIAGNOSTICS
                </div>
                <div style={{ width: '100%', height: '400px', background: '#070c14', borderRadius: '24px', border: '1px solid rgba(121,40,202,0.4)', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.8)' }}>
                  <video
                    src="/demo-act5-realapps.mp4"
                    autoPlay
                    loop
                    muted
                    playsInline
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* =========================================================================
             SCENE 4: HIGH-IMPACT METRICS & FEATURE GRID (45s - 58s)
             ========================================================================= */}
          {scene === 4 && (
            <motion.div
              key="scene4"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              transition={{ duration: 0.6 }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px', textAlign: 'center' }}
            >
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#00f0ff', fontFamily: 'monospace', letterSpacing: '3px', textTransform: 'uppercase', marginBottom: '12px' }}>
                PROVEN LOCAL PERFORMANCE METRICS
              </div>

              <div style={{ fontSize: '72px', fontWeight: 900, fontFamily: 'monospace', background: 'linear-gradient(90deg, #00f0ff 0%, #7928ca 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', lineHeight: '1' }}>
                {counter.toLocaleString()}+
              </div>
              <div style={{ fontSize: '16px', color: '#94a3b8', marginTop: '8px', fontFamily: 'monospace' }}>
                OFFLINE URL INSPECTIONS EXECUTED WITH ZERO CLOUD LATENCY
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '20px', marginTop: '40px', maxWidth: '1000px', width: '100%' }}>
                {[
                  { icon: ShieldCheck, title: 'Homograph Shield', desc: 'Detects Cyrillic and Punycode spoofing in 0.8ms' },
                  { icon: Zap, title: '0ms Cloud Latency', desc: 'Runs entirely on-device without remote servers' },
                  { icon: Lock, title: 'Zero Telemetry', desc: '100% private. No URL uploads or browsing logs' },
                  { icon: Cpu, title: 'Rust WASM Engine', desc: 'Ultra-fast compiled core for Web, Mobile & Desktop' },
                ].map((item, idx) => (
                  <motion.div
                    key={item.title}
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.2 + idx * 0.1 }}
                    style={{ background: '#070c14', border: '1px solid #121c2c', borderRadius: '20px', padding: '24px', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '12px' }}
                  >
                    <item.icon style={{ width: '28px', height: '28px', color: '#00f0ff' }} />
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#fff' }}>{item.title}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', lineHeight: '1.5' }}>{item.desc}</div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {/* =========================================================================
             SCENE 5: EPIC BRAND OUTRO & CALL TO ACTION (58s - 70s)
             ========================================================================= */}
          {scene === 5 && (
            <motion.div
              key="scene5"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.8 }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px', textAlign: 'center' }}
            >
              <img src="/phishtra-logo-full.png" alt="Phishtra Full Logo" style={{ height: '84px', maxWidth: '340px', objectFit: 'contain', marginBottom: '24px' }} />

              <h2 style={{ fontSize: '36px', fontWeight: 900, color: '#fff', maxWidth: '700px' }}>
                PROTECT EVERY LINK. DEFEND YOUR PRIVACY.
              </h2>

              <p style={{ fontSize: '16px', color: '#94a3b8', marginTop: '12px', maxWidth: '520px' }}>
                Available across Chrome, Edge, Android, iOS, and Desktop environments.
              </p>

              <div style={{ display: 'flex', gap: '16px', marginTop: '32px' }}>
                {['Chrome Web Store', 'Edge Add-ons', 'Android App', 'iOS App', 'Windows Desktop'].map((platform) => (
                  <div key={platform} style={{ padding: '10px 18px', borderRadius: '12px', background: '#070c14', border: '1px solid #121c2c', color: '#00f0ff', fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <CheckCircle2 size={16} /> {platform}
                  </div>
                ))}
              </div>

              <button
                onClick={handleRestart}
                style={{ marginTop: '40px', padding: '16px 36px', borderRadius: '14px', background: 'linear-gradient(90deg, #00f0ff 0%, #7928ca 100%)', color: '#fff', fontSize: '16px', fontWeight: 900, border: 'none', cursor: 'pointer', boxShadow: '0 0 30px rgba(0, 240, 255, 0.4)', display: 'flex', alignItems: 'center', gap: '10px' }}
              >
                REPLAY PROMO VIDEO <ArrowRight size={18} />
              </button>
            </motion.div>
          )}

        </AnimatePresence>
      </main>

      {/* Bottom Cinematic Timeline Progress Bar */}
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '4px', background: '#0f172a' }}>
        <div
          style={{
            height: '100%',
            background: 'linear-gradient(90deg, #00f0ff 0%, #7928ca 100%)',
            width: `${(progress / TOTAL_DURATION) * 100}%`,
            transition: 'width 0.2s linear'
          }}
        />
      </div>

    </div>
  );
}
