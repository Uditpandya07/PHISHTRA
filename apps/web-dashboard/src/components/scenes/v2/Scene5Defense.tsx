import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { Shield, Zap, XOctagon } from 'lucide-react';

export default function Scene5Defense() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end end"]
  });

  // Incoming Attack Path
  const attackPathProgress = useTransform(scrollYProgress, [0.2, 0.5], [0, 1]);
  
  // Perimeter Shield Activation
  const shieldOpacity = useTransform(scrollYProgress, [0.4, 0.5], [0, 1]);
  const shieldScale = useTransform(scrollYProgress, [0.4, 0.5], [0.8, 1]);

  // Attack shattered on impact
  const shatterOpacity = useTransform(scrollYProgress, [0.5, 0.6], [0, 1]);
  const shatterSpread = useTransform(scrollYProgress, [0.5, 0.7], [0, 100]);

  // Retaliation / Quarantine
  const quarantineOpacity = useTransform(scrollYProgress, [0.7, 0.9], [0, 1]);
  const quarantineY = useTransform(scrollYProgress, [0.7, 0.9], [50, 0]);

  return (
    <div ref={containerRef} style={{ height: '400vh', background: '#050505', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        
        <div style={{ position: 'absolute', top: 80, right: 80, textAlign: 'right' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', margin: 0 }}>ACTIVE DEFENSE</h2>
          <p style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary)' }}>THREAT_NEUTRALIZATION_PROTOCOL</p>
        </div>

        <div style={{ position: 'relative', width: '1000px', height: '400px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          
          {/* External Threat Source */}
          <div style={{ position: 'absolute', left: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 80, height: 80, background: '#111', border: '2px dashed var(--error)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <XOctagon color="var(--error)" size={32} />
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--error)' }}>MALICIOUS_C2</div>
          </div>

          {/* Incoming Attack Trail */}
          <svg width="400" height="100" style={{ position: 'absolute', left: 100 }}>
            <motion.path 
              d="M 0 50 L 400 50" 
              fill="none" 
              stroke="var(--error)" 
              strokeWidth="4"
              strokeDasharray="10 10"
              style={{ pathLength: attackPathProgress }}
            />
          </svg>

          {/* The Phishtra Shield (Glass Wall) */}
          <motion.div
            style={{
              position: 'absolute',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '20px',
              height: '300px',
              background: 'rgba(0, 255, 204, 0.2)',
              borderLeft: '4px solid var(--primary)',
              boxShadow: '0 0 40px rgba(0, 255, 204, 0.4)',
              opacity: shieldOpacity,
              scaleY: shieldScale,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 10
            }}
          >
            <Shield size={32} color="var(--primary)" style={{ position: 'absolute', left: -40 }} />
          </motion.div>

          {/* Shatter Particles (Neutralized Attack) */}
          {[...Array(6)].map((_, i) => (
             <motion.div
               key={i}
               style={{
                 position: 'absolute',
                 left: '50%',
                 width: 8, height: 8,
                 background: 'var(--error)',
                 opacity: shatterOpacity,
                 x: useTransform(shatterSpread, v => v * (Math.random() * 2 - 1)),
                 y: useTransform(shatterSpread, v => v * (Math.random() * 2 - 1)),
                 rotate: useTransform(shatterSpread, v => v * 3),
                 zIndex: 11
               }}
             />
          ))}

          {/* Quarantined Domain Feed */}
          <motion.div
            style={{
              position: 'absolute',
              right: 0,
              width: '300px',
              background: '#111',
              border: '1px solid #333',
              padding: '20px',
              opacity: quarantineOpacity,
              y: quarantineY,
              display: 'flex',
              flexDirection: 'column',
              gap: 12
            }}
          >
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#666', borderBottom: '1px solid #333', paddingBottom: 8, marginBottom: 8 }}>
              [ LOCAL_QUARANTINE_LOG ]
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-primary)' }}>
              <Zap size={14} color="var(--primary)" /> Connection Severed
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-primary)' }}>
              <Zap size={14} color="var(--primary)" /> Script Execution Blocked
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-primary)' }}>
              <Zap size={14} color="var(--primary)" /> Domain Added to Local Blacklist
            </div>
          </motion.div>

        </div>

      </div>
    </div>
  );
}
