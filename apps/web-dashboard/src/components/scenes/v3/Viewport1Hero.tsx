import { useRef } from 'react';
import { Shield } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Viewport1Hero() {
  const containerRef = useRef<HTMLDivElement>(null);

  return (
    <div 
      ref={containerRef}
      style={{ 
        height: '100vh', 
        width: '100vw',
        position: 'relative', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      {/* Content Container */}
      <div style={{ zIndex: 10, position: 'relative', width: '100%', maxWidth: '1200px', padding: '0 40px', display: 'flex', flexDirection: 'column', gap: '60px', marginTop: '60px', pointerEvents: 'none' }}>
        
        {/* Main Text Content */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px', maxWidth: '600px', pointerEvents: 'auto' }}>
          
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'var(--primary-glow)', border: '1px solid var(--border-color)', padding: '6px 14px', borderRadius: '4px', width: 'fit-content', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600, letterSpacing: '1px', backdropFilter: 'blur(4px)' }}
          >
            <Shield size={12} className="pulse" /> PERIMETER_STATUS: SECURE (100% LOCAL)
          </motion.div>

          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut", delay: 0.1 }}
            style={{ fontFamily: 'var(--font-heading)', fontSize: '88px', fontWeight: 900, lineHeight: 0.9, textTransform: 'uppercase', color: 'var(--text-primary)', letterSpacing: '-3px' }}
          >
            Stop phishing before it strikes.
          </motion.h1>

          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
            style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--text-secondary)', lineHeight: 1.6, textTransform: 'uppercase', borderLeft: '2px solid var(--primary)', paddingLeft: '20px', letterSpacing: '0.5px' }}
          >
            Phishtra detects and neutralizes malicious websites in milliseconds, right inside your browser. No data leaves your device.
          </motion.p>

          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut", delay: 0.3 }}
            style={{ display: 'flex', gap: '16px', marginTop: '8px' }}
          >
            <motion.a 
              href="#demo"
              whileHover={{ scale: 1.02, backgroundColor: 'var(--primary-dim)' }}
              whileTap={{ scale: 0.98 }}
              style={{ padding: '16px 36px', background: 'var(--primary)', color: '#000', fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 800, letterSpacing: '1px', textDecoration: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', transition: 'background-color 0.2s' }}
            >
              LAUNCH_LABORATORY
            </motion.a>
            <motion.a 
              href="#clearance"
              whileHover={{ scale: 1.02, backgroundColor: 'var(--bg-surface)' }}
              whileTap={{ scale: 0.98 }}
              style={{ padding: '16px 36px', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '13px', letterSpacing: '1px', textDecoration: 'none', cursor: 'pointer', transition: 'background-color 0.2s' }}
            >
              CLEARANCE_PORTAL
            </motion.a>
          </motion.div>
        </div>

        {/* Compatibility Matrix as a horizontal footer card */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut", delay: 0.4 }}
          style={{ display: 'flex', gap: '30px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', padding: '24px', backdropFilter: 'blur(20px)', position: 'relative', alignSelf: 'flex-start', flexWrap: 'wrap', pointerEvents: 'auto' }}
        >
          <div style={{ position: 'absolute', top: '-1px', left: '-1px', height: '2px', width: '80px', background: 'var(--primary)', boxShadow: '0 0 10px var(--primary-glow)' }} />
          
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)', borderRight: '1px solid var(--border-color)', paddingRight: '20px', display: 'flex', alignItems: 'center', letterSpacing: '1px' }}>
            [ COMPATIBILITY_MATRIX ]
          </div>

          <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
            {[
              { label: 'BROWSER PROTECTION', badge: 'v2.4.1', desc: 'Chrome, Firefox, Safari Edge extension.' },
              { label: 'ANDROID COMPLIANCE', badge: 'v1.9.0', desc: 'Zero-permissions SMS & link shield.' },
              { label: 'ENTERPRISE GATEWAY', badge: 'v4.1.2', desc: 'SOC dashboard integration & monitoring.' }
            ].map((item, i) => (
              <motion.div 
                key={i} 
                whileHover={{ y: -2 }}
                style={{ display: 'flex', flexDirection: 'column', gap: '4px', cursor: 'default', maxWidth: '160px' }}
              >
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '0.5px' }}>{item.label}</span>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)', lineHeight: 1.4 }}>{item.desc}</span>
              </motion.div>
            ))}
          </div>
        </motion.div>

      </div>
    </div>
  );
}
