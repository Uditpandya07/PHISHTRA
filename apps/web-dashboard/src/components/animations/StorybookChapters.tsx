import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import MagneticButton from './MagneticButton';

export default function StorybookChapters() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"]
  });

  // Chapter 1: The Web is Broken (0 - 0.25)
  const opacity1 = useTransform(scrollYProgress, [0, 0.1, 0.2, 0.25], [1, 1, 0, 0]);
  const y1 = useTransform(scrollYProgress, [0, 0.2], [0, -100]);

  // Chapter 2: Meet Phishtra (0.25 - 0.5)
  const opacity2 = useTransform(scrollYProgress, [0.2, 0.3, 0.4, 0.5], [0, 1, 1, 0]);
  const y2 = useTransform(scrollYProgress, [0.2, 0.3, 0.5], [100, 0, -100]);
  const scale2 = useTransform(scrollYProgress, [0.2, 0.3, 0.5], [0.8, 1, 1.2]);

  // Chapter 3: Zero Latency (0.5 - 0.75)
  const opacity3 = useTransform(scrollYProgress, [0.45, 0.55, 0.65, 0.75], [0, 1, 1, 0]);
  const y3 = useTransform(scrollYProgress, [0.45, 0.55, 0.75], [100, 0, -100]);

  // Chapter 4: Take Control (0.75 - 1.0)
  const opacity4 = useTransform(scrollYProgress, [0.7, 0.8, 1], [0, 1, 1]);
  const y4 = useTransform(scrollYProgress, [0.7, 0.8], [100, 0]);

  return (
    <div ref={containerRef} style={{ height: '400vh', position: 'relative' }}>
      
      {/* Sticky Container for Text */}
      <div style={{ position: 'sticky', top: 0, height: '100vh', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
        
        {/* Chapter 1 */}
        <motion.div style={{ position: 'absolute', opacity: opacity1, y: y1, textAlign: 'center', maxWidth: '800px', padding: '0 24px' }}>
          <h1 style={{ fontSize: 'clamp(40px, 6vw, 80px)', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', margin: '0 0 24px', letterSpacing: '-2px' }}>
            The Web is <span style={{ color: 'var(--error)', textShadow: '0 0 40px rgba(255,50,50,0.4)' }}>Dangerous</span>.
          </h1>
          <p style={{ fontSize: 'clamp(18px, 2vw, 24px)', color: 'var(--text-secondary)', margin: 0, fontFamily: 'var(--font-sans)' }}>
            Every click is a risk. Traditional security relies on outdated blocklists that leave you exposed to zero-day attacks.
          </p>
        </motion.div>

        {/* Chapter 2 */}
        <motion.div style={{ position: 'absolute', opacity: opacity2, y: y2, scale: scale2, textAlign: 'center', maxWidth: '800px', padding: '0 24px' }}>
          <h1 style={{ fontSize: 'clamp(40px, 6vw, 80px)', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', margin: '0 0 24px', letterSpacing: '-2px' }}>
            Meet <span style={{ color: 'var(--primary)', textShadow: '0 0 40px rgba(0,240,255,0.4)' }}>Phishtra</span>.
          </h1>
          <p style={{ fontSize: 'clamp(18px, 2vw, 24px)', color: 'var(--text-secondary)', margin: 0, fontFamily: 'var(--font-sans)' }}>
            The next evolution in on-device phishing defense. AI-powered heuristics running directly in your browser.
          </p>
        </motion.div>

        {/* Chapter 3 */}
        <motion.div style={{ position: 'absolute', opacity: opacity3, y: y3, textAlign: 'center', maxWidth: '800px', padding: '0 24px' }}>
          <h1 style={{ fontSize: 'clamp(40px, 6vw, 80px)', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', margin: '0 0 24px', letterSpacing: '-2px' }}>
            Zero <span style={{ color: 'var(--secondary)', textShadow: '0 0 40px rgba(121,40,202,0.4)' }}>Latency</span>.
          </h1>
          <p style={{ fontSize: 'clamp(18px, 2vw, 24px)', color: 'var(--text-secondary)', margin: 0, fontFamily: 'var(--font-sans)' }}>
            Written in Rust and compiled to WebAssembly. Sub-millisecond analysis means your browsing speed remains untouched.
          </p>
        </motion.div>

        {/* Chapter 4 */}
        <motion.div style={{ position: 'absolute', opacity: opacity4, y: y4, textAlign: 'center', maxWidth: '800px', padding: '0 24px', pointerEvents: 'auto' }}>
          <h1 style={{ fontSize: 'clamp(40px, 6vw, 80px)', fontWeight: 900, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', margin: '0 0 24px', letterSpacing: '-2px' }}>
            Take Control.
          </h1>
          <p style={{ fontSize: 'clamp(18px, 2vw, 24px)', color: 'var(--text-secondary)', margin: '0 0 40px', fontFamily: 'var(--font-sans)' }}>
            Your data never leaves your device. 100% private. 100% secure.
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
                fontSize: '16px'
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
