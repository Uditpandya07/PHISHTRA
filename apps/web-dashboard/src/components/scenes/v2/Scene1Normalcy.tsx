import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';

export default function Scene1Normalcy() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"]
  });

  // The glitch effect intensifies as we scroll down the 300vh container
  const glitchOpacity = useTransform(scrollYProgress, [0.3, 0.7], [0, 1]);
  // Use a string output for invert because framer-motion interpolate numeric values, but we need it inside a filter string
  // Actually it's easier to build the filter string in the style attribute
  
  const bgInvert = useTransform(scrollYProgress, [0.4, 0.8], [0, 100]);
  const skew = useTransform(scrollYProgress, [0.5, 0.9], [0, -10]);
  const blur = useTransform(scrollYProgress, [0.6, 0.9], [0, 10]);

  // We have to use useTransform to generate the actual CSS strings to avoid hydration errors or type errors
  const filterStyle = useTransform(
    [bgInvert, blur],
    ([i, b]) => `invert(${i}%) blur(${b}px)`
  );
  
  const transformStyle = useTransform(
    skew,
    s => `skewY(${s}deg)`
  );

  return (
    <div ref={containerRef} style={{ height: '300vh', position: 'relative', background: '#ffffff', color: 'var(--text-inverse)', overflow: 'hidden' }}>
      
      <motion.div 
        style={{ 
          position: 'sticky', 
          top: 0, 
          height: '100vh', 
          display: 'flex', 
          flexDirection: 'column',
          alignItems: 'center', 
          justifyContent: 'center',
          filter: filterStyle,
          transform: transformStyle,
        }}
      >
        
        {/* Fake "Normal" UI */}
        <div style={{ maxWidth: '800px', textAlign: 'center', zIndex: 2, padding: '40px' }}>
          <h1 style={{ fontFamily: 'Inter, sans-serif', fontSize: '64px', fontWeight: 700, letterSpacing: '-2px', marginBottom: 24 }}>
            Simplify your workflow today.
          </h1>
          <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '24px', color: '#555', marginBottom: 40 }}>
            The best way to manage your enterprise data in the cloud. Fast, secure, and beautiful.
          </p>
          <div style={{ display: 'flex', gap: 16, justifyContent: 'center' }}>
            <div style={{ padding: '16px 32px', background: '#0066ff', color: 'var(--text-primary)', borderRadius: '8px', fontWeight: 600 }}>Get Started</div>
            <div style={{ padding: '16px 32px', border: '1px solid #ccc', color: '#333', borderRadius: '8px', fontWeight: 600 }}>Book Demo</div>
          </div>
        </div>

        {/* The Corruption Overlay */}
        <motion.div 
          style={{ 
            position: 'absolute', 
            inset: 0, 
            opacity: glitchOpacity,
            pointerEvents: 'none',
            zIndex: 10,
            background: `repeating-linear-gradient(
              0deg,
              transparent,
              transparent 2px,
              rgba(255, 0, 0, 0.3) 2px,
              rgba(255, 0, 0, 0.3) 4px
            )`,
            mixBlendMode: 'difference'
          }}
        />

        <motion.div
           style={{
             position: 'absolute',
             bottom: '20%',
             opacity: useTransform(scrollYProgress, [0.7, 0.9], [0, 1]),
             fontFamily: 'var(--font-mono)',
             color: '#ff003c',
             fontSize: '48px',
             fontWeight: 900,
             zIndex: 20,
             textTransform: 'uppercase',
             textAlign: 'center',
             letterSpacing: '4px'
           }}
        >
          CRITICAL INTEGRITY FAILURE<br/>
          <span style={{ fontSize: '18px', color: 'var(--text-primary)' }}>[ DOM MUTATION DETECTED ]</span>
        </motion.div>

      </motion.div>
    </div>
  );
}
