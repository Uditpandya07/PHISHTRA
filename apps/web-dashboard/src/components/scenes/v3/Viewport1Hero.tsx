import { useRef } from 'react';
import { Shield, ArrowRight, Zap, Terminal, Activity } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Viewport1Hero() {
  const containerRef = useRef<HTMLDivElement>(null);

  return (
    <div 
      ref={containerRef}
      style={{ 
        minHeight: '100vh', 
        width: '100vw',
        position: 'relative', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        overflow: 'hidden',
        background: 'transparent',
        paddingTop: '60px'
      }}
    >
      {/* 1. Full-Bleed Volumetric Cyan Beam Background Overlay */}
      <div 
        style={{
          position: 'absolute',
          top: '-10%',
          right: '5%',
          width: '650px',
          height: '130%',
          background: 'radial-gradient(ellipse at center, rgba(0, 240, 255, 0.12) 0%, rgba(121, 40, 202, 0.06) 45%, transparent 75%)',
          pointerEvents: 'none',
          zIndex: 1,
          filter: 'blur(40px)'
        }}
      />

      {/* 2. Seamless 3D Video Portal Layer (Flow Video Asset) */}
      <div
        style={{
          position: 'absolute',
          top: '50%',
          right: '-2%',
          transform: 'translateY(-50%)',
          width: '58vw',
          height: '85vh',
          maxWidth: '850px',
          maxHeight: '750px',
          pointerEvents: 'none',
          zIndex: 2,
          maskImage: 'radial-gradient(circle at center, rgba(0,0,0,1) 40%, rgba(0,0,0,0) 72%)',
          WebkitMaskImage: 'radial-gradient(circle at center, rgba(0,0,0,1) 40%, rgba(0,0,0,0) 72%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <video
          autoPlay
          loop
          muted
          playsInline
          src="/hero-portal-3d.mp4"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            mixBlendMode: 'screen',
            filter: 'contrast(1.15) brightness(1.05)'
          }}
        />
      </div>

      {/* 3. Hero Content Container (Asymmetric High-Contrast Layout) */}
      <div 
        style={{ 
          zIndex: 10, 
          position: 'relative', 
          width: '100%', 
          maxWidth: '1280px', 
          padding: '0 40px', 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'space-between',
          minHeight: 'calc(100vh - 100px)'
        }}
      >
        
        {/* Left Side: Editorial Typography & CTAs */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px', maxWidth: '620px' }}>
          
          {/* Status Badge */}
          <motion.div 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            style={{ 
              display: 'inline-flex', 
              alignItems: 'center', 
              gap: '10px', 
              color: 'var(--primary)', 
              fontFamily: 'var(--font-mono)', 
              fontSize: '12px', 
              fontWeight: 700, 
              letterSpacing: '1.5px',
              background: 'rgba(0, 240, 255, 0.06)',
              border: '1px solid rgba(0, 240, 255, 0.25)',
              padding: '8px 18px',
              borderRadius: '4px',
              width: 'fit-content'
            }}
          >
            <Shield size={14} style={{ color: 'var(--primary)' }} />
            <span>[ PERIMETER_STATUS: SECURE (100% ON-DEVICE PRIVACY) ]</span>
          </motion.div>

          {/* Headline */}
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: "easeOut", delay: 0.1 }}
            style={{ 
              fontFamily: 'var(--font-heading)', 
              fontSize: 'clamp(42px, 5.2vw, 74px)', 
              fontWeight: 900, 
              lineHeight: 1.02, 
              color: 'var(--text-primary)', 
              letterSpacing: '-2.5px',
              margin: 0
            }}
          >
            Neutralizing threats,<br />
            <span style={{ 
              color: 'var(--primary)',
              textShadow: '0 0 35px rgba(0, 240, 255, 0.5)'
            }}>
              one link at a time.
            </span>
          </motion.h1>

          {/* Subtitle */}
          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: "easeOut", delay: 0.2 }}
            style={{ 
              fontFamily: 'var(--font-sans)', 
              fontSize: '16px', 
              color: 'var(--text-secondary)', 
              lineHeight: 1.65, 
              borderLeft: '3px solid var(--primary)', 
              paddingLeft: '20px', 
              margin: 0,
              maxWidth: '560px'
            }}
          >
            Real-time heuristic protection powered by local Rust & WASM. No cloud leakage, no latency. Detection happens in &lt;2ms within your browser's memory.
          </motion.p>

          {/* Action Buttons Row */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: "easeOut", delay: 0.3 }}
            style={{ display: 'flex', gap: '16px', marginTop: '8px', flexWrap: 'wrap' }}
          >
            <motion.a 
              href="#demo"
              whileHover={{ scale: 1.04, boxShadow: '0 0 35px rgba(255, 255, 255, 0.4)' }}
              whileTap={{ scale: 0.96 }}
              style={{ 
                padding: '16px 36px', 
                background: '#ffffff', 
                color: 'var(--text-inverse)', 
                fontFamily: 'var(--font-mono)', 
                fontSize: '13px', 
                fontWeight: 800, 
                letterSpacing: '1px', 
                textDecoration: 'none', 
                borderRadius: '30px', 
                cursor: 'pointer', 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '10px' 
              }}
            >
              EXPLORE_INTERACTIVE_LAB <Zap size={16} />
            </motion.a>
            
            <motion.a 
              href="#pricing"
              whileHover={{ scale: 1.04, boxShadow: '0 0 30px rgba(0, 240, 255, 0.4)' }}
              whileTap={{ scale: 0.96 }}
              style={{ 
                padding: '16px 32px', 
                border: '1px solid var(--primary)', 
                background: 'rgba(0, 240, 255, 0.1)',
                color: 'var(--primary)', 
                fontFamily: 'var(--font-mono)', 
                fontSize: '13px', 
                fontWeight: 700,
                letterSpacing: '1px', 
                textDecoration: 'none', 
                borderRadius: '30px', 
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px'
              }}
            >
              INSTALL_EXTENSION (FREE) <ArrowRight size={15} />
            </motion.a>
          </motion.div>

          {/* Engine Telemetry Ticker Bar */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: "easeOut", delay: 0.4 }}
            style={{ 
              display: 'flex', 
              gap: '24px', 
              background: 'rgba(7, 12, 20, 0.85)', 
              border: '1px solid #121c2c', 
              padding: '14px 24px', 
              borderRadius: '12px', 
              width: 'fit-content',
              backdropFilter: 'blur(16px)',
              boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
              flexWrap: 'wrap',
              marginTop: '16px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={16} style={{ color: 'var(--primary)' }} />
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                STATUS: <span style={{ color: '#10b981' }}>NOMINAL</span>
              </span>
            </div>

            <div style={{ width: '1px', height: '18px', background: '#121c2c' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>LATENCY:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 800, color: 'var(--primary)' }}>1.84ms AVG</span>
            </div>

            <div style={{ width: '1px', height: '18px', background: '#121c2c' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>LEAKAGE:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 800, color: '#10b981' }}>0.00%</span>
            </div>

            <div style={{ width: '1px', height: '18px', background: '#121c2c' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>PROTOCOL:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>WASM-V3</span>
            </div>
          </motion.div>

        </div>

        {/* Blank Spacer for Right-side 3D Portal Layer */}
        <div style={{ width: '45vw', maxWidth: '600px' }} />

      </div>
    </div>
  );
}
