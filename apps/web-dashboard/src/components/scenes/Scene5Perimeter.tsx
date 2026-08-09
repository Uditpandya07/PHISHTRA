import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { Lock, CloudOff } from 'lucide-react';

export default function Scene5Perimeter() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end start"]
  });

  const pathLength = useTransform(scrollYProgress, [0.3, 0.6], [0, 1]);

  return (
    <div ref={containerRef} style={{ minHeight: '150vh', background: '#e4e4e7', color: 'var(--text-inverse)', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        
        <div style={{ display: 'flex', width: '100%', maxWidth: '1400px', padding: '0 40px', gap: 80, alignItems: 'center' }}>
          
          <div style={{ flex: 1 }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '72px', fontWeight: 900, lineHeight: 1, textTransform: 'uppercase', marginBottom: 32 }}>
              THE DATA<br/>NEVER LEAVES
            </h2>
            <p style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', color: '#3f3f46', lineHeight: 1.6, borderLeft: '4px solid #000', paddingLeft: 24 }}>
              Zero logs. Zero cloud telemetry. Everything from DOM extraction to ONNX inference happens strictly within your local memory perimeter. Corporate compliance mathematically guaranteed.
            </p>
          </div>

          <div style={{ flex: 1, position: 'relative', height: '600px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            
            {/* The blueprint diagram */}
            <svg width="100%" height="100%" viewBox="0 0 400 400" style={{ position: 'absolute', inset: 0, opacity: 0.2 }}>
              <defs>
                <pattern id="blueprint-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#000" strokeWidth="1"/>
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#blueprint-grid)" />
            </svg>

            {/* Architecture Nodes */}
            <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '60px 0' }}>
              
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '14px', zIndex: 10, background: '#e4e4e7', padding: '10px 20px', border: '2px solid #000' }}>
                <CloudOff size={24} />
                EXTERNAL_CLOUD (UNTRUSTED)
              </div>

              {/* The Hard Boundary */}
              <div style={{ position: 'absolute', top: '50%', left: 0, width: '100%', height: 4, background: 'transparent', transform: 'translateY(-50%)' }}>
                <div style={{ position: 'absolute', right: 20, top: -24, fontFamily: 'var(--font-mono)', fontSize: '10px', fontWeight: 800 }}>LOCAL_DEVICE_PERIMETER</div>
              </div>

              {/* Animated Data Path Bouncing Off Perimeter */}
              <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 5 }}>
                <motion.path 
                  d="M 200 340 L 200 200"
                  fill="none"
                  stroke="#ff3333"
                  strokeWidth="4"
                  strokeDasharray="10 10"
                  style={{ pathLength }}
                />
                <circle cx="200" cy="200" r="8" fill="#ff3333" />
              </svg>

              <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '14px', zIndex: 10, background: 'transparent', color: 'var(--text-primary)', padding: '20px 40px' }}>
                <Lock size={24} color="#33ffcc" />
                PHISHTRA_LOCAL_ENGINE
              </div>

            </div>

          </div>

        </div>

      </div>
    </div>
  );
}
