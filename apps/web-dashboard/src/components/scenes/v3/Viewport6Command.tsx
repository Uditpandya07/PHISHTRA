import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Globe, Smartphone, Monitor, Server, Download, Check } from 'lucide-react';

const PLATFORMS = [
  {
    id: 'browser',
    name: 'Browser Extension (MV3)',
    icon: Globe,
    tag: 'Chrome, Firefox, Edge, Brave, Safari',
    desc: 'Lightweight Manifest V3 extension compiled from Rust to WASM. Intercepts malicious links & DOM mutations prior to user input.',
    features: ['Zero latency DOM injection scanner', '100% on-device local URL scoring', 'Custom rulepack import support']
  },
  {
    id: 'android',
    name: 'Android Mobile Protection',
    icon: Smartphone,
    tag: 'Kotlin + Jetpack Compose + Rust JNI',
    desc: 'Zero-permissions background shield protecting SMS, WhatsApp, Telegram links, and payment UPI QR codes.',
    features: ['SMS & chat link scam blocker', 'Zero battery drain idle state', 'Instant explainable push alerts']
  },
  {
    id: 'desktop',
    name: 'Desktop Tray Sentinel',
    icon: Monitor,
    tag: 'Tauri + Rust Native C-FFI + React',
    desc: 'System-wide network clipboard & socket URL monitor for Windows, macOS, and Linux workstations.',
    features: ['Clipboard URL auto-sanitizer', 'Zero-telemetry system tray monitor', 'Enterprise offline policy mode']
  },
  {
    id: 'enterprise',
    name: 'Enterprise Gateway & SOC',
    icon: Server,
    tag: 'FastAPI + Postgres / SQLite',
    desc: 'Centralized licensing portal, device binding management, and custom organizational threat policy distribution.',
    features: ['Role-based admin access control', 'Encrypted local license binding', 'Offline rule pack staging']
  }
];

export default function Viewport6Command() {
  const [selectedPlatform, setSelectedPlatform] = useState(0);
  const active = PLATFORMS[selectedPlatform];

  return (
    <div 
      id="command"
      style={{ 
        minHeight: '100vh', 
        width: '100vw',
        position: 'relative', 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'center', 
        padding: '80px 24px',
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      <div style={{ width: '100%', maxWidth: '1100px', marginBottom: '36px', textAlign: 'left' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
          <Monitor size={14} /> CROSS-PLATFORM COMMAND MATRIX
        </div>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 900, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase', letterSpacing: '-1.5px' }}>
          One Rust Core. Unified Cross-Platform Defense.
        </h2>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: '15px', color: 'var(--text-secondary)', marginTop: '8px', maxWidth: '650px', lineHeight: 1.6 }}>
          Phishtra protects individual consumers and enterprise organizations across browser, mobile, desktop, and cloud endpoints.
        </p>
      </div>

      {/* Main Grid: Platform Tabs & Inspector Card */}
      <div style={{ width: '100%', maxWidth: '1100px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px', zIndex: 10 }}>
        
        {/* Left: Platform Tabs */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {PLATFORMS.map((platform, idx) => {
            const Icon = platform.icon;
            const isSelected = selectedPlatform === idx;
            return (
              <motion.div
                key={platform.id}
                onClick={() => setSelectedPlatform(idx)}
                whileHover={{ x: 4 }}
                style={{
                  padding: '18px 20px',
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: isSelected ? 'var(--primary)' : 'var(--border-color)',
                  background: isSelected ? 'var(--primary-glow)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  transition: 'var(--transition-smooth)'
                }}
              >
                <Icon size={22} style={{ color: isSelected ? 'var(--primary)' : 'var(--text-muted)' }} />
                <div>
                  <h4 style={{ fontFamily: 'var(--font-heading)', fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                    {platform.name}
                  </h4>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>{platform.tag}</span>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Right: Selected Platform Card */}
        <div style={{ 
          background: 'var(--bg-surface)', 
          border: '1px solid var(--border-color)', 
          borderRadius: '16px', 
          padding: '32px', 
          display: 'flex', 
          flexDirection: 'column', 
          justifyContent: 'space-between',
          gap: '24px',
          boxShadow: '0 12px 40px rgba(0,0,0,0.12)'
        }}>
          <AnimatePresence mode="wait">
            <motion.div 
              key={active.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
            >
              <div>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)', fontWeight: 700 }}>[ PLATFORM_SPECIFICATION ]</span>
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '26px', fontWeight: 900, color: 'var(--text-primary)', margin: '6px 0 0' }}>{active.name}</h3>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginTop: '4px' }}>{active.tag}</span>
              </div>

              <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                {active.desc}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
                {active.features.map((feat, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)', fontSize: '13px' }}>
                    <Check size={16} style={{ color: 'var(--success)' }} />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>

          <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
            <motion.a
              href="#deployment"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              style={{
                padding: '12px 24px',
                borderRadius: '8px',
                background: 'var(--primary)',
                color: 'var(--text-inverse)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              INSTALL_{active.id.toUpperCase()} <Download size={14} />
            </motion.a>
          </div>

        </div>

      </div>
    </div>
  );
}
