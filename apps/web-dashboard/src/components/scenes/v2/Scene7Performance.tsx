import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { Server, Cpu, Cloud, Database } from 'lucide-react';

export default function Scene7Performance() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end end"]
  });

  // The race!
  const localProgress = useTransform(scrollYProgress, [0.2, 0.4], [0, 100]); // Finishes at 0.4
  const cloudProgress = useTransform(scrollYProgress, [0.2, 0.9], [0, 100]); // Finishes at 0.9

  return (
    <div ref={containerRef} style={{ height: '400vh', background: '#050505', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        
        <div style={{ position: 'absolute', top: 80, left: 80 }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', margin: 0 }}>LATENCY BENCHMARK</h2>
          <p style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary)' }}>SUB_MILLISECOND_EXECUTION</p>
        </div>

        <div style={{ width: '800px', display: 'flex', flexDirection: 'column', gap: 60 }}>
          
          {/* Top Track: Local ONNX (Phishtra) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Cpu size={16} /> PHISHTRA_LOCAL_ONNX</div>
              <div style={{ color: 'var(--primary)' }}>0.5ms</div>
            </div>
            
            <div style={{ position: 'relative', height: 40, background: '#111', borderRadius: 4, overflow: 'hidden' }}>
              <motion.div 
                style={{ 
                  position: 'absolute', 
                  top: 0, left: 0, bottom: 0, 
                  background: 'var(--primary)', 
                  width: useTransform(localProgress, v => `${v}%`),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  paddingRight: 16
                }}
              >
                <Database size={16} color="#000" />
              </motion.div>
            </div>
          </div>

          {/* Bottom Track: Traditional Cloud (Others) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', color: '#666' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Cloud size={16} /> TRADITIONAL_CLOUD_API</div>
              <div>250ms+</div>
            </div>
            
            <div style={{ position: 'relative', height: 40, background: '#111', borderRadius: 4, overflow: 'hidden' }}>
              <motion.div 
                style={{ 
                  position: 'absolute', 
                  top: 0, left: 0, bottom: 0, 
                  background: '#333', 
                  width: useTransform(cloudProgress, v => `${v}%`),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  paddingRight: 16
                }}
              >
                <Server size={16} color="#000" />
              </motion.div>
            </div>
          </div>

          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: '#666', borderLeft: '2px solid #333', paddingLeft: 16 }}>
            By moving intelligence to the edge, Phishtra eliminates network round-trips.<br/>
            Threats are identified before the DOM finishes painting.
          </div>

        </div>

      </div>
    </div>
  );
}
