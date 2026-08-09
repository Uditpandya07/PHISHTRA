import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { Globe, Activity, ShieldCheck, AlertTriangle } from 'lucide-react';

export default function Scene6CommandCenter() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end end"]
  });

  // Scale up the command center as we scroll into it
  const scale = useTransform(scrollYProgress, [0, 0.4], [0.8, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.4], [0, 1]);

  // Parallax elements
  const leftPanelY = useTransform(scrollYProgress, [0.3, 0.7], [50, 0]);
  const rightPanelY = useTransform(scrollYProgress, [0.3, 0.7], [-50, 0]);

  return (
    <div ref={containerRef} style={{ height: '300vh', background: '#050505', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        
        <motion.div
          style={{
            width: '1200px',
            height: '700px',
            scale,
            opacity,
            display: 'grid',
            gridTemplateColumns: '300px 1fr 300px',
            gap: 24,
            padding: 24,
            border: '1px solid #333',
            borderRadius: '16px',
            background: 'rgba(10,10,10,0.8)',
            backdropFilter: 'blur(10px)',
          }}
        >
          {/* Left Panel: Metrics */}
          <motion.div style={{ display: 'flex', flexDirection: 'column', gap: 16, y: leftPanelY }}>
            <div style={{ padding: 20, background: '#111', border: '1px solid #222', borderRadius: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#666', marginBottom: 12 }}>
                <Activity size={16} /> LIVE_THREATS_BLOCKED
              </div>
              <div style={{ fontSize: '48px', fontFamily: 'var(--font-heading)', color: 'var(--primary)' }}>
                14,293
              </div>
            </div>
            
            <div style={{ padding: 20, background: '#111', border: '1px solid #222', borderRadius: 8, flex: 1 }}>
               <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#666', marginBottom: 12 }}>
                <AlertTriangle size={16} /> RECENT_VECTORS
              </div>
              {[1,2,3,4,5].map(i => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #222', fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                   <span style={{ color: 'var(--text-primary)' }}>0x{Math.floor(Math.random()*10000).toString(16)}</span>
                   <span style={{ color: 'var(--error)' }}>BLOCKED</span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Center: The Globe / Map Placeholder */}
          <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>
             {/* We use CSS grid to mock a latitude/longitude wireframe globe since we aren't loading Three.js here to save performance, or just a beautiful SVG */}
             <Globe size={300} color="#1a1a1a" strokeWidth={1} style={{ position: 'absolute' }} />
             
             {/* Simulated attack arcs */}
             <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
               <path d="M 200 400 Q 300 200 400 300" fill="none" stroke="var(--error)" strokeWidth="2" strokeDasharray="5 5" opacity="0.5" />
               <path d="M 100 200 Q 300 100 500 200" fill="none" stroke="var(--primary)" strokeWidth="2" opacity="0.5" />
             </svg>

             <div style={{ position: 'absolute', bottom: 20, left: 20, fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-primary)', background: 'transparent', padding: '8px 16px', border: '1px solid #333' }}>
               GLOBAL_THREAT_MATRIX
             </div>
          </div>

          {/* Right Panel: Agent Status */}
          <motion.div style={{ display: 'flex', flexDirection: 'column', gap: 16, y: rightPanelY }}>
            <div style={{ padding: 20, background: '#111', border: '1px solid #222', borderRadius: 8, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#666', marginBottom: 12 }}>
                <ShieldCheck size={16} /> ACTIVE_ENDPOINTS
              </div>
              <div style={{ fontSize: '32px', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', marginBottom: 24 }}>
                8,092
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                  <div style={{ width: 8, height: 8, background: 'var(--primary)', borderRadius: '50%' }}/> NYC_DATACENTER (ONLINE)
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                  <div style={{ width: 8, height: 8, background: 'var(--primary)', borderRadius: '50%' }}/> LON_DATACENTER (ONLINE)
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                  <div style={{ width: 8, height: 8, background: 'var(--warning)', borderRadius: '50%' }}/> SGP_DATACENTER (UPDATING)
                </div>
              </div>
            </div>
          </motion.div>

        </motion.div>
      </div>
    </div>
  );
}
