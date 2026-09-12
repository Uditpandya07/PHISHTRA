import { motion } from 'framer-motion';
import { Shield, Zap, Lock, Cpu, Eye, QrCode, HardDrive, ArrowRight } from 'lucide-react';
import SEO from '../components/SEO';
import BackgroundAtmosphere from '../components/landing/BackgroundAtmosphere';
import Magnetic from '../components/animations/Magnetic';

const features = [
  {
    icon: <Cpu size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'ENGINE_CORE_01',
    title: 'Sub-Millisecond WASM Engine',
    metric: '< 1.42ms',
    description: 'Compiled directly into WebAssembly binary, executing 1,400+ heuristic vectors locally inside your browser thread without roundtrip latency.',
  },
  {
    icon: <Lock size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'PRIVACY_CORE_02',
    title: 'Zero-Knowledge Telemetry',
    metric: '0.00% Leakage',
    description: 'Browsing history, form entries, and credentials never leave your hardware. Detection logic executes 100% on-device with zero cloud lookups.',
  },
  {
    icon: <Zap size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'HEURISTICS_CORE_03',
    title: 'Zero-Day Homograph Blocker',
    metric: '142+ Matrices',
    description: 'Goes far beyond static domain blocklists. Analyzes Levenshtein string distance, domain entropy (>0.98), and spoofed Unicode characters instantly.',
  },
  {
    icon: <QrCode size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'MOBILE_CORE_04',
    title: 'SMS & QR Scam Shield',
    metric: 'Pre-Click Vision',
    description: 'Intercepts malicious redirects embedded inside QR code images and SMS phishing links before the network socket connection initiates.',
  },
  {
    icon: <Eye size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'VISUAL_CORE_05',
    title: 'DOM Visual Deception AI',
    metric: 'Frame Inspector',
    description: 'Analyzes DOM element weight, external password pointer targets, and CSS cloak overlays locally without uploading screenshots to external servers.',
  },
  {
    icon: <HardDrive size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'OS_SENTINEL_06',
    title: 'Desktop & System Sentinel',
    metric: '< 4.2MB Stack',
    description: 'Runs silently in the OS system tray (Windows, macOS, Linux), securing system-wide HTTP socket requests with Ed25519 signed rulepacks.',
  },
];

export default function Features() {
  return (
    <div style={{ position: 'relative', minHeight: '100vh', background: '#080A19', overflowX: 'hidden' }}>
      <SEO title="Core Features & Architecture - Phishtra" description="Explore Phishtra's next-gen security engine capabilities, including sub-millisecond WASM execution and zero-knowledge privacy." />
      
      {/* Novel Background Atmosphere Stage */}
      <BackgroundAtmosphere />

      <div style={{ position: 'relative', zIndex: 10, maxWidth: '1280px', width: '100%', margin: '0 auto', padding: '120px 24px 120px' }}>
        
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          style={{ textAlign: 'center', marginBottom: '72px' }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: '20px', background: 'var(--primary-glow)', border: '1px solid var(--primary)', padding: '6px 16px', borderRadius: '999px' }}>
            <Shield size={14} /> CORE ARCHITECTURE & CAPABILITIES
          </div>
          
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(36px, 5.5vw, 68px)', fontWeight: 800, color: '#ffffff', textTransform: 'uppercase', margin: '0 0 20px 0', letterSpacing: '-0.03em', lineHeight: 1.08 }}>
            Engineered For{' '}
            <span className="animate-shiny" style={{ display: 'inline-block' }}>
              Zero-Trust Speed.
            </span>
          </h1>

          <p style={{ fontFamily: 'var(--font-sans)', fontSize: '17px', color: 'rgba(255, 255, 255, 0.72)', maxWidth: '680px', margin: '0 auto', lineHeight: 1.65 }}>
            Discover the sub-millisecond WebAssembly technology and zero-knowledge privacy architecture powering Phishtra’s on-device cyber defense. Evaluated in local memory before the first packet loads.
          </p>
        </motion.div>

        {/* Features Grid (Liquid Glass Cards with Refractive Borders) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '28px' }}>
          {features.map((feature, idx) => (
            <motion.div 
              key={idx}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: idx * 0.08 }}
              className="liquid-glass"
              style={{ 
                borderRadius: '24px', 
                padding: '40px 32px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '24px',
                position: 'relative',
                background: 'rgba(5, 9, 18, 0.88)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5)',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                  <div style={{ width: '52px', height: '52px', borderRadius: '14px', background: 'rgba(0, 240, 255, 0.1)', border: '1px solid rgba(0, 240, 255, 0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {feature.icon}
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'rgba(255, 255, 255, 0.5)', letterSpacing: '0.1em', background: 'rgba(255, 255, 255, 0.04)', padding: '4px 10px', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
                    {feature.tag}
                  </span>
                </div>

                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 700, color: '#ffffff', margin: '0 0 12px 0', letterSpacing: '-0.02em' }}>
                  {feature.title}
                </h3>
                
                <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14.5px', color: 'rgba(255, 255, 255, 0.68)', lineHeight: 1.6, margin: 0 }}>
                  {feature.description}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '18px', marginTop: '12px' }}>
                <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase' }}>
                  PERFORMANCE SPECS:
                </span>
                <span style={{ fontSize: '14px', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--primary)' }}>
                  {feature.metric}
                </span>
              </div>
            </motion.div>
          ))}
        </div>

        {/* CTA Footer with Magnetic Buttons */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          style={{
            marginTop: '80px',
            textAlign: 'center',
            padding: '48px',
            borderRadius: '28px',
            background: 'rgba(5, 9, 18, 0.85)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
          className="liquid-glass"
        >
          <h3 style={{ fontSize: '28px', fontWeight: 800, color: '#ffffff', margin: '0 0 12px', fontFamily: 'var(--font-heading)' }}>
            Ready to shield your browser thread?
          </h3>
          <p style={{ color: 'rgba(255, 255, 255, 0.65)', fontSize: '16px', maxWidth: '540px', margin: '0 auto 28px' }}>
            Install the free extension in 10 seconds. Zero account required for personal protection.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <Magnetic strength={0.3}>
              <a href="/#threat-lab" className="btn-apogee-primary">
                Explore Interactive Cockpit <ArrowRight size={16} />
              </a>
            </Magnetic>
          </div>
        </motion.div>

      </div>
    </div>
  );
}
