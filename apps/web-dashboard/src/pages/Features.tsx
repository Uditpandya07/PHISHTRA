import { motion } from 'framer-motion';
import { Shield, Zap, Lock, Cpu, Eye, QrCode, HardDrive } from 'lucide-react';
import SEO from '../components/SEO';

const features = [
  {
    icon: <Cpu size={28} style={{ color: 'var(--primary)' }} />,
    tag: "ENGINE_CORE_01",
    title: "Sub-Millisecond WASM Engine",
    metric: "< 1.84ms",
    description: "Compiled directly to WebAssembly binary, executing 1,400+ heuristic vectors locally inside your browser thread without roundtrip lag."
  },
  {
    icon: <Lock size={28} style={{ color: 'var(--primary)' }} />,
    tag: "PRIVACY_CORE_02",
    title: "Zero-Knowledge Telemetry",
    metric: "0.00% Leakage",
    description: "Browsing history, form entries, and credentials never leave your hardware. Detection logic executes 100% on-device with zero cloud lookups."
  },
  {
    icon: <Zap size={28} style={{ color: 'var(--primary)' }} />,
    tag: "HEURISTICS_CORE_03",
    title: "Zero-Day Homograph Blocker",
    metric: "45,200+ Rules",
    description: "Goes beyond static domain blocklists. Analyzes Levenshtein string distance, domain entropy (>0.98), and spoofed unicode characters instantly."
  },
  {
    icon: <QrCode size={28} style={{ color: 'var(--primary)' }} />,
    tag: "MOBILE_CORE_04",
    title: "SMS & QR Scam Shield",
    metric: "Auto-Interception",
    description: "Intercepts malicious redirects embedded inside QR code images and SMS phishing links before the network connection initiates."
  },
  {
    icon: <Eye size={28} style={{ color: 'var(--primary)' }} />,
    tag: "VISUAL_CORE_05",
    title: "DOM Visual Deception AI",
    metric: "Frame Inspector",
    description: "Analyzes DOM element weight, external password pointer targets, and CSS cloak overlays without uploading screenshots to external servers."
  },
  {
    icon: <HardDrive size={28} style={{ color: 'var(--primary)' }} />,
    tag: "OS_SENTINEL_06",
    title: "Desktop & System Sentinel",
    metric: "< 850KB Stack",
    description: "Runs silently in the OS system tray (Windows/macOS/Linux), securing system-wide HTTP socket requests with Ed25519 signed rulepacks."
  }
];

export default function Features() {
  return (
    <div style={{ minHeight: '100vh', background: 'transparent', paddingTop: '100px', paddingBottom: '100px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <SEO title="Core Features" description="Explore Phishtra's next-gen security engine capabilities, including sub-millisecond WASM execution and zero-knowledge privacy." />
      <div style={{ maxWidth: '1280px', width: '100%', padding: '0 24px' }}>
        
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          style={{ textAlign: 'center', marginBottom: '72px' }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, marginBottom: '16px', background: 'rgba(0, 240, 255, 0.05)', border: '1px solid rgba(0, 240, 255, 0.2)', padding: '6px 16px', borderRadius: '4px' }}>
            <Shield size={14} /> [ ARCHITECTURE & CAPABILITIES ]
          </div>
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(36px, 5vw, 64px)', fontWeight: 900, color: 'var(--text-primary)', textTransform: 'uppercase', margin: '0 0 20px 0', letterSpacing: '-1.5px', lineHeight: 1.05 }}>
            Next-Gen Security <br/>
            <span style={{ color: 'var(--primary)', textShadow: '0 0 25px rgba(0, 240, 255, 0.3)' }}>Engine Capabilities</span>
          </h1>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: '16px', color: 'var(--text-secondary)', maxWidth: '640px', margin: '0 auto', lineHeight: 1.6 }}>
            Discover the sub-millisecond WASM technology and zero-knowledge privacy architecture powering Phishtra's on-device cyber defense. As a top-rated AI anti-phishing solution, it blocks phishing sites, zero-day attacks, and malicious links seamlessly.
          </p>
        </motion.div>

        {/* Features Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '28px' }}>
          {features.map((feature, idx) => (
            <motion.div 
              key={idx}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: idx * 0.1 }}
              whileHover={{ y: -6 }}
              className="edge-glow"
              style={{ 
                background: '#070c14', 
                border: '1px solid #121c2c', 
                borderRadius: '16px', 
                padding: '36px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '24px',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <div style={{ background: 'rgba(0, 240, 255, 0.08)', border: '1px solid rgba(0, 240, 255, 0.2)', width: '56px', height: '56px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {feature.icon}
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)', fontWeight: 700, letterSpacing: '1px' }}>
                    {feature.tag}
                  </span>
                </div>

                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 12px 0', letterSpacing: '-0.5px' }}>
                  {feature.title}
                </h3>

                <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                  {feature.description}
                </p>
              </div>

              <div style={{ paddingTop: '16px', borderTop: '1px solid #121c2c', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>PERFORMANCE METRIC</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 800, color: 'var(--primary)' }}>{feature.metric}</span>
              </div>
            </motion.div>
          ))}
        </div>

      </div>
    </div>
  );
}
