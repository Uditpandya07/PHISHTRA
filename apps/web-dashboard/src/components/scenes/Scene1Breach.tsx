import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import ScrambleText from '../animations/ScrambleText';

export default function Scene1Breach() {
  const [lines, setLines] = useState<string[]>([]);
  const [breached, setBreached] = useState(false);

  useEffect(() => {
    const sequence = [
      "23:01:04 - INBOUND CONNECTION_ESTABLISHED",
      "23:01:04 - CLOUD_WAF: SSL INSPECTION [BYPASSED]",
      "23:01:05 - DOMAIN_REPUTATION: NEUTRAL [0 DAYS OLD]",
      "23:01:05 - PAYLOAD_DELIVERY: DOM_INJECTION_DETECTED",
      "23:01:06 - SIGNATURE_MATCH: FALSE",
      "23:01:06 - ALERT: ZERO-DAY HEURISTIC FAILURE"
    ];
    let step = 0;
    const interval = setInterval(() => {
      if (step < sequence.length) {
        setLines(prev => [...prev, sequence[step]]);
        step++;
      } else {
        clearInterval(interval);
        setTimeout(() => setBreached(true), 500);
      }
    }, 400);
    return () => clearInterval(interval);
  }, []);

  return (
    <div style={{ height: '100vh', width: '100vw', background: '#050505', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', position: 'relative', overflow: 'hidden' }}>
      
      {!breached && (
        <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', fontSize: '14px', width: '100%', maxWidth: '600px', padding: '0 20px' }}>
          {lines.map((line, i) => (
            <div key={i} style={{ marginBottom: 12, color: line?.includes('FAILURE') || line?.includes('BYPASSED') ? 'var(--error)' : 'inherit' }}>
              <ScrambleText triggerOnMount>{line}</ScrambleText>
            </div>
          ))}
          <motion.div animate={{ opacity: [0,1,0] }} transition={{ repeat: Infinity, duration: 0.8 }} style={{ display: 'inline-block', width: 8, height: 16, background: 'var(--primary)', marginTop: 8 }} />
        </div>
      )}

      {breached && (
        <motion.div 
          initial={{ scale: 0.8, filter: 'blur(20px)', opacity: 0 }}
          animate={{ scale: 1, filter: 'blur(0px)', opacity: 1 }}
          transition={{ duration: 1.5, ease: "easeOut" }}
          style={{ textAlign: 'center', zIndex: 10 }}
        >
          <div className="glitching" data-text="THE PERIMETER" style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(3rem, 8vw, 120px)', fontWeight: 900, color: 'var(--error)', textTransform: 'uppercase', letterSpacing: '-2px', lineHeight: 0.9 }}>
            THE PERIMETER
          </div>
          <div className="glitching" data-text="HAS FALLEN" style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(3rem, 8vw, 120px)', fontWeight: 900, color: 'var(--error)', textTransform: 'uppercase', letterSpacing: '-2px', lineHeight: 0.9 }}>
            HAS FALLEN
          </div>
          
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 2, duration: 1 }}
            style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', marginTop: 60, letterSpacing: '4px', fontSize: '12px' }}
          >
            SCROLL TO DEPLOY ON-DEVICE COUNTERMEASURES
          </motion.div>
        </motion.div>
      )}
      
      {/* Subtle pulsing background when breached */}
      {breached && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.1 }}
          transition={{ duration: 2 }}
          style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at center, var(--error) 0%, transparent 60%)', zIndex: 0 }}
        />
      )}
    </div>
  );
}
