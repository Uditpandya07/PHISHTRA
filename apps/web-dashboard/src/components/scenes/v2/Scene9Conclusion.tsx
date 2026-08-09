import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';

export default function Scene9Conclusion() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end end"]
  });

  const scale = useTransform(scrollYProgress, [0, 0.5], [2, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.5], [0, 1]);
  const textY = useTransform(scrollYProgress, [0.5, 0.8], [50, 0]);
  const textOpacity = useTransform(scrollYProgress, [0.5, 0.8], [0, 1]);

  return (
    <div ref={containerRef} style={{ height: '200vh', background: 'transparent', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        
        {/* Background Network Pull-out */}
        <motion.div
          style={{
            position: 'absolute',
            inset: -500,
            backgroundImage: 'radial-gradient(circle at center, transparent 0%, #000 70%), linear-gradient(rgba(0, 255, 204, 0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 255, 204, 0.05) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 40px 40px, 40px 40px',
            scale,
            opacity,
            zIndex: 0
          }}
        />

        <motion.div 
          style={{ 
            zIndex: 10, 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center',
            y: textY,
            opacity: textOpacity
          }}
        >
          <div style={{ width: 40, height: 40, background: '#fff', marginBottom: 40 }} /> {/* Minimal logo marker */}
          
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '72px', color: 'var(--text-primary)', textAlign: 'center', margin: '0 0 24px 0', lineHeight: 1.1 }}>
            THE PERIMETER<br/>IS YOURS AGAIN.
          </h2>
          
          <div style={{ fontFamily: 'var(--font-mono)', color: '#666', fontSize: '18px', letterSpacing: '2px' }}>
            INITIATE_PHISHTRA_INTEGRATION
          </div>
        </motion.div>

      </div>
    </div>
  );
}
