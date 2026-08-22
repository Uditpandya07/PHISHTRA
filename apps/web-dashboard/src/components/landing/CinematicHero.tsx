import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import MagneticButton from '../animations/MagneticButton';
import { ShieldCheck } from 'lucide-react';

export default function CinematicHero() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  // We make this section 200vh tall to allow scrolling through the cinematic intro
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"]
  });

  // Intro text fades out as we scroll
  const opacityIntro = useTransform(scrollYProgress, [0, 0.4], [1, 0]);
  const yIntro = useTransform(scrollYProgress, [0, 0.4], [0, -50]);

  // Main logo/text fades in
  const opacityLogo = useTransform(scrollYProgress, [0.3, 0.6, 0.9, 1], [0, 1, 1, 0]);
  const scaleLogo = useTransform(scrollYProgress, [0.3, 0.6], [0.8, 1]);
  const yLogo = useTransform(scrollYProgress, [0.3, 0.6, 0.9, 1], [50, 0, 0, -50]);

  return (
    <div ref={containerRef} style={{ height: '200vh', position: 'relative', zIndex: 10 }}>
      {/* Sticky container that stays in view while we scroll through the 200vh */}
      <div style={{ position: 'sticky', top: 0, height: '100vh', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        
        {/* State 1: The Intro */}
        <motion.div style={{ position: 'absolute', opacity: opacityIntro, y: yIntro, textAlign: 'center', padding: '0 24px', pointerEvents: 'none' }}>
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(0, 240, 255, 0.08)',
              border: '1px solid rgba(0, 240, 255, 0.2)',
              padding: '8px 16px',
              borderRadius: '30px',
              color: 'var(--primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              fontWeight: 700,
              letterSpacing: '1px',
              marginBottom: '24px'
            }}
          >
            <ShieldCheck size={16} />
            <span>PHISHING DEFENSE ACTIVE</span>
          </motion.div>
          
          <h1 style={{ fontSize: 'clamp(40px, 6vw, 80px)', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', margin: '0 0 16px', letterSpacing: '-2px' }}>
            The Web is <span style={{ color: 'var(--error)', textShadow: '0 0 40px rgba(255,50,50,0.4)' }}>Dangerous</span>.
          </h1>
          <p style={{ fontSize: 'clamp(18px, 2vw, 24px)', color: 'var(--text-secondary)', margin: 0, fontFamily: 'var(--font-sans)', maxWidth: '600px' }}>
            Scroll down to discover the next evolution in on-device phishing defense.
          </p>
        </motion.div>

        {/* State 2: The Reveal */}
        <motion.div style={{ position: 'absolute', opacity: opacityLogo, y: yLogo, scale: scaleLogo, textAlign: 'center', padding: '0 24px' }}>
          <h1 style={{ fontSize: 'clamp(48px, 8vw, 100px)', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', margin: '0 0 16px', letterSpacing: '-2px' }}>
            Meet <span style={{ color: 'var(--primary)', textShadow: '0 0 40px rgba(0,240,255,0.4)' }}>Phishtra</span>.
          </h1>
          <p style={{ fontSize: 'clamp(18px, 2vw, 24px)', color: 'var(--text-secondary)', margin: '0 auto 40px', fontFamily: 'var(--font-sans)', maxWidth: '600px' }}>
            AI-powered heuristics running directly in your browser. Zero latency. 100% private.
          </p>
          <div style={{ display: 'flex', gap: '20px', justifyContent: 'center' }}>
            <MagneticButton href="#pricing">
              <div style={{
                background: 'var(--primary)',
                color: '#000',
                padding: '20px 48px',
                borderRadius: '40px',
                fontFamily: 'var(--font-mono)',
                fontWeight: 800,
                fontSize: '16px',
                boxShadow: '0 0 30px rgba(0,240,255,0.2)'
              }}>
                PROTECT MY DEVICE
              </div>
            </MagneticButton>
          </div>
        </motion.div>

      </div>
    </div>
  );
}
