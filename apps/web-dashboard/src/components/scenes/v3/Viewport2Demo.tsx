import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Terminal, ShieldAlert, ShieldCheck, ArrowRight, RefreshCw, Cpu, Globe } from 'lucide-react';

const PRESET_SCENARIOS = [
  {
    name: 'PayPal Credential Harvester',
    url: 'https://secure-login.paypaI-verif-account.com/auth',
    target: 'PayPal Inc.',
    risk: 98.4,
    type: 'Brand Impersonation & Homograph Attack',
    heuristics: [
      { rule: 'pg-url: Levenshtein distance match to paypal.com', severity: 'CRITICAL' },
      { rule: 'pg-features: Cyrillic homograph "I" in paypaI', severity: 'HIGH' },
      { rule: 'pg-rules: Password field pointing to external IP 185.220.101.4', severity: 'CRITICAL' }
    ]
  },
  {
    name: 'India Banking Scams (UPI/KYC)',
    url: 'https://sbi-netbanking-kyc-update-alert.in/login.php',
    target: 'State Bank of India',
    risk: 99.1,
    type: 'Regional Banking Fraud & Form Hijack',
    heuristics: [
      { rule: 'pg-url: Keyword stacking (netbanking-kyc-update)', severity: 'HIGH' },
      { rule: 'pg-rules: High entropy subdomains (4 levels deep)', severity: 'HIGH' },
      { rule: 'pg-model: GBDT Classifier score > 0.985', severity: 'CRITICAL' }
    ]
  },
  {
    name: 'Legitimate OAuth Portal',
    url: 'https://accounts.google.com/o/oauth2/auth',
    target: 'Google LLC',
    risk: 1.2,
    type: 'Clean / Safe Link',
    heuristics: [
      { rule: 'pg-url: Verified official eTLD+1 (google.com)', severity: 'SAFE' },
      { rule: 'pg-policy: Valid SSL & Trusted Organization', severity: 'SAFE' }
    ]
  }
];

export default function Viewport2Demo() {
  const [selectedScenario, setSelectedScenario] = useState(0);
  const [customUrl, setCustomUrl] = useState(PRESET_SCENARIOS[0].url);
  const [step, setStep] = useState<'idle' | 'scanning' | 'complete'>('idle');

  const scenario = PRESET_SCENARIOS[selectedScenario];

  const handleSelectScenario = (index: number) => {
    setSelectedScenario(index);
    setCustomUrl(PRESET_SCENARIOS[index].url);
    setStep('idle');
  };

  const triggerScan = () => {
    setStep('scanning');
    setTimeout(() => {
      setStep('complete');
    }, 1500);
  };

  const reset = () => {
    setStep('idle');
  };

  return (
    <div 
      id="demo"
      style={{ 
        minHeight: '100vh', 
        width: '100vw',
        position: 'relative', 
        background: 'transparent', 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'center', 
        padding: '80px 24px',
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      <div style={{ width: '100%', maxWidth: '1100px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '32px', zIndex: 20, gap: '16px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '600px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700 }}>
            <Cpu size={14} /> LIVE THREAT DISSECTION LAB
          </div>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 900, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase', letterSpacing: '-1px' }}>
            Experience 2ms Local Inspection.
          </h2>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
            Select a sample phishing attack vector or enter any link to simulate Phishtra's on-device Rust engine.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {PRESET_SCENARIOS.map((s, idx) => (
            <button
              key={idx}
              onClick={() => handleSelectScenario(idx)}
              style={{
                padding: '8px 14px',
                borderRadius: '6px',
                border: '1px solid',
                borderColor: selectedScenario === idx ? 'var(--primary)' : 'var(--border-color)',
                background: selectedScenario === idx ? 'var(--primary-glow)' : 'var(--bg-surface)',
                color: selectedScenario === idx ? 'var(--primary)' : 'var(--text-secondary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'var(--transition-smooth)'
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      {/* Simulator Main Container */}
      <div style={{ width: '100%', maxWidth: '1100px', display: 'flex', flexDirection: 'column', gap: '20px', zIndex: 10 }}>
        
        {/* URL Bar & Action Launcher */}
        <div style={{ 
          background: 'var(--bg-surface)', 
          border: '1px solid var(--border-color)', 
          borderRadius: '12px', 
          padding: '16px 20px', 
          display: 'flex', 
          alignItems: 'center', 
          gap: '12px',
          boxShadow: '0 8px 30px rgba(0,0,0,0.1)'
        }}>
          <Globe size={18} style={{ color: 'var(--text-muted)' }} />
          <input 
            type="text"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            placeholder="https://suspected-phishing-url.com"
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              fontWeight: 500
            }}
          />
          {step === 'complete' ? (
            <button 
              onClick={reset}
              style={{
                padding: '10px 20px',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                background: 'transparent',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <RefreshCw size={14} /> RESET
            </button>
          ) : (
            <button 
              onClick={triggerScan}
              disabled={step === 'scanning'}
              style={{
                padding: '10px 24px',
                borderRadius: '6px',
                border: 'none',
                background: 'var(--primary)',
                color: 'var(--text-inverse)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 800,
                cursor: step === 'scanning' ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              {step === 'scanning' ? 'SCORING WASM...' : 'RUN_LOCAL_SCAN'} <ArrowRight size={14} />
            </button>
          )}
        </div>

        {/* Dual Panel Sandbox & Forensic Inspector */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
          
          {/* Left Panel: Simulated Browser Viewport */}
          <div style={{ 
            background: 'var(--bg-surface)', 
            border: '1px solid var(--border-color)', 
            borderRadius: '12px', 
            overflow: 'hidden', 
            display: 'flex', 
            flexDirection: 'column',
            minHeight: '340px',
            position: 'relative'
          }}>
            <div style={{ height: '36px', background: 'transparent', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', padding: '0 14px', gap: '8px' }}>
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff5f56' }} />
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#ffbd2e' }} />
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#27c93f' }} />
              <span style={{ marginLeft: '12px', fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>Phishtra Sandbox Inspector</span>
            </div>

            <div style={{ flex: 1, padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', position: 'relative' }}>
              
              {/* Scanning Laser Effect */}
              {step === 'scanning' && (
                <motion.div 
                  initial={{ top: 0 }}
                  animate={{ top: '100%' }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
                  style={{ position: 'absolute', left: 0, right: 0, height: '3px', background: 'var(--primary)', boxShadow: '0 0 15px var(--primary)', zIndex: 10 }}
                />
              )}

              <AnimatePresence mode="wait">
                {step === 'idle' && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    <Globe size={40} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
                    <p style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>Click "RUN_LOCAL_SCAN" to dissect URL payload in real-time.</p>
                  </motion.div>
                )}

                {step === 'scanning' && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ textAlign: 'center' }}>
                    <Cpu size={40} className="pulse" style={{ color: 'var(--primary)', margin: '0 auto 12px' }} />
                    <p style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--primary)', fontWeight: 700 }}>EXAMINING LEXICAL FEATURES & BRAND MATCHES</p>
                  </motion.div>
                )}

                {step === 'complete' && (
                  <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{ 
                      padding: '16px', 
                      borderRadius: '8px', 
                      background: scenario.risk > 50 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(34, 197, 94, 0.1)', 
                      border: '1px solid',
                      borderColor: scenario.risk > 50 ? 'var(--error)' : 'var(--success)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px'
                    }}>
                      {scenario.risk > 50 ? <ShieldAlert size={28} style={{ color: 'var(--error)' }} /> : <ShieldCheck size={28} style={{ color: 'var(--success)' }} />}
                      <div>
                        <h4 style={{ fontFamily: 'var(--font-heading)', fontSize: '15px', fontWeight: 800, color: scenario.risk > 50 ? 'var(--error)' : 'var(--success)', margin: 0 }}>
                          {scenario.risk > 50 ? 'MALICIOUS PHISHING LINK BLOCKED' : 'VERIFIED SAFE LINK'}
                        </h4>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                          Threat Score: {scenario.risk}% • Decision: {scenario.risk > 50 ? 'DENY & SHIELD' : 'ALLOW'}
                        </span>
                      </div>
                    </div>

                    <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '14px', fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Target Organization:</span>
                        <strong style={{ color: 'var(--text-primary)' }}>{scenario.target}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Classification Vector:</span>
                        <strong style={{ color: 'var(--primary)' }}>{scenario.type}</strong>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Right Panel: Forensic Engine Telemetry */}
          <div style={{ 
            background: 'var(--bg-surface)', 
            border: '1px solid var(--border-color)', 
            borderRadius: '12px', 
            padding: '20px', 
            display: 'flex', 
            flexDirection: 'column', 
            gap: '16px' 
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                <Terminal size={16} style={{ color: 'var(--primary)' }} /> ENGINE_FORENSICS
              </div>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>0.0ms Remote Network</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
              {scenario.heuristics.map((h, idx) => (
                <div 
                  key={idx}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '6px',
                    background: 'transparent',
                    borderLeft: '3px solid',
                    borderColor: h.severity === 'CRITICAL' ? 'var(--error)' : h.severity === 'HIGH' ? 'var(--warning)' : 'var(--success)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)' }}>{h.rule.split(':')[0]}</span>
                    <span style={{ 
                      fontSize: '9px', 
                      fontWeight: 800, 
                      padding: '2px 6px', 
                      borderRadius: '4px',
                      background: h.severity === 'CRITICAL' ? 'var(--error-glow)' : h.severity === 'HIGH' ? 'var(--warning-glow)' : 'var(--success-glow)',
                      color: h.severity === 'CRITICAL' ? 'var(--error)' : h.severity === 'HIGH' ? 'var(--warning)' : 'var(--success)'
                    }}>
                      {h.severity}
                    </span>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>{h.rule.split(':')[1]}</span>
                </div>
              ))}
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}

