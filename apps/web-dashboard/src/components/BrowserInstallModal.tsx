import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Download,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  Lock,
  AlertTriangle,
  ArrowRight,
  Terminal,
} from 'lucide-react';
import { api } from '../api';

interface BrowserInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function BrowserInstallModal({ isOpen, onClose }: BrowserInstallModalProps) {
  const navigate = useNavigate();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingExisting, setCheckingExisting] = useState(false);
  const [error, setError] = useState('');
  const [issuedKey, setIssuedKey] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isLoggedIn =
    typeof window !== 'undefined' &&
    localStorage.getItem('isLoggedIn') === 'true' &&
    !!localStorage.getItem('token');
  const userEmail = (typeof window !== 'undefined' && localStorage.getItem('userEmail')) || '';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setError('');
      setCopied(false);
      return;
    }
    if (isLoggedIn && userEmail) {
      setCheckingExisting(true);
      api
        .getUserLicenses(userEmail)
        .then((licenses) => {
          const active = (licenses || []).find(
            (l: any) => l.status === 'active' && (l.product_tier === 'browser' || !l.product_tier)
          );
          if (active) {
            setIssuedKey(active.license_key);
            setExpiresAt(active.expiry_date || null);
          } else {
            setIssuedKey(null);
            setExpiresAt(null);
          }
        })
        .catch(() => {
          // Ignore lookup failure; user can still claim
        })
        .finally(() => setCheckingExisting(false));
    } else {
      setIssuedKey(null);
      setExpiresAt(null);
    }
  }, [isOpen, isLoggedIn, userEmail]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setError('Please accept the Fair-Use & Anti-Reverse-Engineering Terms to continue.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.claimDeveloperTrial(true);
      setIssuedKey(res.license_key);
      setExpiresAt(res.expires_at);
    } catch (err: any) {
      setError(err?.message || 'Unable to issue 7-day developer trial.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!issuedKey) return;
    navigator.clipboard.writeText(issuedKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = async () => {
    setError('');
    setLoading(true);
    try {
      await api.downloadExtension();
    } catch (err: any) {
      setError(err?.message || 'Unable to download extension package.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Phishtra Developer Evaluation & Extension Download"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10050,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            backgroundColor: 'rgba(5, 6, 8, 0.82)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
          }}
        >
          <div onClick={onClose} style={{ position: 'absolute', inset: 0, cursor: 'pointer' }} />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: 'relative',
              zIndex: 10,
              width: '100%',
              maxWidth: '520px',
              backgroundColor: '#121417',
              border: '1px solid rgba(255, 255, 255, 0.09)',
              borderRadius: '24px',
              padding: '32px',
              boxShadow: '0 32px 80px rgba(0, 0, 0, 0.78)',
              maxHeight: '92vh',
              overflowY: 'auto',
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', marginBottom: '24px' }}>
              <div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 10px',
                    borderRadius: '9999px',
                    backgroundColor: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#a1a1aa',
                    fontSize: '11px',
                    fontWeight: 500,
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '0.04em',
                    marginBottom: '12px',
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#00e1ff' }} />
                  DEVELOPER PREVIEW &middot; 7-DAY FREE TRIAL
                </div>
                <h3
                  style={{
                    fontSize: '26px',
                    fontWeight: 500,
                    color: '#ffffff',
                    fontFamily: 'var(--font-heading)',
                    letterSpacing: '-0.025em',
                    lineHeight: 1.15,
                    margin: 0,
                  }}
                >
                  Deploy Phishtra Extension
                </h3>
                <p
                  style={{
                    fontSize: '14px',
                    color: '#9ca3af',
                    marginTop: '8px',
                    marginBottom: 0,
                    lineHeight: 1.55,
                  }}
                >
                  Local Rust-WASM phishing protection for Chromium browsers (Chrome, Edge, Brave, Arc).
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close installation dialog"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#a1a1aa',
                  borderRadius: '9999px',
                  width: '34px',
                  height: '34px',
                  flexShrink: 0,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            {!isLoggedIn ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                {/* 3-Step Overview */}
                <div
                  style={{
                    backgroundColor: '#0b0c0e',
                    border: '1px solid rgba(255, 255, 255, 0.07)',
                    borderRadius: '16px',
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  {[
                    { step: '01', title: 'Register your developer account', desc: 'One 7-day evaluation license is issued per verified account and IP.' },
                    { step: '02', title: 'Accept Fair-Use terms & get your key', desc: 'Receive a cryptographic license key bound to your account.' },
                    { step: '03', title: 'Download & activate in Chrome', desc: 'Load the Manifest V3 package and verify your key on onboarding.' },
                  ].map((item) => (
                    <div key={item.step} style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '11px',
                          color: '#00e1ff',
                          background: 'rgba(0, 240, 181, 0.08)',
                          border: '1px solid rgba(0, 240, 181, 0.2)',
                          borderRadius: '6px',
                          padding: '2px 7px',
                          marginTop: '2px',
                          flexShrink: 0,
                        }}
                      >
                        {item.step}
                      </span>
                      <div>
                        <div style={{ fontSize: '13.5px', fontWeight: 500, color: '#ffffff' }}>{item.title}</div>
                        <div style={{ fontSize: '12.5px', color: '#71717a', marginTop: '2px', lineHeight: 1.45 }}>{item.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/login');
                    }}
                    style={{
                      width: '100%',
                      height: '46px',
                      borderRadius: '9999px',
                      background: '#ffffff',
                      color: '#000000',
                      border: 'none',
                      fontSize: '14px',
                      fontWeight: 500,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <Lock size={15} /> Register or Sign In to Continue <ArrowRight size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/extension');
                    }}
                    style={{
                      width: '100%',
                      height: '40px',
                      borderRadius: '9999px',
                      background: 'transparent',
                      color: '#9ca3af',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      fontSize: '13px',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    Already have a license key? View Setup Guide
                  </button>
                </div>
              </div>
            ) : checkingExisting ? (
              <div style={{ padding: '32px 0', textAlign: 'center', color: '#9ca3af', fontSize: '13.5px' }}>
                Verifying your account license status...
              </div>
            ) : issuedKey ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                {/* Active License Box */}
                <div
                  style={{
                    backgroundColor: '#0b0c0e',
                    border: '1px solid rgba(0, 240, 181, 0.25)',
                    borderRadius: '16px',
                    padding: '18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 500, color: '#00e1ff' }}>
                      <ShieldCheck size={15} /> 7-Day Developer License Active
                    </span>
                    {expiresAt && (
                      <span style={{ fontSize: '11.5px', color: '#71717a', fontFamily: 'var(--font-mono)' }}>
                        Expires {new Date(expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      backgroundColor: '#14161a',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '12px',
                      padding: '10px 14px',
                    }}
                  >
                    <code style={{ color: '#ffffff', fontFamily: 'var(--font-mono)', fontSize: '12.5px', wordBreak: 'break-all' }}>
                      {issuedKey}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      style={{
                        background: 'rgba(255, 255, 255, 0.08)',
                        border: 'none',
                        borderRadius: '9999px',
                        padding: '6px 12px',
                        color: '#ffffff',
                        fontSize: '12px',
                        fontWeight: 500,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        flexShrink: 0,
                      }}
                    >
                      {copied ? <Check size={13} color="#00e1ff" /> : <Copy size={13} />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    style={{
                      background: 'rgba(226, 59, 74, 0.12)',
                      border: '1px solid rgba(226, 59, 74, 0.3)',
                      borderRadius: '12px',
                      padding: '10px 14px',
                      color: '#ff6b78',
                      fontSize: '13px',
                      display: 'flex',
                      gap: '8px',
                      alignItems: 'flex-start',
                    }}
                  >
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{error}</span>
                  </div>
                )}

                {/* Single Verified Extension Download */}
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleDownload}
                  style={{
                    width: '100%',
                    height: '46px',
                    borderRadius: '9999px',
                    background: '#ffffff',
                    color: '#000000',
                    border: 'none',
                    fontSize: '14px',
                    fontWeight: 500,
                    cursor: loading ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <Download size={16} /> {loading ? 'Preparing Secure Download...' : 'Download Phishtra Extension (.zip)'}
                </button>

                {/* Concise Activation Steps */}
                <div
                  style={{
                    backgroundColor: '#0b0c0e',
                    border: '1px solid rgba(255, 255, 255, 0.07)',
                    borderRadius: '14px',
                    padding: '14px 16px',
                    fontSize: '12.5px',
                    color: '#9ca3af',
                    lineHeight: 1.6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#e4e4e7', fontWeight: 500, marginBottom: '6px' }}>
                    <Terminal size={13} /> Quick Activation
                  </div>
                  1. Extract <code style={{ color: '#e4e4e7' }}>phishtra-chrome.zip</code> and open <code style={{ color: '#e4e4e7' }}>chrome://extensions</code>.<br />
                  2. Enable <strong>Developer mode</strong> and click <strong>Load unpacked</strong>.<br />
                  3. On the final onboarding slide, enter <code style={{ color: '#e4e4e7' }}>{userEmail}</code> and your license key.
                </div>
              </div>
            ) : (
              <form onSubmit={handleClaim} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ fontSize: '12.5px', color: '#9ca3af', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>Signed in as <strong style={{ color: '#ffffff', fontWeight: 500 }}>{userEmail}</strong></span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#00e1ff' }}>7-DAY EVALUATION</span>
                </div>

                {error && (
                  <div
                    style={{
                      background: 'rgba(226, 59, 74, 0.12)',
                      border: '1px solid rgba(226, 59, 74, 0.3)',
                      borderRadius: '12px',
                      padding: '10px 14px',
                      color: '#ff6b78',
                      fontSize: '13px',
                      display: 'flex',
                      gap: '8px',
                      alignItems: 'flex-start',
                    }}
                  >
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{error}</span>
                  </div>
                )}

                <div
                  style={{
                    backgroundColor: '#0b0c0e',
                    border: '1px solid rgba(255, 255, 255, 0.07)',
                    borderRadius: '16px',
                    padding: '16px',
                    fontSize: '12.5px',
                    color: '#a1a1aa',
                    lineHeight: 1.6,
                    maxHeight: '165px',
                    overflowY: 'auto',
                  }}
                >
                  <strong style={{ color: '#ffffff', fontWeight: 500, display: 'block', marginBottom: '6px' }}>
                    Developer Evaluation &amp; Fair-Use Agreement
                  </strong>
                  1. <strong>7-Day Evaluation Access:</strong> Grants 7 days of non-commercial testing for registered developers.<br />
                  2. <strong>No Reverse Engineering:</strong> You agree not to decompile, extract WASM heuristic weights, or bypass licensing checks.<br />
                  3. <strong>Single Trial Per IP &amp; Account:</strong> Your IP is logged strictly to prevent duplicate trials across multiple emails.
                </div>

                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: '13px', color: '#d4d4d8', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    style={{ marginTop: '3px', accentColor: '#00e1ff', cursor: 'pointer' }}
                  />
                  <span>I accept the Fair-Use Policy, 7-Day Trial Limit, and Anti-Reverse-Engineering Terms.</span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    height: '46px',
                    borderRadius: '9999px',
                    background: '#ffffff',
                    color: '#000000',
                    border: 'none',
                    fontSize: '14px',
                    fontWeight: 500,
                    cursor: loading ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <KeyRound size={15} />
                  {loading ? 'Issuing 7-Day License Key...' : 'Accept & Generate 7-Day License Key'}
                </button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
