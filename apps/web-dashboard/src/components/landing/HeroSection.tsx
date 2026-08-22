import { motion } from 'framer-motion';
import { ShieldCheck, ArrowRight, Zap } from 'lucide-react';

export default function HeroSection() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: '60px',
      position: 'relative',
      zIndex: 10
    }}>
      <div style={{
        maxWidth: '1200px',
        width: '100%',
        padding: '0 40px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: '24px'
      }}>
        
        {/* Status Pill */}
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
            letterSpacing: '1px'
          }}
        >
          <ShieldCheck size={16} />
          <span>PHISHING DEFENSE ACTIVE</span>
        </motion.div>

        {/* Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1 }}
          style={{
            fontSize: 'clamp(48px, 6vw, 82px)',
            fontWeight: 900,
            fontFamily: 'var(--font-heading)',
            lineHeight: 1.1,
            color: 'var(--text-primary)',
            margin: 0,
            letterSpacing: '-2px'
          }}
        >
          Secure your digital life. <br />
          <span style={{ color: 'var(--primary)', textShadow: '0 0 40px rgba(0, 240, 255, 0.4)' }}>
            No compromises.
          </span>
        </motion.h1>

        {/* Subheadline */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
          style={{
            fontSize: 'clamp(16px, 2vw, 20px)',
            color: 'var(--text-secondary)',
            maxWidth: '680px',
            lineHeight: 1.6,
            margin: '0 auto',
            fontFamily: 'var(--font-sans)'
          }}
        >
          Protect yourself from malicious links instantly. Our lightweight extension works right in your browser to keep your data safe, private, and completely on-device.
        </motion.p>

        {/* CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.3 }}
          style={{ display: 'flex', gap: '16px', marginTop: '16px', flexWrap: 'wrap', justifyContent: 'center' }}
        >
          <motion.a 
            href="#pricing"
            whileHover={{ scale: 1.05, boxShadow: '0 10px 30px rgba(0, 240, 255, 0.3)' }}
            whileTap={{ scale: 0.95 }}
            style={{
              background: 'var(--primary)',
              color: '#000',
              padding: '16px 36px',
              borderRadius: '30px',
              fontFamily: 'var(--font-mono)',
              fontWeight: 800,
              fontSize: '14px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px'
            }}
          >
            GET STARTED <ArrowRight size={18} />
          </motion.a>

          <motion.a 
            href="#features"
            whileHover={{ scale: 1.05, backgroundColor: 'rgba(255,255,255,0.05)' }}
            whileTap={{ scale: 0.95 }}
            style={{
              background: 'transparent',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              padding: '16px 36px',
              borderRadius: '30px',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              fontSize: '14px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px'
            }}
          >
            EXPLORE FEATURES <Zap size={18} />
          </motion.a>
        </motion.div>

      </div>
    </div>
  );
}
