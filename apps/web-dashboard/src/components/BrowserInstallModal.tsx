import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Download, ShieldCheck, Compass, Sparkles, KeyRound } from 'lucide-react';
import DeveloperTrialModal from './DeveloperTrialModal';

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
  const [trialModalOpen, setTrialModalOpen] = useState(false);
  const browsers = [
    {
      name: 'Google Chrome',
      icon: <ChromeIcon />,
      store: 'Chromium Extension Package',
      tag: 'Manifest V3',
      rating: 'Local WASM Heuristic Engine',
      version: 'v1.0.0 (WASM Core)',
      actionText: 'Setup Guide',
      downloadUrl: '/downloads/phishtra-chrome.zip',
      fileName: 'phishtra-chrome.zip',
      url: '/extension',
      tagBg: 'rgba(251, 191, 36, 0.12)',
      tagColor: '#fbbf24',
      tagBorder: 'rgba(251, 191, 36, 0.3)',
    },
    {
      name: 'Microsoft Edge',
      icon: <Compass size={28} color="#06b6d4" />,
      store: 'Chromium Add-on Compatible',
      tag: 'Manifest V3',
      rating: 'Pre-Click Link Inspection',
      version: 'v1.0.0 (WASM Core)',
      actionText: 'Setup Guide',
      downloadUrl: '/downloads/phishtra-edge.zip',
      fileName: 'phishtra-edge.zip',
      url: '/extension',
      tagBg: 'rgba(6, 182, 212, 0.12)',
      tagColor: '#22d3ee',
      tagBorder: 'rgba(6, 182, 212, 0.3)',
    },
    {
      name: 'Mozilla Firefox',
      icon: <Sparkles size={28} color="#f97316" />,
      store: 'WebExtension Build',
      tag: 'Zero-Telemetry',
      rating: 'On-Device Rule Evaluation',
      version: 'v1.0.0 (WASM Core)',
      actionText: 'Setup Guide',
      downloadUrl: '/downloads/phishtra-extension.zip',
      fileName: 'phishtra-firefox.zip',
      url: '/extension',
      tagBg: 'rgba(249, 115, 22, 0.12)',
      tagColor: '#fb923c',
      tagBorder: 'rgba(249, 115, 22, 0.3)',
    },
    {
      name: 'Apple Safari',
      icon: <ShieldCheck size={28} color="#3b82f6" />,
      store: 'macOS & iOS Companion',
      tag: 'Native C-ABI',
      rating: 'Offline Heuristic Shield',
      version: 'v1.0.0 (Native Core)',
      actionText: 'Setup Guide',
      downloadUrl: '/downloads/phishtra-safari.zip',
      fileName: 'phishtra-safari.zip',
      url: '/mobile',
      tagBg: 'rgba(59, 130, 246, 0.12)',
      tagColor: '#60a5fa',
      tagBorder: 'rgba(59, 130, 246, 0.3)',
    },
  ];

  return (
    <>
    <AnimatePresence>
      {isOpen && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10050,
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
                  Deploy Phishtra in seconds. <strong>Limited-Time Developer Offer:</strong> Use free for 7 days (registration &amp; fair-use consent required).
                </p>
                <button
                  type="button"
                  onClick={() => setTrialModalOpen(true)}
                  style={{
                    marginTop: '12px',
                    padding: '9px 18px',
                    borderRadius: '9999px',
                    background: '#00f0b5',
                    color: '#000000',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                  }}
                >
                  <KeyRound size={14} /> Claim 7-Day Free Developer Trial &amp; Download
                </button>
              </div>

              <button
                onClick={onClose}
                aria-label="Close installation dialog"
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
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    padding: '16px',
                    backgroundColor: 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '14px',
                    transition: 'var(--transition-smooth)'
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
                    gap: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                  }}>
                    <a
                      href={b.downloadUrl}
                      download={b.fileName}
                      style={{
                        flex: 1,
                        padding: '8px 12px',
                        borderRadius: '8px',
                        background: 'rgba(0, 240, 181, 0.12)',
                        border: '1px solid rgba(0, 240, 181, 0.35)',
                        color: '#00f0b5',
                        textDecoration: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        fontSize: '11.5px',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <Download size={13} /> Download ZIP
                    </a>
                    <Link
                      to={b.url}
                      onClick={onClose}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        color: '#ffffff',
                        textDecoration: 'none',
                        fontSize: '11.5px',
                        cursor: 'pointer',
                      }}
                    >
                      Guide &rarr;
                    </Link>
                  </div>
                </div>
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
              <button
                type="button"
                onClick={() => setTrialModalOpen(true)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--primary-glow)',
                  border: '1px solid var(--primary)',
                  color: 'var(--primary)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Download size={12} /> Claim 7-Day Trial &amp; Download
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    <DeveloperTrialModal isOpen={trialModalOpen} onClose={() => setTrialModalOpen(false)} />
    </>
  );
}
