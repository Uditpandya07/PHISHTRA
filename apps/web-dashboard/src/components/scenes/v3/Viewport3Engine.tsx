import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Play, RefreshCw } from 'lucide-react';

const FEATURES = [
  'URL_LENGTH',
  'DOM_ENTROPY',
  'TLS_HANDSHAKE',
  'SSL_CERTIFICATE',
  'HIDDEN_INPUTS',
  'JAVASCRIPT_INJECTION',
  'DOM_BEHAVIOR_MUTATION'
];

export default function Viewport3Engine() {
  const [status, setStatus] = useState<'idle' | 'running' | 'completed'>('idle');
  const [score, setScore] = useState(0);

  const startInference = () => {
    setStatus('running');
    setScore(0);
  };

  useEffect(() => {
    if (status !== 'running') return;
    
    // Simulate node traversal over time
    const timer = setTimeout(() => {
      // Begin counting up score
      let current = 0;
      const interval = setInterval(() => {
        current += 2.45;
        if (current >= 99.87) {
          setScore(99.87);
          setStatus('completed');
          clearInterval(interval);
        } else {
          setScore(Number(current.toFixed(2)));
        }
      }, 30);
      return () => clearInterval(interval);
    }, 1500);

    return () => clearTimeout(timer);
  }, [status]);

  const reset = () => {
    setStatus('idle');
    setScore(0);
  };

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
          Your password never leaves your device.
        </h2>
        <p style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
          Phishtra analyzes suspicious websites locally, allowing threats to be detected in milliseconds without sending your browsing data to external servers.
        </p>
      </div>

      {status === 'completed' && (
        <div style={{ position: 'absolute', top: 40, right: 40 }}>
          <button 
            onClick={reset}
            style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #333', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <RefreshCw size={12} /> RUN_AGAIN
          </button>
        </div>
      )}

      {/* Laboratory Workspace */}
      <div style={{ width: '1100px', display: 'grid', gridTemplateColumns: '300px 1fr 280px', gap: '60px', alignItems: 'center', zIndex: 10 }}>
        
        {/* Left: Input features list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', borderBottom: '1px solid #222', paddingBottom: '8px', marginBottom: '8px' }}>
            [ LOCAL_FEATURE_EXTRACTION ]
          </div>
          {FEATURES.map((feat, i) => (
            <motion.div 
              key={feat}
              animate={{
                borderColor: status === 'running' ? 'var(--primary)' : '#222',
                color: status === 'running' ? 'var(--primary)' : '#888',
                background: status === 'running' ? 'rgba(0,255,204,0.02)' : '#0d0d0f'
              }}
              transition={{ delay: i * 0.1 }}
              style={{ padding: '12px 16px', border: '1px solid var(--border-color)', borderRadius: '4px', fontFamily: 'var(--font-mono)', fontSize: '12px', position: 'relative' }}
            >
              {feat}
              
              {/* Flight Capsule */}
              {status === 'running' && (
                <motion.div 
                  initial={{ left: '0%' }}
                  animate={{ left: '100%', opacity: [0, 1, 0] }}
                  transition={{ duration: 1, delay: i * 0.15, ease: 'easeIn' }}
                  style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: '12px', height: '6px', background: 'var(--primary)', borderRadius: '3px' }}
                />
              )}
            </motion.div>
          ))}
        </div>

        {/* Center: Neural Network Nodes */}
        <div style={{ position: 'relative', height: '400px', display: 'flex', justifyContent: 'space-around', alignItems: 'center', border: '1px solid #111', background: 'rgba(5,5,5,0.8)', padding: '24px', borderRadius: '8px' }}>
          
          {/* Layer 1 Nodes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {[1, 2, 3, 4].map(i => (
              <motion.div 
                key={`l1-${i}`}
                animate={{
                  borderColor: status === 'running' ? 'var(--primary)' : '#222',
                  background: status === 'running' ? 'rgba(0,255,204,0.1)' : '#000',
                  boxShadow: status === 'running' ? '0 0 15px rgba(0,255,204,0.2)' : 'none'
                }}
                transition={{ delay: 0.5 + i * 0.05 }}
                style={{ width: '48px', height: '48px', border: '1px solid var(--border-color)', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#444' }}
              >
                N1_{i}
              </motion.div>
            ))}
          </div>

          {/* Layer 2 Nodes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '30px' }}>
            {[1, 2, 3].map(i => (
              <motion.div 
                key={`l2-${i}`}
                animate={{
                  borderColor: status === 'running' ? 'var(--secondary)' : '#222',
                  background: status === 'running' ? 'rgba(280,100%,55%,0.1)' : '#000',
                  boxShadow: status === 'running' ? '0 0 15px rgba(280,100%,55%,0.2)' : 'none'
                }}
                transition={{ delay: 1.0 + i * 0.05 }}
                style={{ width: '48px', height: '48px', border: '1px solid var(--border-color)', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#444' }}
              >
                N2_{i}
              </motion.div>
            ))}
          </div>

          {/* Layer 3 Nodes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '40px' }}>
            {[1, 2].map(i => (
              <motion.div 
                key={`l3-${i}`}
                animate={{
                  borderColor: status === 'running' ? 'var(--error)' : '#222',
                  background: status === 'running' ? 'rgba(255,0,60,0.1)' : '#000',
                  boxShadow: status === 'running' ? '0 0 15px rgba(255,0,60,0.2)' : 'none'
                }}
                transition={{ delay: 1.5 + i * 0.05 }}
                style={{ width: '48px', height: '48px', border: '1px solid var(--border-color)', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#444' }}
              >
                N3_{i}
              </motion.div>
            ))}
          </div>

        </div>

        {/* Right: Decision Confidence score */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '32px', height: '360px', position: 'relative' }}>
          
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', borderBottom: '1px solid #222', paddingBottom: '8px', width: '100%', textAlign: 'center', marginBottom: '24px' }}>
            [ MODEL_DECISION ]
          </div>

          {status === 'idle' && (
            <button 
              onClick={startInference}
              style={{
                width: '70px', height: '70px',
                borderRadius: '50%',
                background: 'var(--primary)',
                color: '#000',
                border: 'none',
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 0 25px var(--primary)',
                transition: 'transform 0.2s'
              }}
              className="hover-trigger"
            >
              <Play size={24} />
            </button>
          )}

          {(status === 'running' || status === 'completed') && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
              <div style={{ position: 'relative', width: '140px', height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                
                {/* SVG Gauge */}
                <svg width="140" height="140" viewBox="0 0 140 140" style={{ transform: 'rotate(-90deg)', position: 'absolute' }}>
                  <circle cx="70" cy="70" r="60" fill="none" stroke="#111" strokeWidth="6" />
                  <motion.circle 
                    cx="70" cy="70" r="60" 
                    fill="none" 
                    stroke="var(--error)" 
                    strokeWidth="6" 
                    strokeDasharray="377"
                    animate={{ strokeDashoffset: 377 - (377 * score) / 100 }}
                    transition={{ ease: 'easeOut' }}
                  />
                </svg>

                <div style={{ display: 'flex', alignItems: 'baseline', zIndex: 5 }}>
                  <span style={{ fontSize: '32px', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--error)' }}>
                    {Math.floor(score)}
                  </span>
                  <span style={{ fontSize: '14px', color: 'var(--error)', fontWeight: 800 }}>%</span>
                </div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <span style={{ display: 'block', fontFamily: 'var(--font-mono)', color: 'var(--error)', fontSize: '14px', fontWeight: 800, letterSpacing: '2px' }}>
                  {score > 90 ? 'MALICIOUS_THREAT' : 'CALCULATING...'}
                </span>
                <span style={{ display: 'block', fontSize: '11px', color: '#555', marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                  ONNX_LOCAL_DECISION
                </span>
              </div>
            </div>
          )}

        </div>

      </div>

    </div>
  );
}
