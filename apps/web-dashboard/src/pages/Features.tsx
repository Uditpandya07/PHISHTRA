import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shield, Zap, Lock, Cpu, Eye, QrCode, HardDrive, ArrowRight } from 'lucide-react';
import SEO from '../components/SEO';
import Magnetic from '../components/animations/Magnetic';
import Viewport5Comparison from '../components/scenes/v3/Viewport5Comparison';

const features = [
  {
    icon: <Cpu size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'SPEED',
    title: 'Pre-Click Link Check',
    metric: 'Local WASM',
    description: 'Checks each link inside your browser before navigation completes, without waiting on remote servers.',
  },
  {
    icon: <Lock size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'PRIVACY',
    title: 'Private by Design',
    metric: '0% Tracking',
    description: 'Your browsing history, passwords, and visited websites stay on your device without cloud URL logging.',
  },
  {
    icon: <Zap size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'DETECTION',
    title: 'Lookalike & Typo Catcher',
    metric: 'Multi-Layer',
    description: 'Spots lookalike domain tricks such as fake letters (paypa1.com) or disguised Unicode characters.',
  },
  {
    icon: <QrCode size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'MOBILE',
    title: 'SMS & QR Scam Shield',
    metric: 'Pre-Click',
    description: 'Inspects links hidden inside text messages and QR codes before your phone or browser opens the destination.',
  },
  {
    icon: <Eye size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'PAGE GUARD',
    title: 'Fake Login Page Detector',
    metric: 'On-Device',
    description: 'Checks suspicious password forms and hidden overlays locally to warn you if a page is impersonating a real service.',
  },
  {
    icon: <HardDrive size={28} style={{ color: 'var(--primary)' }} />,
    tag: 'PLATFORMS',
    title: 'Lightweight Desktop & Mobile',
    metric: 'Cross-Device',
    description: 'Protects Chrome, Edge, Firefox, Safari, Windows, macOS, Linux, Android, and iOS without slowing down your device.',
  },
];

export default function Features() {
  return (
    <div style={{ position: 'relative', minHeight: '100vh', background: 'transparent', overflowX: 'hidden' }}>
      <SEO title="Core Features & Architecture - Phishtra" description="Explore how Phishtra's local WebAssembly engine checks links, homoglyphs, and credential forms on your device." />

      <div style={{ position: 'relative', zIndex: 10, maxWidth: '1280px', width: '100%', margin: '0 auto', padding: '120px 24px 120px' }}>
        
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          style={{ textAlign: 'center', marginBottom: '72px' }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#00e1ff', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 500, letterSpacing: '0.06em', marginBottom: '20px', background: 'rgba(0, 225, 255, 0.08)', border: '1px solid rgba(0, 225, 255, 0.22)', padding: '6px 14px', borderRadius: '9999px' }}>
            <Shield size={14} /> Core Architecture &amp; Capabilities
          </div>
          
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(2.4rem, 5vw, 4rem)', fontWeight: 500, color: '#ffffff', margin: '0 0 20px 0', letterSpacing: '-0.03em', lineHeight: 1.08 }}>
            How Phishtra Protects You.
          </h1>

          <p style={{ fontFamily: 'var(--font-sans)', fontSize: '16px', color: '#c9c9cd', maxWidth: '640px', margin: '0 auto', lineHeight: 1.65 }}>
            Stops scams and fake websites on your device without sending your browsing history to the cloud.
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
              style={{ 
                borderRadius: '24px', 
                padding: '32px 28px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '24px',
                position: 'relative',
                background: 'rgba(25, 28, 31, 0.86)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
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

                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '21px', fontWeight: 500, color: '#ffffff', margin: '0 0 10px 0', letterSpacing: '-0.02em' }}>
                  {feature.title}
                </h3>
                
                <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: '#c9c9cd', lineHeight: 1.6, margin: 0 }}>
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
            marginTop: '64px',
            textAlign: 'center',
            padding: '44px 32px',
            borderRadius: '24px',
            background: 'rgba(25, 28, 31, 0.86)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          <h3 style={{ fontSize: '26px', fontWeight: 500, color: '#ffffff', margin: '0 0 12px', fontFamily: 'var(--font-heading)', letterSpacing: '-0.02em' }}>
            Want to see it catch a fake link live?
          </h3>
          <p style={{ color: '#c9c9cd', fontSize: '15px', maxWidth: '540px', margin: '0 auto 28px', lineHeight: 1.6 }}>
            Test real-world scam examples safely in our interactive Threat Lab, or install the free browser extension in seconds.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <Magnetic strength={0.3}>
              <Link
                to="/threat-lab"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '12px 24px',
                  borderRadius: '9999px',
                  background: '#ffffff',
                  color: '#000000',
                  fontSize: '14px',
                  fontWeight: 500,
                  textDecoration: 'none',
                }}
              >
                Open Threat Lab <ArrowRight size={16} />
              </Link>
            </Magnetic>
          </div>
        </motion.div>

      </div>

      {/* Side-by-Side Comparison & Multi-Platform Downloads */}
      <Viewport5Comparison />
    </div>
  );
}
