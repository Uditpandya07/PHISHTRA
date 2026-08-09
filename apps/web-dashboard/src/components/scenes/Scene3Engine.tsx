import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import ScrambleText from '../animations/ScrambleText';

export default function Scene3Engine() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end start"]
  });

  const progress = useTransform(scrollYProgress, [0.3, 0.6], [0, 1]);

  return (
    <div ref={containerRef} style={{ minHeight: '200vh', background: '#050505', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        
        <div style={{ textAlign: 'center', marginBottom: 80, zIndex: 10 }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '56px', fontWeight: 900, textTransform: 'uppercase', marginBottom: 16 }}>
            SUB-MILLISECOND<br/><span style={{ color: 'transparent', WebkitTextStroke: '1px var(--primary)' }}>LOCAL INFERENCE</span>
          </h2>
          <p style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-secondary)', maxWidth: '500px', margin: '0 auto' }}>
            Traditional security routes your data to the cloud. Phishtra runs a highly optimized ONNX neural network directly in your memory buffer. Zero network latency.
          </p>
        </div>

        {/* Neural Network Visualization */}
        <div style={{ position: 'relative', width: '800px', height: '400px' }}>
          
          {/* Cloud Path (Failing/Slow) */}
          <div style={{ position: 'absolute', top: 50, left: 0, width: '100%', height: '1px', background: 'rgba(255,0,0,0.2)', borderStyle: 'dashed' }}>
            <motion.div 
              style={{ position: 'absolute', top: -4, left: 0, width: 8, height: 8, background: 'var(--error)', borderRadius: '50%' }}
              animate={{ x: [0, 400], opacity: [1, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
            />
            <span style={{ position: 'absolute', top: -20, left: '50%', transform: 'translateX(-50%)', fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--error)' }}>
              [LATENCY: 400ms] CLOUD_API_REQUEST
            </span>
          </div>

          {/* Local Path (Fast/Neural) */}
          <div style={{ position: 'absolute', top: '50%', left: 0, width: '100%', transform: 'translateY(-50%)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              
              {/* Input Node */}
              <div style={{ width: 60, height: 60, border: '2px solid var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--primary)' }}>
                DOM
              </div>

              {/* Hidden Layers */}
              <div style={{ display: 'flex', gap: 40 }}>
                {[1, 2, 3].map((layer) => (
                  <div key={layer} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {[1, 2, 3, 4].map((node) => (
                      <motion.div 
                        key={node} 
                        style={{ width: 16, height: 16, borderRadius: '50%', border: '1px solid var(--primary)', background: 'rgba(0,255,255,0.05)' }}
                        animate={{ 
                          background: ['rgba(0,255,255,0.05)', 'rgba(0,255,255,0.8)', 'rgba(0,255,255,0.05)'],
                          scale: [1, 1.2, 1]
                        }}
                        transition={{ 
                          duration: 0.5, 
                          repeat: Infinity, 
                          delay: (layer * 0.1) + (Math.random() * 0.2) 
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>

              {/* Output Tensor */}
              <div style={{ width: 100, height: 100, background: 'var(--primary)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-inverse)', boxShadow: '0 0 40px rgba(0,255,255,0.3)' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', fontWeight: 800 }}>TENSOR_OUT</span>
                <span style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 900 }}>98%</span>
              </div>
            </div>

            {/* Connecting lines SVG */}
            <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: -1, pointerEvents: 'none' }}>
              {/* Draw random connecting lines between layers */}
              <path d="M 60 200 L 250 100 M 60 200 L 250 160 M 60 200 L 250 220 M 60 200 L 250 280" stroke="rgba(0,255,255,0.1)" strokeWidth="1" />
              <path d="M 266 100 L 306 100 M 266 160 L 306 160 M 266 220 L 306 220 M 266 280 L 306 280" stroke="rgba(0,255,255,0.1)" strokeWidth="1" />
              <path d="M 322 100 L 362 100 M 322 160 L 362 160 M 322 220 L 362 220 M 322 280 L 362 280" stroke="rgba(0,255,255,0.1)" strokeWidth="1" />
              <path d="M 378 100 L 700 200 M 378 160 L 700 200 M 378 220 L 700 200 M 378 280 L 700 200" stroke="rgba(0,255,255,0.1)" strokeWidth="1" />
            </svg>
            
            <span style={{ position: 'absolute', bottom: -40, left: '50%', transform: 'translateX(-50%)', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--primary)', letterSpacing: '2px' }}>
              <ScrambleText triggerOnMount>EXECUTION_TIME: 0.24ms</ScrambleText>
            </span>
          </div>

        </div>

      </div>
    </div>
  );
}
