import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldAlert,
  Zap,
  Mail,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';

export default function DemoReel() {
  const [activeAct, setActiveAct] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [selectedProductTab, setSelectedProductTab] = useState<'extension' | 'mobile' | 'dashboard'>('extension');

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
          if (next < 35) setActiveAct(1);
          else if (next < 65) setActiveAct(2);
          else if (next < 80) setActiveAct(3);
          else if (next < 110) setActiveAct(4);
          else setActiveAct(5);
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
    if (act === 2) setElapsedSeconds(35);
    if (act === 3) setElapsedSeconds(65);
    if (act === 4) setElapsedSeconds(80);
    if (act === 5) setElapsedSeconds(110);
    setIsPlaying(true);
  };

  return (
    <div className="relative min-h-screen bg-slate-950 text-slate-100 overflow-hidden font-sans selection:bg-cyan-500 selection:text-black">
      {/* Background Ambient Glowing Gradients */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[600px] bg-cyan-500/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-indigo-500/10 rounded-full blur-[140px] pointer-events-none" />

      {/* Top Header / Control Bar */}
      <header className="fixed top-0 left-0 right-0 z-50 backdrop-blur-md bg-slate-950/80 border-b border-slate-800/60 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <img src="/phishtra-icon-only.png" alt="Phishtra Logo" className="w-8 h-8 object-contain" />
          <span className="font-bold text-lg bg-gradient-to-r from-cyan-400 via-teal-300 to-indigo-400 bg-clip-text text-transparent">
            PHISHTRA DEMO REEL
          </span>
          <span className="px-2 py-0.5 text-xs font-mono rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
            4K 60FPS Showcase
          </span>
        </div>

        {/* Act Selector Navigation */}
        <div className="hidden md:flex items-center space-x-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
          {[
            { id: 1, label: '1. Email Hook' },
            { id: 2, label: '2. Multi-Channel Counter' },
            { id: 3, label: '3. Brand Reveal' },
            { id: 4, label: '4. Product Suite' },
            { id: 5, label: '5. Outro & CTA' },
          ].map((act) => (
            <button
              key={act.id}
              onClick={() => jumpToAct(act.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                activeAct === act.id
                  ? 'bg-cyan-500 text-slate-950 font-bold shadow-lg shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              {act.label}
            </button>
          ))}
        </div>

        {/* Playback Controls & Progress Indicator */}
        <div className="flex items-center space-x-4">
          <div className="text-xs font-mono text-slate-400">
            {Math.floor(elapsedSeconds / 60)}:
            {(elapsedSeconds % 60).toString().padStart(2, '0')} / 2:00
          </div>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 transition"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            onClick={handleRestart}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
            title="Restart Reel"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Reel Viewport Container */}
      <main className="pt-20 pb-16 min-h-screen flex items-center justify-center px-4">
        <AnimatePresence mode="wait">
          {activeAct === 1 && <Act1RealExecutionHook key="act1" elapsed={elapsedSeconds} />}
          {activeAct === 2 && <Act2MultiChannelCounter key="act2" elapsed={elapsedSeconds - 35} />}
          {activeAct === 3 && <Act3BrandReveal key="act3" />}
          {activeAct === 4 && (
            <Act4ProductShowcase
              key="act4"
              selectedTab={selectedProductTab}
              setSelectedTab={setSelectedProductTab}
            />
          )}
          {activeAct === 5 && <Act5OutroCTA key="act5" onRestart={handleRestart} />}
        </AnimatePresence>
      </main>

      {/* Bottom Timeline Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-50 bg-slate-950/90 border-t border-slate-800/80 px-6 py-2">
        <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-cyan-400 via-teal-400 to-indigo-500 h-full transition-all duration-300"
            style={{ width: `${(elapsedSeconds / TOTAL_DURATION) * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   ACT 1: REAL SCENARIO EXECUTION (THE EMAIL HOOK & PHISHTRA THREAT BADGE)
   ========================================================================= */
function Act1RealExecutionHook({ elapsed }: { elapsed: number }) {
  // Sub-step triggers
  const showNotification = elapsed >= 3;
  const showEmailOpen = elapsed >= 7;
  const showBadgeAndAlert = elapsed >= 14;
  const showModal = elapsed >= 22;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      className="w-full max-w-5xl bg-slate-900/90 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl backdrop-blur-xl relative overflow-hidden"
    >
      <div className="flex items-center justify-between pb-6 border-b border-slate-800/80 mb-6">
        <div className="flex items-center space-x-3">
          <span className="flex h-3 w-3 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-cyan-500"></span>
          </span>
          <span className="text-xs font-mono uppercase tracking-widest text-cyan-400 font-bold">
            ACT 1: REAL SCENARIO EXECUTION
          </span>
        </div>
        <div className="text-xs text-slate-400 font-mono">100% Reality • Offline Protection Engine</div>
      </div>

      {/* Simulated Desktop Laptop / Mobile Frame */}
      <div className="relative rounded-2xl bg-slate-950 border border-slate-800 min-h-[460px] p-6 flex flex-col justify-between overflow-hidden shadow-inner">
        {/* Top OS App Bar */}
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 mb-4">
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 rounded-full bg-rose-500/80" />
            <div className="w-3 h-3 rounded-full bg-amber-500/80" />
            <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
            <span className="ml-2 text-xs font-mono text-slate-400 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-400" /> Inbox — Bank Security Alert
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <img src="/phishtra-icon-only.png" alt="Phishtra Icon" className="w-4 h-4 object-contain" />
            <span className="text-xs font-mono text-cyan-400">Phishtra Guard Active</span>
          </div>
        </div>

        {/* Incoming Push Notification Overlay */}
        <AnimatePresence>
          {showNotification && !showEmailOpen && (
            <motion.div
              initial={{ y: -50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -50, opacity: 0 }}
              className="absolute top-16 right-6 z-30 max-w-sm bg-slate-900/95 border border-cyan-500/40 rounded-2xl p-4 shadow-2xl backdrop-blur-xl flex items-start space-x-3"
            >
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 mt-0.5">
                <Mail className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Mail App</span>
                  <span className="text-[10px] text-slate-500">Just now</span>
                </div>
                <p className="text-xs font-medium text-slate-100 mt-0.5">
                  Security Alert: Immediate Action Required on your Account
                </p>
                <p className="text-[11px] text-slate-400 mt-1">From: support@sec-bank-verification.com</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Email Client Content Window */}
        <div className="flex-1 flex flex-col justify-start space-y-4 pt-2">
          {!showEmailOpen ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-500">
              <Mail className="w-12 h-12 mb-3 text-slate-700 animate-pulse" />
              <p className="text-sm font-mono">Incoming email notification received...</p>
              <p className="text-xs text-slate-600 mt-1">Opening email client view</p>
            </div>
          ) : (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Urgent: Verify Your Account Credentials & Security Status
                </h3>
                <div className="flex items-center justify-between text-xs text-slate-400 mt-1">
                  <span>From: <strong className="text-slate-300">Bank Security Center</strong> &lt;service@paypaI-verify.com&gt;</span>
                  <span>Today, 10:42 AM</span>
                </div>
              </div>

              <div className="text-xs text-slate-300 leading-relaxed space-y-3">
                <p>Dear Valued Customer,</p>
                <p>
                  We detected an unverified login attempt from an unknown device in a foreign region. To ensure your account remains safe and unlocked, please verify your details immediately:
                </p>

                {/* THE LINK WITH DYNAMIC PHISHTRA BADGE */}
                <div className="my-4 p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center space-x-2 flex-wrap gap-y-2">
                    <span className="text-slate-400 font-mono">Target Link:</span>
                    <a
                      href="#"
                      onClick={(e) => e.preventDefault()}
                      className="text-cyan-400 underline font-mono text-xs hover:text-cyan-300"
                    >
                      https://paypaI-security-verify-account.com/login
                    </a>

                    {/* DYNAMIC PHISHTRA THREAT BADGE */}
                    {showBadgeAndAlert && (
                      <motion.span
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="inline-flex items-center space-x-1.5 bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-lg shadow-rose-500/10"
                      >
                        <img src="/phishtra-icon-only.png" alt="Phishtra" className="w-3.5 h-3.5" />
                        <span>⚠️ PHISHTRA: Homograph Phishing Spoof</span>
                      </motion.span>
                    )}
                  </div>
                </div>

                <p className="text-slate-500 text-[11px]">
                  Note: If you do not verify within 24 hours, account access will be temporarily limited.
                </p>
              </div>
            </motion.div>
          )}
        </div>

        {/* PHISHTRA FLOATING SHIELD ALERT BANNER */}
        <AnimatePresence>
          {showBadgeAndAlert && (
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              className="mt-4 bg-gradient-to-r from-rose-950/90 via-slate-900 to-slate-900 border border-rose-500/50 rounded-xl p-4 flex items-center justify-between"
            >
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-rose-500/20 rounded-lg text-rose-400">
                  <img src="/phishtra-icon-only.png" alt="Phishtra Logo" className="w-6 h-6 object-contain" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400" /> PHISHTRA OFFLINE PROTECTION INTERCEPTED THREAT
                  </h4>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Credential harvesting site detected locally in 0.8ms. No data sent to the cloud.
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2 py-1 rounded">
                VERDICT: BLOCKED
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* EXPLANATION MODAL POPUP WINDOW */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="absolute inset-x-8 bottom-8 z-40 bg-slate-900/98 border border-cyan-500/50 rounded-2xl p-6 shadow-2xl backdrop-blur-2xl flex flex-col space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <img src="/phishtra-icon-only.png" alt="Phishtra Logo" className="w-5 h-5" />
                <h3 className="text-sm font-bold text-cyan-300">Phishtra Threat Analysis Window</h3>
              </div>
              <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded">
                100% Offline Inspection
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
                <div className="text-slate-400 font-mono text-[10px] uppercase">Threat Category</div>
                <div className="text-rose-400 font-bold mt-1 text-sm">Homograph & Brand Spoof</div>
                <p className="text-slate-400 mt-1 text-[11px]">Substituted Latin letters with Cyrillic lookalikes.</p>
              </div>

              <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
                <div className="text-slate-400 font-mono text-[10px] uppercase">Execution Speed</div>
                <div className="text-cyan-400 font-bold mt-1 text-sm">0.82 Milliseconds</div>
                <p className="text-slate-400 mt-1 text-[11px]">On-device WebAssembly binary rule check.</p>
              </div>

              <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800">
                <div className="text-slate-400 font-mono text-[10px] uppercase">Privacy Boundary</div>
                <div className="text-emerald-400 font-bold mt-1 text-sm">0 Packets Uploaded</div>
                <p className="text-slate-400 mt-1 text-[11px]">Browsing history never leaves your device.</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* =========================================================================
   ACT 2: CINEMATIC MULTI-CHANNEL COUNTER & ACCELERATION MONTAGE
   ========================================================================= */
function Act2MultiChannelCounter({ elapsed }: { elapsed: number }) {
  // Speed multiplier based on elapsed time inside Act 2
  const count = Math.min(254890, Math.floor(100 + elapsed * 8400));
  const isHighSpeed = elapsed > 15;

  const channels = [
    { title: 'Banking & UPI Gateway', url: 'sbi-rewards-login-verify.net', brand: 'SBI / HDFC', status: 'BLOCKED' },
    { title: 'WhatsApp / SMS Link Scam', url: 'wa-claim-gift-card2026.org', brand: 'WhatsApp', status: 'BLOCKED' },
    { title: 'E-Commerce Flash Sale', url: 'amazon-prime-fest-deals.xyz', brand: 'Amazon', status: 'BLOCKED' },
    { title: 'Social Media Credential Trap', url: 'instagram-blue-badge-auth.co', brand: 'Instagram', status: 'BLOCKED' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="w-full max-w-5xl bg-slate-900/90 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl backdrop-blur-xl relative overflow-hidden"
    >
      <div className="flex items-center justify-between pb-6 border-b border-slate-800/80 mb-6">
        <div className="flex items-center space-x-3">
          <img src="/phishtra-icon-only.png" alt="Phishtra Logo" className="w-5 h-5 object-contain" />
          <span className="text-xs font-mono uppercase tracking-widest text-cyan-400 font-bold">
            ACT 2: ACCELERATING MULTI-CHANNEL COUNTER
          </span>
        </div>
        <div className="text-xs font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-1 rounded">
          Real-Time Threat Scan Acceleration
        </div>
      </div>

      {/* Main Counter Display */}
      <div className="text-center py-6">
        <div className="text-xs font-mono text-slate-400 uppercase tracking-widest">
          Cumulative Offline Threat Inspections
        </div>
        <div className="text-5xl sm:text-7xl font-extrabold font-mono my-2 bg-gradient-to-r from-cyan-400 via-teal-300 to-indigo-400 bg-clip-text text-transparent tracking-tight">
          {count.toLocaleString()}+
        </div>
        <div className="text-xs text-slate-400 font-mono">Scanned on-device with 0ms Cloud Latency</div>
      </div>

      {/* Multi-Channel Floating Windows Montage */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
        {channels.map((chan, idx) => (
          <motion.div
            key={chan.title}
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: idx * 0.15 }}
            className={`p-4 rounded-2xl border transition-all duration-300 ${
              isHighSpeed
                ? 'bg-slate-950/90 border-emerald-500/40 shadow-lg shadow-emerald-500/10'
                : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-200">{chan.title}</span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                  isHighSpeed
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}
              >
                {isHighSpeed ? 'PROTECTED BY PHISHTRA' : 'THREAT BLOCKED'}
              </span>
            </div>
            <p className="text-xs font-mono text-cyan-400 truncate">{chan.url}</p>
            <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
              <span>Target Brand: {chan.brand}</span>
              <span className="flex items-center gap-1 text-slate-300">
                <img src="/phishtra-icon-only.png" alt="Phishtra" className="w-3 h-3" /> 0.7ms Check
              </span>
            </div>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}

/* =========================================================================
   ACT 3: BRAND REVEAL & 3D LOGO SHOWCASE
   ========================================================================= */
function Act3BrandReveal() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="w-full max-w-4xl text-center flex flex-col items-center justify-center p-8 relative"
    >
      {/* 3D Portal Video / Animated Logo */}
      <div className="relative w-64 h-64 md:w-80 md:h-80 my-4 flex items-center justify-center">
        <video
          src="/hero-portal-3d.mp4"
          autoPlay
          loop
          muted
          playsInline
          className="w-full h-full object-contain rounded-3xl drop-shadow-[0_0_50px_rgba(6,182,212,0.4)]"
        />
      </div>

      <img src="/phishtra-logo-wordmark.png" alt="Phishtra Wordmark" className="h-14 md:h-20 object-contain my-4" />

      <h2 className="text-xl md:text-3xl font-extrabold text-slate-100 max-w-2xl leading-tight">
        The Offline-First, Zero-Data-Leakage Anti-Phishing Protection Engine
      </h2>

      <p className="text-sm text-slate-400 mt-3 max-w-lg font-mono">
        Inspecting URLs locally on your device with Rust WebAssembly & ML before your browser or app loads them.
      </p>
    </motion.div>
  );
}

/* =========================================================================
   ACT 4: PRODUCT SUITE SHOWCASE (EXTENSION, MOBILE APP, WEB DASHBOARD)
   ========================================================================= */
function Act4ProductShowcase({
  selectedTab,
  setSelectedTab,
}: {
  selectedTab: 'extension' | 'mobile' | 'dashboard';
  setSelectedTab: (t: 'extension' | 'mobile' | 'dashboard') => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="w-full max-w-5xl bg-slate-900/90 border border-slate-800 rounded-3xl p-6 md:p-8 shadow-2xl backdrop-blur-xl"
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-6 border-b border-slate-800 mb-6 gap-4">
        <div className="flex items-center space-x-3">
          <img src="/phishtra-icon-only.png" alt="Phishtra Logo" className="w-6 h-6 object-contain" />
          <span className="text-xs font-mono uppercase tracking-widest text-cyan-400 font-bold">
            ACT 4: PHISHTRA PRODUCT SUITE SHOWCASE
          </span>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center space-x-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
          {[
            { id: 'extension', label: 'Browser Extension (MV3)' },
            { id: 'mobile', label: 'Android / iOS App' },
            { id: 'dashboard', label: 'Web Dashboard' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedTab(tab.id as any)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                selectedTab === tab.id
                  ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content Display */}
      <div className="min-h-[380px] flex items-center justify-center">
        {selectedTab === 'extension' && (
          <div className="w-full max-w-md bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5">
                <img src="/phishtra-icon-only.png" alt="Phishtra" className="w-6 h-6 object-contain" />
                <span className="text-sm font-bold text-slate-100">Phishtra Browser Guard</span>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded">
                Active & Protecting
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-center justify-between">
                <span className="text-slate-400">Offline Engine Status</span>
                <span className="text-cyan-400 font-mono font-bold flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5" /> Rust WASM v2.4
                </span>
              </div>
              <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-center justify-between">
                <span className="text-slate-400">Threat Rulepack Version</span>
                <span className="text-slate-200 font-mono">2026.09.18-Signed</span>
              </div>
              <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-center justify-between">
                <span className="text-slate-400">Cloud URL Tracking</span>
                <span className="text-emerald-400 font-mono font-bold">DISABLED (0 Packets)</span>
              </div>
            </div>
          </div>
        )}

        {selectedTab === 'mobile' && (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
            <div className="w-64 bg-slate-950 border-4 border-slate-800 rounded-[36px] p-4 shadow-2xl relative overflow-hidden">
              <div className="w-20 h-4 bg-slate-800 rounded-full mx-auto mb-4" />
              <div className="flex flex-col items-center text-center space-y-3 py-4">
                <img src="/phishtra-android-icon.png" alt="Android Icon" className="w-14 h-14 object-contain" />
                <h4 className="text-sm font-bold text-slate-100">Phishtra Mobile Shield</h4>
                <p className="text-[11px] text-slate-400">Intersects SMS, WhatsApp, and browser link clicks on Android & iOS.</p>
                <div className="w-full bg-slate-900 p-3 rounded-xl border border-slate-800 text-left text-[11px] font-mono text-cyan-400">
                  🛡️ Background Link Guard: Active
                </div>
              </div>
            </div>
          </div>
        )}

        {selectedTab === 'dashboard' && (
          <div className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="font-bold text-slate-200 text-sm">Phishtra Security Command Hub</span>
              <span className="font-mono text-slate-400">`npm run dev` Web App</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-slate-900 rounded-xl border border-slate-800">
                <div className="text-slate-400 text-[10px]">Local Rules Loaded</div>
                <div className="text-cyan-400 font-bold text-base mt-1">148,920</div>
              </div>
              <div className="p-3 bg-slate-900 rounded-xl border border-slate-800">
                <div className="text-slate-400 text-[10px]">Avg Scan Latency</div>
                <div className="text-emerald-400 font-bold text-base mt-1">0.74 ms</div>
              </div>
              <div className="p-3 bg-slate-900 rounded-xl border border-slate-800">
                <div className="text-slate-400 text-[10px]">Privacy Telemetry</div>
                <div className="text-indigo-400 font-bold text-base mt-1">0 Cloud Queries</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}

/* =========================================================================
   ACT 5: OUTRO & CALL TO ACTION
   ========================================================================= */
function Act5OutroCTA({ onRestart }: { onRestart: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="w-full max-w-4xl text-center space-y-6 bg-slate-900/90 border border-slate-800 rounded-3xl p-8 md:p-12 shadow-2xl backdrop-blur-xl"
    >
      <img src="/phishtra-logo-full.png" alt="Phishtra Full Logo" className="h-20 mx-auto object-contain" />

      <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-100">
        Protect Your Digital World with Phishtra
      </h2>

      <p className="text-sm text-slate-300 max-w-md mx-auto">
        Available across Chrome, Edge, Android, iOS, and Desktop. Zero-tracking. Instant local protection.
      </p>

      {/* Platform Availability Grid */}
      <div className="flex flex-wrap items-center justify-center gap-3 py-4">
        {['Chrome Web Store', 'Edge Add-ons', 'Android APK', 'iOS App Store', 'Windows Desktop'].map((platform) => (
          <span
            key={platform}
            className="px-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-cyan-300 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-cyan-400" /> {platform}
          </span>
        ))}
      </div>

      <div className="flex items-center justify-center gap-4 pt-4">
        <button
          onClick={onRestart}
          className="px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition shadow-lg shadow-cyan-500/25 flex items-center gap-2"
        >
          <RotateCcw className="w-4 h-4" /> Replay Demo Reel
        </button>
      </div>
    </motion.div>
  );
}
