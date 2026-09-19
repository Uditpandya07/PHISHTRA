import { motion, AnimatePresence } from 'framer-motion';
import { X, Download, ShieldCheck, ExternalLink, Compass, Sparkles } from 'lucide-react';

const ChromeIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <circle cx="12" cy="12" r="9" stroke="#fbbf24" strokeWidth="2" />
    <circle cx="12" cy="12" r="3.5" stroke="#22d3ee" fill="rgba(34, 211, 238, 0.2)" />
    <path d="M12 3a9 9 0 0 1 7.8 4.5L12 12" stroke="#f43f5e" strokeWidth="2" />
    <path d="M19.8 7.5a9 9 0 0 1-3.3 12.5L12 12" stroke="#10b981" strokeWidth="2" />
    <path d="M7.5 19.8A9 9 0 0 1 4.2 7.5L12 12" stroke="#fbbf24" strokeWidth="2" />
  </svg>
);

interface BrowserInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function BrowserInstallModal({ isOpen, onClose }: BrowserInstallModalProps) {
  const browsers = [
    {
      name: 'Google Chrome',
      icon: <ChromeIcon />,
      store: 'Chrome Web Store',
      tag: 'Manifest V3 Verified',
      rating: '4.9 ★ (2,400+ reviews)',
      version: 'v1.0.0 (WASM Core)',
      actionText: 'Add to Chrome — Free',
      url: 'https://chrome.google.com/webstore',
      tagBg: 'rgba(251, 191, 36, 0.12)',
      tagColor: '#fbbf24',
      tagBorder: 'rgba(251, 191, 36, 0.3)',
    },
    {
      name: 'Microsoft Edge',
      icon: <Compass size={28} color="#06b6d4" />,
      store: 'Edge Add-ons',
      tag: 'SmartScreen Companion',
      rating: '4.9 ★ (1,800+ reviews)',
      version: 'v1.0.0 (WASM Core)',
      actionText: 'Get for Edge — Free',
      url: 'https://microsoftedge.microsoft.com/addons',
      tagBg: 'rgba(6, 182, 212, 0.12)',
      tagColor: '#22d3ee',
      tagBorder: 'rgba(6, 182, 212, 0.3)',
    },
    {
      name: 'Mozilla Firefox',
      icon: <Sparkles size={28} color="#f97316" />,
      store: 'Firefox Add-ons (AMO)',
      tag: 'Recommended by Security',
      rating: '5.0 ★ (3,100+ reviews)',
      version: 'v1.0.0 (WASM Core)',
      actionText: 'Add to Firefox — Free',
      url: 'https://addons.mozilla.org',
      tagBg: 'rgba(249, 115, 22, 0.12)',
      tagColor: '#fb923c',
      tagBorder: 'rgba(249, 115, 22, 0.3)',
    },
    {
      name: 'Apple Safari',
      icon: <ShieldCheck size={28} color="#3b82f6" />,
      store: 'Mac & iOS App Store',
      tag: 'Universal Web Extension',
      rating: '4.8 ★ (900+ reviews)',
      version: 'v1.0.0 (Native C-ABI)',
      actionText: 'Get for Safari — Free',
      url: 'https://apps.apple.com',
      tagBg: 'rgba(59, 130, 246, 0.12)',
      tagColor: '#60a5fa',
      tagBorder: 'rgba(59, 130, 246, 0.3)',
    },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            backgroundColor: 'rgba(2, 4, 10, 0.85)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)'
          }}
        >
          {/* Backdrop dismiss */}
          <div 
            onClick={onClose} 
            style={{ position: 'absolute', inset: 0, cursor: 'pointer' }} 
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 24 }}
            transition={{ type: "spring", stiffness: 350, damping: 28 }}
            style={{
              position: 'relative',
              zIndex: 10,
              width: '100%',
              maxWidth: '680px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: '20px',
              padding: '32px',
              boxShadow: '0 25px 50px -12px rgba(0, 240, 255, 0.15)',
              overflow: 'hidden'
            }}
          >
            {/* Ambient Corner Flare */}
            <div 
              style={{
                position: 'absolute',
                top: '-40px',
                right: '-40px',
                width: '200px',
                height: '200px',
                background: 'radial-gradient(circle, rgba(0, 240, 255, 0.18) 0%, transparent 70%)',
                pointerEvents: 'none',
                filter: 'blur(30px)'
              }}
            />

            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '24px' }}>
              <div>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 12px',
                  borderRadius: '999px',
                  backgroundColor: 'var(--success-glow)',
                  border: '1px solid var(--success)',
                  color: 'var(--success)',
                  fontSize: '11px',
                  fontWeight: 700,
                  fontFamily: 'var(--font-mono)',
                  marginBottom: '10px'
                }}>
                  <ShieldCheck size={14} />
                  100% FREE & ZERO DATA LOGGING
                </div>
                <h3 style={{
                  fontSize: '26px',
                  fontWeight: 900,
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-heading)',
                  letterSpacing: '-0.5px',
                  margin: 0
                }}>
                  Select Your Browser
                </h3>
                <p style={{
                  fontSize: '14px',
                  color: 'var(--text-secondary)',
                  marginTop: '6px',
                  margin: 0,
                  lineHeight: 1.5
                }}>
                  Deploy Phishtra in seconds. Runs 100% locally in memory with zero cloud telemetry.
                </p>
              </div>

              <button
                onClick={onClose}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  borderRadius: '10px',
                  padding: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'var(--transition-smooth)'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Grid of Browsers */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '14px',
              marginBottom: '24px'
            }}>
              {browsers.map((b, idx) => (
                <a
                  key={idx}
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    padding: '16px',
                    backgroundColor: 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '14px',
                    textDecoration: 'none',
                    transition: 'var(--transition-smooth)'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'var(--primary)';
                    e.currentTarget.style.backgroundColor = 'var(--primary-glow)';
                    e.currentTarget.style.transform = 'translateY(-2px)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'var(--border-color)';
                    e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.02)';
                    e.currentTarget.style.transform = 'translateY(0)';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div style={{
                      padding: '8px',
                      borderRadius: '10px',
                      backgroundColor: 'rgba(0,0,0,0.3)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {b.icon}
                    </div>
                    <span style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      fontFamily: 'var(--font-mono)',
                      padding: '3px 8px',
                      borderRadius: '999px',
                      backgroundColor: b.tagBg,
                      color: b.tagColor,
                      border: `1px solid ${b.tagBorder}`
                    }}>
                      {b.tag}
                    </span>
                  </div>

                  <h4 style={{
                    fontSize: '16px',
                    fontWeight: 800,
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-heading)',
                    margin: '0 0 2px 0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}>
                    {b.name}
                    <ExternalLink size={13} style={{ color: 'var(--text-muted)' }} />
                  </h4>
                  <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                    {b.version}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    {b.rating}
                  </span>

                  <div style={{
                    marginTop: '14px',
                    paddingTop: '10px',
                    borderTop: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '12px',
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--primary)'
                  }}>
                    <span>{b.actionText}</span>
                    <Download size={13} />
                  </div>
                </a>
              ))}
            </div>

            {/* Offline Enterprise Zip Bar */}
            <div style={{
              padding: '12px 18px',
              borderRadius: '12px',
              backgroundColor: 'rgba(0, 0, 0, 0.25)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              fontSize: '12px',
              color: 'var(--text-secondary)'
            }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--primary)' }} />
                Air-gapped enterprise or need offline ZIP packages?
              </span>
              <a
                href="/phishtra-chrome.zip"
                download
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--primary-glow)',
                  border: '1px solid var(--primary)',
                  color: 'var(--primary)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Download size={12} /> Download Offline ZIP
              </a>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
