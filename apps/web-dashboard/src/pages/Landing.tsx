import { useState, useEffect } from 'react';
import { 
  ShieldCheck, Globe, Lock, Check, 
  ArrowRight, Cpu as CpuIcon, ShieldAlert, ChevronDown, ChevronUp,
  Activity, RefreshCw, Server, Shield
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import BentoCard from '../components/BentoCard';

// Decrypting Text effect
const ScrambleText = ({ text }: { text: string }) => {
  const [displayText, setDisplayText] = useState('');
  
  useEffect(() => {
    let iteration = 0;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*';
    const interval = setInterval(() => {
      setDisplayText(
        text
          .split('')
          .map((char, index) => {
            if (char === ' ') return ' ';
            if (index < iteration) {
              return text[index];
            }
            return chars[Math.floor(Math.random() * chars.length)];
          })
          .join('')
      );
      
      if (iteration >= text.length) {
        clearInterval(interval);
      }
      
      iteration += 1/3;
    }, 30);
    
    return () => clearInterval(interval);
  }, [text]);
  
  return <span>{displayText}</span>;
};

// FAQ Accordion Item Component
const FAQItem = ({ question, answer }: { question: string, answer: string }) => {
  const [open, setOpen] = useState(false);
  
  return (
    <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: 16 }}>
      <button 
        onClick={() => setOpen(!open)}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'none',
          border: 'none',
          textAlign: 'left',
          padding: '16px 0',
          cursor: 'pointer',
          color: 'var(--text-primary)',
          fontFamily: 'var(--font-heading)',
          fontSize: '15px',
          fontWeight: 700
        }}
      >
        <span>{question}</span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{ overflow: 'hidden' }}
          >
            <p style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: 1.6, margin: '4px 0 0 0', fontFamily: 'var(--font-mono)' }}>
              {answer}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function Landing() {
  const [simUrl, setSimUrl] = useState('');
  const [simRunning, setSimRunning] = useState(false);
  const [simSteps, setSimSteps] = useState<string[]>([]);
  const [simResult, setSimResult] = useState<{status: 'safe' | 'phishing', score: number, anomalies: string} | null>(null);
  
  // Real-time telemetry log feed state
  const [telemetryLogs, setTelemetryLogs] = useState<string[]>([]);

  useEffect(() => {
    // Generate initial logs
    setTelemetryLogs([
      'SYS_STAT: ONNX Core active. 142,854 signatures loaded.',
      'SYS_STAT: Socket intercept listener bound to :80 & :443.',
      'SYS_LOG: Decoded packet from host rule binding...'
    ]);

    // Simulate logs incoming
    const interval = setInterval(() => {
      const mockTargets = [
        'microsoft-support-login.live', 'paypal-secure-portal.com', 'g00gle-accounts-verify.info',
        'chase-online-banking.net', 'netflix-verify-billing.xyz', 'amazon-order-history.support'
      ];
      const randomTarget = mockTargets[Math.floor(Math.random() * mockTargets.length)];
      const threatScore = Math.floor(Math.random() * 30) + 70;
      
      const newLog = `INTERCEPT_WARN: Blocked spoof threat routing to [${randomTarget}] | Score: ${threatScore}%`;
      setTelemetryLogs(prev => [newLog, ...prev.slice(0, 4)]);
    }, 4000);

    return () => clearInterval(interval);
  }, []);

  const handleRunSim = (e: React.FormEvent) => {
    e.preventDefault();
    if (!simUrl) return;
    
    setSimRunning(true);
    setSimResult(null);
    setSimSteps([]);

    const steps = [
      'LOAD_ENGINE: Initializing local ONNX model weights...',
      'INTERCEPT: Capturing target HTTP request packets...',
      'ANALYSIS: Parsing document object model (DOM) tree...',
      'VECTORS: Checking visual cues and brand identity spoof cues...',
      'EVALUATION: Calculating heuristic weights metrics...'
    ];

    let currentStep = 0;
    const interval = setInterval(() => {
      if (currentStep < steps.length) {
        setSimSteps(prev => [...prev, steps[currentStep]]);
        currentStep++;
      } else {
        clearInterval(interval);
        
        // Sim outcome calculation
        const isSuspicious = 
          simUrl.includes('login') || 
          simUrl.includes('secure') || 
          simUrl.includes('bank') || 
          simUrl.includes('update') || 
          simUrl.includes('verify') || 
          simUrl.includes('pay') ||
          simUrl.includes('g00gle') ||
          simUrl.includes('netflix');
          
        setSimResult({
          status: isSuspicious ? 'phishing' : 'safe',
          score: isSuspicious ? Math.floor(Math.random() * 20) + 75 : Math.floor(Math.random() * 15),
          anomalies: isSuspicious ? 'Mismatched domain authority, spoof brand visual alignment, dynamic iframe forms' : 'None detected'
        });
        setSimRunning(false);
      }
    }, 800);
  };

  return (
    <div style={{ background: 'var(--bg-base)', minHeight: '100vh', position: 'relative', overflowX: 'hidden' }}>
      {/* Absolute Tech Grid Background */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        backgroundImage: 'radial-gradient(circle at center, transparent 40%, var(--bg-base) 90%), linear-gradient(rgba(0, 255, 255, 0.01) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 255, 255, 0.01) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 24px 24px, 24px 24px',
        opacity: 0.8,
        zIndex: 0
      }} />

      {/* Hero Portal Frame */}
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '120px 24px 60px 24px', position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: 70 }}>
        
        {/* Top Header Section */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 16 }}>
          <div className="badge-glowing pulse-glow" style={{ fontSize: '11px', color: 'var(--primary)', borderColor: 'var(--primary)' }}>
            [SECURITY_ALERT] ZERO-DAY SPOOF CAMPAIGNS ONLINE
          </div>
          
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '56px', fontWeight: 900, lineHeight: 1.1, margin: 0, letterSpacing: '-1.5px', textTransform: 'uppercase' }}>
            <ScrambleText text="ON DEVICE PHISHING DEFENSE" /><br/>
            <span style={{ color: 'var(--primary)' }}>WITHOUT CLOUD TELEMETRY</span>
          </h1>

          <p style={{ maxWidth: '640px', color: 'var(--text-secondary)', fontSize: '15px', lineHeight: 1.6, margin: '8px 0 0 0' }}>
            Phishtra deconstructs and intercepts zero-day threats locally on your device. Powered by lightweight heuristics and custom offline ONNX models. Zero logs. Zero latency.
          </p>

          <div style={{ display: 'flex', gap: 16, marginTop: 16 }}>
            <Link to="/login" className="btn-cyber" style={{ textDecoration: 'none' }}>
              INITIALIZE IDENTITY <ArrowRight size={14} style={{ marginLeft: 6 }} />
            </Link>
            <a href="#simulator" className="btn-secondary" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
              TEST_SCANNER_CORE
            </a>
          </div>
        </div>

        {/* Live Simulator Console Module (Target Area) */}
        <div id="simulator" style={{ scrollMarginTop: '80px' }}>
          <BentoCard title="Live Interactive Simulator Console" subtitle="SYS.DIAG.URL_DECONSTRUCTOR" style={{ minHeight: '380px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, marginTop: 8, flex: 1 }}>
              
              {/* Left Input/Log Panel */}
              <div style={{ flex: 1, minWidth: '320px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <form onSubmit={handleRunSim} style={{ display: 'flex', gap: 12 }}>
                  <input 
                    type="text" 
                    placeholder="Enter suspicious URL (e.g., login-secure-bank.xyz)..." 
                    value={simUrl}
                    onChange={(e) => setSimUrl(e.target.value)}
                    className="input-minimalist"
                    style={{ flex: 1, fontSize: '13px' }}
                    disabled={simRunning}
                  />
                  <button type="submit" className="btn-cyber" disabled={simRunning} style={{ fontSize: '12px', padding: '0 20px' }}>
                    {simRunning ? 'RUNNING...' : 'EXECUTE'}
                  </button>
                </form>

                {/* Shell Logs Output */}
                <div style={{ flex: 1, background: 'var(--bg-base)', border: '1px solid var(--border-color)', padding: 16, fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)', minHeight: '180px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {simSteps.map((step, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 8 }}>
                      <span style={{ color: 'var(--primary)' }}>&gt;&gt;</span>
                      <span>{step}</span>
                    </div>
                  ))}
                  {simRunning && (
                    <div className="pulse-glow" style={{ color: 'var(--primary)', marginTop: 8 }}>
                      SCANNING_THREAT_SIGNATURES_IN_REALTIME...
                    </div>
                  )}
                  {simSteps.length === 0 && !simRunning && (
                    <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      Awaiting URL input path. Click EXECUTE to run on-device intercept simulator check.
                    </div>
                  )}
                </div>
              </div>

              {/* Right Output Verdict Panel */}
              <div style={{ width: '320px', borderLeft: '1px solid var(--border-color)', paddingLeft: 24, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <AnimatePresence mode="wait">
                  {simResult ? (
                    <motion.div 
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
                    >
                      <div style={{ 
                        border: `1px solid ${simResult.status === 'safe' ? 'var(--success)' : 'var(--error)'}`,
                        background: simResult.status === 'safe' ? 'var(--success-glow)' : 'var(--error-glow)',
                        padding: 20,
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 12
                      }}>
                        {simResult.status === 'safe' ? (
                          <ShieldCheck size={48} style={{ color: 'var(--success)' }} className="pulse-glow" />
                        ) : (
                          <ShieldAlert size={48} style={{ color: 'var(--error)' }} className="pulse-glow" />
                        )}
                        <h4 style={{ 
                          fontFamily: 'var(--font-heading)', 
                          fontSize: '18px', 
                          fontWeight: 800, 
                          color: simResult.status === 'safe' ? 'var(--success)' : 'var(--error)',
                          margin: 0
                        }}>
                          {simResult.status === 'safe' ? 'VERDICT: SAFE' : 'VERDICT: PHISHING THREAT'}
                        </h4>
                      </div>

                      <div style={{ background: 'var(--bg-base)', padding: 14, border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                        <span style={{ color: 'var(--text-muted)' }}>AI_THREAT_SCORE:</span>
                        <span style={{ fontWeight: 700, color: simResult.status === 'safe' ? 'var(--success)' : 'var(--error)' }}>
                          {simResult.score}%
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                        <span style={{ color: 'var(--text-muted)' }}>ANOMALIES_FOUND:</span>
                        <span style={{ color: 'var(--text-primary)', lineHeight: 1.4 }}>{simResult.anomalies}</span>
                      </div>
                    </motion.div>
                  ) : (
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'var(--font-mono)' }}>
                      VERDICT_STATUS: IDLE<br/>
                      <span style={{ fontSize: '10px' }}>RUN SIMULATION CHECK ON THE LEFT TO DISPATCH REPORT</span>
                    </div>
                  )}
                </AnimatePresence>
              </div>

            </div>
          </BentoCard>
        </div>

        {/* Bento Grid Features Section */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
            System Core Capabilities
          </div>
          
          <div className="grid-container grid-cols-3" style={{ gap: 20 }}>
            {/* DOM Analysis */}
            <BentoCard title="DOM Interception" subtitle="SYS.MODULE.DOM_PARSE">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <Globe size={32} color="var(--primary)" style={{ marginBottom: 8 }} />
                <p style={{ margin: 0, lineHeight: 1.5 }}>
                  Analyzes live page structures, login field alignments, and form redirect paths directly in the active browser tab before packets submit.
                </p>
              </div>
            </BentoCard>

            {/* Offline AI Model */}
            <BentoCard title="Local ONNX ML Suite" subtitle="SYS.MODULE.OFFLINE_AI">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <CpuIcon size={32} color="var(--secondary)" style={{ marginBottom: 8 }} />
                <p style={{ margin: 0, lineHeight: 1.5 }}>
                  Runs highly optimized heuristic neural network classifiers locally. Sub-millisecond inferences protect without draining CPU cycles.
                </p>
              </div>
            </BentoCard>

            {/* Privacy Guarantee */}
            <BentoCard title="Privacy Invariant" subtitle="SYS.MODULE.ZERO_TELEMETRY">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <Lock size={32} color="var(--success)" style={{ marginBottom: 8 }} />
                <p style={{ margin: 0, lineHeight: 1.5 }}>
                  No cloud routing. Your visited URLs and credentials never leave your memory buffer, guaranteeing corporate compliance.
                </p>
              </div>
            </BentoCard>
          </div>
        </div>

        {/* Section: Threat Neutralization Cycle (Process Map) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
            Local Neutralization Timeline
          </div>
          <BentoCard title="On-Device Defense Lifecycle" subtitle="CYCLE.THREAT_CONTAINMENT">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 12 }}>
              {[
                { phase: '01', name: 'DNS INTERCEPT', desc: 'Queries are isolated at the browser request stage before TLS connection handshake.' },
                { phase: '02', name: 'DOM ANALYSIS', desc: 'Parses DOM alignment, visual spoofer cues, and form redirection rules.' },
                { phase: '03', name: 'LOCAL CLASSIFIER', desc: 'Sub-millisecond neural network weights run local heuristic inference.' },
                { phase: '04', name: 'SECURE SANDBOX', desc: 'Blocks page inputs and displays modal warning shields to protect credentials.' }
              ].map((step, index) => (
                <div key={index} style={{ flex: '1 1 220px', padding: 20, border: '1px dashed var(--border-color)', background: 'var(--bg-base)', position: 'relative' }}>
                  <div style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 900, color: 'var(--primary)', opacity: 0.3, marginBottom: 8 }}>
                    {step.phase}
                  </div>
                  <h4 style={{ fontFamily: 'var(--font-heading)', fontSize: '14px', fontWeight: 800, margin: '0 0 8px 0', color: 'var(--text-primary)' }}>
                    {step.name}
                  </h4>
                  <p style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </BentoCard>
        </div>

        {/* Section: Live Core Stats & Telemetry Block */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
          {/* Stats Grid */}
          <div style={{ flex: '1 1 400px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
              Real-Time Security Stats
            </div>
            <div className="grid-container grid-cols-2" style={{ gap: 16 }}>
              {[
                { label: 'AVERAGE LATENCY', val: '0.24ms', icon: Activity, desc: 'Local ONNX inference' },
                { label: 'LOCAL SIGNATURES', val: '142,854', icon: RefreshCw, desc: 'Updated 4 mins ago' },
                { label: 'THREAT VERDICT RATE', val: '99.87%', icon: Shield, desc: 'Heuristics accuracy' },
                { label: 'HOST INTEGRATIONS', val: '80,000+', icon: Server, desc: 'Protected endpoints' }
              ].map((stat, idx) => {
                const Icon = stat.icon;
                return (
                  <div key={idx} style={{ border: '1px solid var(--border-color)', padding: 18, background: 'var(--bg-surface)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>{stat.label}</span>
                      <Icon size={16} color="var(--primary)" />
                    </div>
                    <div style={{ fontSize: '28px', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', marginBottom: 4 }}>
                      {stat.val}
                    </div>
                    <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                      {stat.desc}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Telemetry Log Feeder */}
          <div style={{ flex: '1 1 400px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
              Live Threat Shield Feed
            </div>
            <div style={{ flex: 1, minHeight: '220px', background: '#050507', border: '1px solid var(--border-color)', padding: 20, fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#00ffff', display: 'flex', flexDirection: 'column', gap: 10, position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(0,255,255,0.1)', paddingBottom: 8, marginBottom: 4 }}>
                <span>[SHIELD_DAEMON_OUTPUT]</span>
                <span className="pulse-glow" style={{ color: 'var(--success)' }}>● ONLINE</span>
              </div>
              <AnimatePresence>
                {telemetryLogs.map((log, idx) => (
                  <motion.div 
                    key={idx}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    style={{ lineHeight: 1.4 }}
                  >
                    <span style={{ opacity: 0.5 }}>[{new Date().toLocaleTimeString()}]</span> {log}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Section: Technical Specifications & FAQ Accordion */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
            Technical FAQ & Architecture
          </div>
          <BentoCard title="Frequently Intercepted Parameters" subtitle="ARCHITECTURE_MATRIX">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <FAQItem 
                question="How does Phishtra execute models locally without lagging the browser?" 
                answer="Phishtra utilizes the ONNX WebAssembly Runtime with hardware acceleration. Model evaluation parameters run asynchronously inside Web Workers, completely bypassing the main browser render loop for zero UI lag." 
              />
              <FAQItem 
                question="Does Phishtra log my passwords or visited URLs to external servers?" 
                answer="No. The security design model enforces complete privacy invariance. Data deconstruction, form checking, and spoofer heuristics execute strictly inside isolated RAM buffers and are immediately cleared. Zero remote telemetry is dispatched." 
              />
              <FAQItem 
                question="Can I customize DNS filters and whitelist rules?" 
                answer="Yes. Custom DNS exception policies, whitelisted domain tables, and manual heuristics sensitivity limits can be modified instantly under the DNS Whitelist tab in your secure User Portal." 
              />
              <FAQItem 
                question="How are phishing signatures and models synchronized?" 
                answer="Phishtra synchronizes lightweight delta signature updates in the background. If offline, the core classifier falls back to structural visual brand-matching rules until the next network handshake." 
              />
            </div>
          </BentoCard>
        </div>

        {/* Pricing Requisitions Section */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
            Subscription Licensing Requisitions
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
            {/* Standard Key */}
            <div style={{ flex: 1, minWidth: '300px' }}>
              <BentoCard title="Standard Block" subtitle="LICENSE.TIER.STANDARD" statusLabel="Available" statusColor="primary">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 8 }}>
                  <div style={{ fontSize: '32px', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--primary)' }}>
                    $0.00 <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>/mo</span>
                  </div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8, fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Check size={12} color="var(--primary)" /> 1 ACTIVE DEVICE BINDING</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Check size={12} color="var(--primary)" /> STANDARD HEURISTICS PACK</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Check size={12} color="var(--primary)" /> MANUAL SYNC ONLY</li>
                  </ul>
                  <Link to="/login" className="btn-secondary" style={{ textDecoration: 'none', width: '100%', textAlign: 'center', justifyContent: 'center' }}>
                    PROVISION_TRIAL
                  </Link>
                </div>
              </BentoCard>
            </div>

            {/* Pro Key */}
            <div style={{ flex: 1, minWidth: '300px' }}>
              <BentoCard title="Pro Node Block" subtitle="LICENSE.TIER.PRO" statusLabel="Premium" statusColor="success" style={{ borderColor: 'var(--primary)', boxShadow: '0 0 16px rgba(0, 255, 255, 0.05)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 8 }}>
                  <div style={{ fontSize: '32px', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--primary)' }}>
                    $7.49 <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>/mo</span>
                  </div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8, fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Check size={12} color="var(--primary)" /> 10 ACTIVE CONCURRENT NODES</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Check size={12} color="var(--primary)" /> COMPLETE ONNX MODEL DEPLOYMENT</li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Check size={12} color="var(--primary)" /> AUTOMATIC BACKGROUND SIGNATURE SYNC</li>
                  </ul>
                  <Link to="/login" className="btn-cyber" style={{ textDecoration: 'none', width: '100%', textAlign: 'center', justifyContent: 'center' }}>
                    SECURE_ORDER
                  </Link>
                </div>
              </BentoCard>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
