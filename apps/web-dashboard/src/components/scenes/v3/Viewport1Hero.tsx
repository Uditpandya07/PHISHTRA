import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Activity } from 'lucide-react';
import { motion } from 'framer-motion';
import PhishtraCockpitMockup from './PhishtraCockpitMockup';
import Magnetic from '../../animations/Magnetic';

export default function Viewport1Hero() {
  const handleOpenInstall = () => {
    window.dispatchEvent(new CustomEvent('open-install-modal'));
  };

  return (
    <section
      style={{
        position: 'relative',
        minHeight: 'auto',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        padding: '100px 24px 30px',
        overflow: 'hidden',
        background: 'transparent',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
      }}
    >

      {/* 2. Architectural Vertical Guide Lines (From Aura & NovaAI) */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          bottom: 0,
          left: 'max(24px, calc(50% - 38rem))',
          width: '1px',
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          pointerEvents: 'none',
          zIndex: 2,
        }}
        className="hidden md:block"
      />
      <div
        style={{
          position: 'fixed',
          top: 0,
          bottom: 0,
          right: 'max(24px, calc(50% - 38rem))',
          width: '1px',
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          pointerEvents: 'none',
          zIndex: 2,
        }}
        className="hidden md:block"
      />

      {/* 3. Centered Editorial Stage */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          width: '100%',
          maxWidth: '960px',
          margin: '0 auto',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '22px',
          marginBottom: '48px',
        }}
      >
        {/* Master Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(38px, 5.6vw, 68px)',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            lineHeight: 1.06,
            color: '#ffffff',
            margin: 0,
            textTransform: 'uppercase',
          }}
        >
          Pre-Click Phishing Defense{' '}
          <span className="animate-shiny" style={{ display: 'inline-block' }}>
            Inside Your Browser
          </span>
        </motion.h1>

        {/* Subtitle */}
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08 }}
          style={{
            fontFamily: 'var(--font-sans)',
            fontSize: 'clamp(16px, 1.8vw, 19px)',
            color: 'rgba(255, 255, 255, 0.74)',
            lineHeight: 1.6,
            maxWidth: '680px',
            margin: 0,
          }}
        >
          Phishtra inspects links, lookalike domains, and credential forms in local WebAssembly before navigation completes, keeping your browsing history off external servers.
        </motion.p>

        {/* Action Buttons (Apogee 20-27px Horizontal Breathing Room Rule) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '16px',
            marginTop: '10px',
          }}
        >
          <Magnetic strength={0.3}>
            <button
              onClick={handleOpenInstall}
              className="btn-apogee-primary"
            >
              <ShieldCheck size={18} />
              Install Free Extension
              <ArrowRight size={16} />
            </button>
          </Magnetic>

          <Magnetic strength={0.3}>
            <Link
              to="/threat-lab"
              className="btn-apogee-ghost"
            >
              <Activity size={18} style={{ color: 'var(--primary)' }} />
              Try Threat Lab
            </Link>
          </Magnetic>
        </motion.div>
      </div>

      {/* 4. Centerpiece: The Apogee-Grade Cockpit Mockup with 32-Bar Histogram */}
      <motion.div
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.8, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
        style={{
          position: 'relative',
          zIndex: 10,
          width: '100%',
          maxWidth: '1180px',
          margin: '0 auto',
        }}
      >
        <PhishtraCockpitMockup />
      </motion.div>
    </section>
  );
}
