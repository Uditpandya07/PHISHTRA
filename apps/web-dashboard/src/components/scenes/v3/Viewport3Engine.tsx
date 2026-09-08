import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Cpu, Zap, FileCode, CheckCircle2 } from 'lucide-react';

const RUST_CRATES = [
  { id: 'pg-url', name: 'pg-url', role: 'URL Parsing & Canonicalization', desc: 'eTLD+1 extraction, percent decoding, homograph normalization.', latency: '0.12 ms' },
  { id: 'pg-features', name: 'pg-features', role: 'Lexical Feature Extraction', desc: 'Entropy calculations, keyword stacking, domain depth analysis.', latency: '0.35 ms' },
  { id: 'pg-rules', name: 'pg-rules', role: 'Binary Ruleset Matcher', desc: 'Ed25519 verified rulepack matching with complexity guards.', latency: '0.45 ms' },
  { id: 'pg-model', name: 'pg-model', role: 'Offline GBDT ML Engine', desc: 'Classical gradient boosted tree inference without external APIs.', latency: '0.65 ms' },
  { id: 'pg-policy', name: 'pg-policy', role: 'Action Precedence Policy', desc: 'Multi-input threshold evaluation and safety decision engine.', latency: '0.10 ms' },
  { id: 'pg-explain', name: 'pg-explain', role: 'Explainable Warning Generator', desc: 'Generates plain-language user explanations without data upload.', latency: '0.15 ms' }
];

export default function Viewport3Engine() {
  const [activeCrate, setActiveCrate] = useState(0);
  const selected = RUST_CRATES[activeCrate];

  return (
    <div 
      id="architecture"
      style={{ 
        minHeight: '100vh', 
        width: '100%',
        position: 'relative', 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'center', 
        padding: '80px 24px',
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      {/* Header */}
      <div style={{ width: '100%', maxWidth: '1100px', marginBottom: '40px', textAlign: 'left' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
          <Cpu size={14} /> RUST CORE & WASM PIPELINE
        </div>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 900, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase', letterSpacing: '-1.5px' }}>
          Modular Rust Architecture. Zero Cloud Leakage.
        </h2>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: '15px', color: 'var(--text-secondary)', marginTop: '8px', maxWidth: '650px', lineHeight: 1.6 }}>
          Phishtra compiles down to WebAssembly for browsers and native C-FFI for mobile/desktop. All 6 internal crates run fully sandboxed on-device under 5MB RAM.
        </p>
      </div>

      {/* Main Grid: Crate Selection & Details */}
      <div style={{ width: '100%', maxWidth: '1100px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px', zIndex: 10 }}>
        
        {/* Left List: Crates Navigator */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {RUST_CRATES.map((crate, idx) => (
            <motion.div
              key={crate.id}
              onClick={() => setActiveCrate(idx)}
              whileHover={{ x: 4 }}
              style={{
                padding: '16px 20px',
                borderRadius: '8px',
                border: '1px solid',
                borderColor: activeCrate === idx ? 'var(--primary)' : 'var(--border-color)',
                background: activeCrate === idx ? 'var(--primary-glow)' : 'var(--bg-surface)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                transition: 'var(--transition-smooth)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <FileCode size={18} style={{ color: activeCrate === idx ? 'var(--primary)' : 'var(--text-muted)' }} />
                <div>
                  <h4 style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                    {crate.name}
                  </h4>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>{crate.role}</span>
                </div>
              </div>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', fontWeight: 800, color: 'var(--primary)', background: 'transparent', padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--border-color)' }}>
                {crate.latency}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Right Pane: Selected Crate Inspector & Performance Spec */}
        <div style={{ 
          background: 'var(--bg-surface)', 
          border: '1px solid var(--border-color)', 
          borderRadius: '12px', 
          padding: '28px', 
          display: 'flex', 
          flexDirection: 'column', 
          justifyContent: 'space-between',
          gap: '20px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.1)'
        }}>
          <AnimatePresence mode="wait">
            <motion.div 
              key={selected.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px' }}>
                <div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)', fontWeight: 700 }}>[ MODULE_INSPECTOR ]</span>
                  <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', margin: '4px 0 0' }}>{selected.name}</h3>
                </div>
                <div style={{ padding: '6px 12px', borderRadius: '20px', background: 'var(--success-glow)', border: '1px solid var(--success)', color: 'var(--success)', fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CheckCircle2 size={12} /> WASM Verified
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>Description:</span>
                <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                  {selected.desc}
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', marginTop: '12px' }}>
                <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>EXECUTION TIME</span>
                  <span style={{ display: 'block', fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>{selected.latency}</span>
                </div>
                <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>MEMORY FOOTPRINT</span>
                  <span style={{ display: 'block', fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>&lt; 850 KB</span>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Engine Spec Footer */}
          <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Zap size={20} style={{ color: 'var(--primary)' }} />
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
              Total Combined Pipeline Latency: <strong style={{ color: 'var(--primary)' }}>1.82 ms</strong>. Zero background threads spawned.
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}

