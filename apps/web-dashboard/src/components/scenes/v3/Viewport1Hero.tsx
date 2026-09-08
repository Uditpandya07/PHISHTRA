import { useState } from 'react';
import { ArrowRight, ShieldCheck, Activity } from 'lucide-react';
import { motion } from 'framer-motion';
import BrowserInstallModal from '../../BrowserInstallModal';
import PhishtraCockpitMockup from './PhishtraCockpitMockup';
import Magnetic from '../../animations/Magnetic';

export default function Viewport1Hero() {
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);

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
        {/* Stacked Avatar Social Proof Pill (From Intelligence & Apogee) */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '4px 16px 4px 6px',
            borderRadius: '999px',
            background: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)',
            backdropFilter: 'blur(16px)',
          }}
        >
          {/* Overlapping Avatar Rings */}
          <div style={{ display: 'flex', alignItems: 'center', marginRight: '10px' }}>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #00d2ff, #0070f3)',
                border: '2px solid #080A19',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '10px',
                fontWeight: 800,
                color: '#fff',
                zIndex: 3,
              }}
            >
              P
            </div>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #7928ca, #ff0080)',
                border: '2px solid #080A19',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '10px',
                fontWeight: 800,
                color: '#fff',
                marginLeft: '-8px',
                zIndex: 2,
              }}
            >
              W
            </div>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                border: '2px solid #080A19',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '10px',
                fontWeight: 800,
                color: '#fff',
                marginLeft: '-8px',
                zIndex: 1,
              }}
            >
              ✓
            </div>
          </div>

          <span
            style={{
              fontSize: '12px',
              fontFamily: 'var(--font-sans)',
              fontWeight: 500,
              color: 'rgba(255, 255, 255, 0.9)',
              letterSpacing: '0.01em',
            }}
          >
            Protecting 500,000+ Clicks Daily &bull; 100% On-Device
          </span>
        </motion.div>

        {/* Master Headline (With Aura 6s Shiny Iridescent Gradient) */}
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(40px, 6vw, 76px)',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            lineHeight: 1.05,
            color: '#ffffff',
            margin: 0,
            textTransform: 'uppercase',
          }}
        >
          Neutralize Zero-Day Threats.{' '}
          <span className="animate-shiny" style={{ display: 'inline-block' }}>
            Before The First Packet Loads.
          </span>
        </motion.h1>

        {/* Subtitle (Clear, Accessible for Everyone) */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          style={{
            fontFamily: 'var(--font-sans)',
            fontSize: 'clamp(16px, 1.8vw, 19px)',
            color: 'rgba(255, 255, 255, 0.72)',
            lineHeight: 1.6,
            maxWidth: '680px',
            margin: 0,
          }}
        >
          Stop fake lookalike websites, credential stealers, and QR scams before you click. Powered by local WebAssembly heuristics that run in <strong style={{ color: '#ffffff' }}>&lt; 2ms</strong> directly inside your browser. Zero cloud relays. Zero tracking.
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
              onClick={() => setIsInstallModalOpen(true)}
              className="btn-apogee-primary"
            >
              <ShieldCheck size={18} />
              Install Free Extension
              <ArrowRight size={16} />
            </button>
          </Magnetic>

          <Magnetic strength={0.3}>
            <a
              href="/#threat-lab"
              className="btn-apogee-ghost"
            >
              <Activity size={18} style={{ color: 'var(--primary)' }} />
              Explore Threat Lab
            </a>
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

      {/* Multi-Browser Installation Modal */}
      <BrowserInstallModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
      />
    </section>
  );
}
