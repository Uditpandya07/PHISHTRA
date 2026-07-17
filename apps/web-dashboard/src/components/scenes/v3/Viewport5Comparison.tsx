import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Server, Cpu, Globe, Cloud, EyeOff, HelpCircle } from 'lucide-react';

export default function Viewport5Comparison() {
  const [mode, setMode] = useState<'cloud' | 'phishtra'>('phishtra');
  const [raceTrigger, setRaceTrigger] = useState(0);

  useEffect(() => {
    // Restart animation every time mode changes
    setRaceTrigger(prev => prev + 1);
  }, [mode]);

  return (
    <div 
      style={{ 
        height: '100vh', 
        width: '100vw',
        position: 'relative', 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'center', 
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      <div style={{ position: 'absolute', top: 40, left: 40 }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase' }}>
          Faster protection. Zero privacy trade-offs.
        </h2>
        <p style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
          Traditional cloud security is slow and exposes your data. Phishtra's local engine is 50x faster and completely private.
        </p>
      </div>

      {/* Comparison Layout */}
      <div style={{ width: '1000px', display: 'grid', gridTemplateColumns: '320px 1fr', gap: '60px', alignItems: 'center', zIndex: 10 }}>
        
        {/* Left Column: Interactive Selector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          <div 
            onClick={() => setMode('phishtra')}
            style={{ 
              padding: '24px', 
              background: mode === 'phishtra' ? 'rgba(0, 255, 204, 0.05)' : '#0c0c0e', 
              border: mode === 'phishtra' ? '2px solid var(--primary)' : '1px solid #222',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              transition: 'all 0.2s'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', fontWeight: 800 }}>
              <Cpu size={20} color={mode === 'phishtra' ? 'var(--primary)' : '#666'} />
              PHISHTRA LOCAL AI
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Executes ONNX neural network inference inside browser memory without sending DOM text to external clouds.
            </p>
          </div>

          <div 
            onClick={() => setMode('cloud')}
            style={{ 
              padding: '24px', 
              background: mode === 'cloud' ? 'rgba(255, 0, 60, 0.05)' : '#0c0c0e', 
              border: mode === 'cloud' ? '2px solid var(--error)' : '1px solid #222',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              transition: 'all 0.2s'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', fontWeight: 800 }}>
              <Cloud size={20} color={mode === 'cloud' ? 'var(--error)' : '#666'} />
              TRADITIONAL CLOUD
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Streams raw DOM data, URL tokens, and certificate metadata to web APIs for processing.
            </p>
          </div>

        </div>

        {/* Right Column: Visual Pipeline Canvas */}
        <div style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '40px', borderRadius: '12px', minHeight: '380px', display: 'flex', flexDirection: 'column', justifyItems: 'space-between', position: 'relative' }}>
          
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#444', borderBottom: '1px solid #222', paddingBottom: '12px', marginBottom: '24px' }}>
            [ DATA_FLOW_VISUALIZER ]
          </div>

          {/* Flow Diagram */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', position: 'relative', height: '140px' }}>
            
            {/* Source: Browser */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', zIndex: 10 }}>
              <div style={{ width: '60px', height: '60px', background: 'transparent', border: '1px solid #333', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', width: '100%', textAlign: 'center' }}>BROWSER</span>
              </div>
            </div>

            {/* Path Arrow / Dot */}
            <div style={{ flex: 1, height: '2px', background: 'transparent', margin: '0 16px', position: 'relative' }}>
              <AnimatePresence>
                <motion.div 
                  key={raceTrigger}
                  initial={{ left: '0%' }}
                  animate={{ left: '100%' }}
                  transition={{ duration: mode === 'phishtra' ? 0.3 : 1.8, repeat: Infinity, ease: 'linear' }}
                  style={{ position: 'absolute', top: '-4px', width: '10px', height: '10px', background: mode === 'phishtra' ? 'var(--primary)' : 'var(--error)', borderRadius: '50%', boxShadow: `0 0 10px ${mode === 'phishtra' ? 'var(--primary)' : 'var(--error)'}` }}
                />
              </AnimatePresence>
            </div>

            {/* Intermediate Node */}
            {mode === 'cloud' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', zIndex: 10 }}>
                  <div style={{ width: '60px', height: '60px', background: 'transparent', border: '1px solid #333', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Globe size={24} color="#666" />
                  </div>
                  <span style={{ fontSize: '9px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>INTERNET</span>
                </div>

                <div style={{ flex: 1, height: '2px', background: 'transparent', margin: '0 16px', position: 'relative' }} />
              </>
            )}

            {/* Target: Inference Node */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', zIndex: 10 }}>
              <div style={{ width: '60px', height: '60px', background: 'transparent', border: `1px solid ${mode === 'phishtra' ? 'var(--primary)' : 'var(--error)'}`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {mode === 'phishtra' ? <Cpu size={24} color="var(--primary)" /> : <Server size={24} color="var(--error)" />}
              </div>
              <span style={{ fontSize: '9px', fontFamily: 'var(--font-mono)', color: mode === 'phishtra' ? 'var(--primary)' : 'var(--error)' }}>
                {mode === 'phishtra' ? 'ONNX_CORE' : 'CLOUD_API'}
              </span>
            </div>

          </div>

          {/* Performance Data Metrics */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginTop: '40px', borderTop: '1px solid #222', paddingTop: '24px' }}>
            
            <div>
              <div style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#444' }}>LATENCY_METRIC</div>
              <div style={{ fontSize: '24px', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', fontWeight: 800, marginTop: '4px' }}>
                {mode === 'phishtra' ? '0.5 ms' : '250+ ms'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#444' }}>NETWORK_REQUIREMENT</div>
              <div style={{ fontSize: '14px', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', fontWeight: 700, marginTop: '8px' }}>
                {mode === 'phishtra' ? 'OFFLINE_PERMANENT' : 'WAN_CONNECTION'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#444' }}>PRIVACY_STATUS</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
                {mode === 'phishtra' ? (
                  <>
                    <EyeOff size={16} color="var(--primary)" />
                    <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--primary)', fontWeight: 800 }}>ZERO_DATA_EGRESS</span>
                  </>
                ) : (
                  <>
                    <HelpCircle size={16} color="var(--error)" />
                    <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--error)', fontWeight: 800 }}>CLOUD_TELEMETRY_RISK</span>
                  </>
                )}
              </div>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
}
