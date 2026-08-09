import { useState } from 'react';
import { motion } from 'framer-motion';

export default function Scene4Heuristic() {
  const [entropy, setEntropy] = useState(0.8);
  const [visualMatch, setVisualMatch] = useState(0.9);
  const [domSimilarity, setDomSimilarity] = useState(0.85);

  const threatScore = Math.min(100, Math.round((entropy * 30) + (visualMatch * 40) + (domSimilarity * 30)));
  const isThreat = threatScore > 75;

  return (
    <div style={{ minHeight: '100vh', background: '#0a0a0c', padding: '120px 40px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      
      <div style={{ textAlign: 'center', marginBottom: 80 }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '56px', fontWeight: 900, textTransform: 'uppercase', marginBottom: 16 }}>
          DECISION <span style={{ color: 'var(--primary)' }}>MATRIX</span>
        </h2>
        <p style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto' }}>
          Interact with the live weights. Phishtra doesn't rely on static blocklists. Our AI measures thousands of visual and structural anomalies in real-time.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 60, width: '100%', maxWidth: '1200px' }}>
        
        {/* Sliders */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 40 }}>
          
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '12px', marginBottom: 12, color: 'var(--text-secondary)' }}>
              <span>DOMAIN_ENTROPY</span>
              <span style={{ color: 'var(--text-primary)' }}>{Math.round(entropy * 100)}%</span>
            </div>
            <input 
              type="range" 
              min="0" max="1" step="0.01" 
              value={entropy}
              onChange={(e) => setEntropy(parseFloat(e.target.value))}
              style={{ width: '100%', cursor: 'pointer', accentColor: 'var(--primary)' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '12px', marginBottom: 12, color: 'var(--text-secondary)' }}>
              <span>VISUAL_BRAND_SPOOFING</span>
              <span style={{ color: 'var(--text-primary)' }}>{Math.round(visualMatch * 100)}%</span>
            </div>
            <input 
              type="range" 
              min="0" max="1" step="0.01" 
              value={visualMatch}
              onChange={(e) => setVisualMatch(parseFloat(e.target.value))}
              style={{ width: '100%', cursor: 'pointer', accentColor: 'var(--primary)' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '12px', marginBottom: 12, color: 'var(--text-secondary)' }}>
              <span>DOM_STRUCTURAL_SIMILARITY</span>
              <span style={{ color: 'var(--text-primary)' }}>{Math.round(domSimilarity * 100)}%</span>
            </div>
            <input 
              type="range" 
              min="0" max="1" step="0.01" 
              value={domSimilarity}
              onChange={(e) => setDomSimilarity(parseFloat(e.target.value))}
              style={{ width: '100%', cursor: 'pointer', accentColor: 'var(--primary)' }}
            />
          </div>

        </div>

        {/* Big Gauge */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <motion.div 
            style={{ 
              width: 300, 
              height: 300, 
              borderRadius: '50%', 
              border: `10px solid ${isThreat ? 'var(--error)' : 'var(--success)'}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: isThreat ? '0 0 80px rgba(255,0,0,0.2)' : '0 0 80px rgba(0,255,0,0.1)',
              background: 'rgba(0,0,0,0.5)',
              backdropFilter: 'blur(10px)'
            }}
            animate={{ borderColor: isThreat ? '#ff3333' : '#33ff55' }}
            transition={{ duration: 0.3 }}
          >
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', letterSpacing: '2px', marginBottom: 8 }}>
              TENSOR_SCORE
            </div>
            <motion.div 
              key={threatScore}
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              style={{ fontFamily: 'var(--font-heading)', fontSize: '96px', fontWeight: 900, lineHeight: 0.9, color: isThreat ? 'var(--error)' : 'var(--success)' }}
            >
              {threatScore}
            </motion.div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: isThreat ? 'var(--error)' : 'var(--success)', marginTop: 12, fontWeight: 800 }}>
              {isThreat ? 'CRITICAL_THREAT' : 'SAFE_ENVIRONMENT'}
            </div>
          </motion.div>
        </div>

      </div>
    </div>
  );
}
