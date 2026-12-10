import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ShieldCheck, KeyRound, Copy, Check, AlertTriangle, Lock, Download } from 'lucide-react';
import { api } from '../api';

interface DeveloperTrialModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function DeveloperTrialModal({ isOpen, onClose }: DeveloperTrialModalProps) {
  const navigate = useNavigate();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [issuedKey, setIssuedKey] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [authTick, setAuthTick] = useState(0);
  useEffect(() => {
    const sync = () => setAuthTick((t) => t + 1);
    window.addEventListener('auth-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('auth-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const isLoggedIn = (authTick >= 0) && localStorage.getItem('isLoggedIn') === 'true' && !!localStorage.getItem('token');
  const userEmail = localStorage.getItem('userEmail') || '';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    if (isLoggedIn && userEmail) {
      api
        .getUserLicenses(userEmail)
        .then((licenses) => {
          const active = (licenses || []).find(
            (l: any) => l.status === 'active' && (l.product_tier === 'browser' || !l.product_tier)
          );
          if (active) {
            setIssuedKey(active.license_key);
            setExpiresAt(active.expiry_date || null);
          }
        })
        .catch(() => {});
    }
  }, [isOpen, isLoggedIn, userEmail]);

  if (!isOpen) return null;

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setError('You must accept the Fair Use & Anti-Reverse-Engineering terms to proceed.');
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Developer 7-Day Free Trial"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10060,
        background: 'rgba(0, 0, 0, 0.8)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div onClick={onClose} style={{ position: 'absolute', inset: 0 }} />

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: 540,
          background: '#191c1f',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '24px',
          padding: '30px',
          boxShadow: '0 24px 72px rgba(0, 0, 0, 0.78)',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          maxHeight: '92vh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '12px',
                background: 'rgba(0, 240, 181, 0.12)',
                border: '1px solid rgba(0, 240, 181, 0.3)',
                color: '#00e1ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ShieldCheck size={19} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 500, color: '#ffffff', fontFamily: 'var(--font-heading)' }}>
                Limited-Time Developer Free Trial
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: '12.5px', color: '#00e1ff' }}>
                7-Day Evaluation Access &bull; Test &amp; Rate Phishtra
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trial modal"
            style={{
              background: 'rgba(255, 255, 255, 0.07)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '9999px',
              width: 34,
              height: 34,
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {!isLoggedIn ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                background: '#0d0e10',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '16px',
                padding: '18px',
                display: 'flex',
                gap: 12,
                alignItems: 'flex-start',
              }}
            >
              <Lock size={20} color="#00e1ff" style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: '13.5px', color: '#c9c9cd', lineHeight: 1.55 }}>
                To prevent abuse and keep the <strong>7-day free developer trial</strong> fair, please register and verify your account first. One free trial is permitted per IP address and account.
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/login');
              }}
              style={{
                height: 46,
                borderRadius: '9999px',
                background: '#ffffff',
                color: '#000000',
                border: 'none',
                fontWeight: 500,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Register / Sign In to Continue &rarr;
            </button>
          </div>
        ) : issuedKey ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                background: 'rgba(0, 240, 181, 0.08)',
                border: '1px solid rgba(0, 240, 181, 0.3)',
                borderRadius: '16px',
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: '13px', color: '#00e1ff', fontWeight: 600 }}>
                7-Day Developer License Issued
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  background: '#0d0e10',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '12px',
                  padding: '10px 14px',
                }}
              >
                <code style={{ color: '#ffffff', fontFamily: 'var(--font-mono)', fontSize: '13px', wordBreak: 'break-all' }}>
                  {issuedKey}
                </code>
                <button
                  type="button"
                  onClick={handleCopy}
                  style={{
                    background: 'rgba(255,255,255,0.1)',
                    border: 'none',
                    borderRadius: '9999px',
                    padding: '6px 12px',
                    color: '#ffffff',
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  {copied ? <Check size={13} color="#00e1ff" /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              {expiresAt && (
                <div style={{ fontSize: '12px', color: '#9ca3af' }}>
                  Valid for 7 days (expires {new Date(expiresAt).toLocaleDateString()}). Paste this key into the Phishtra Browser Extension popup.
                </div>
              )}
            </div>

            {error && (
              <div
                style={{
                  background: 'rgba(226, 59, 74, 0.14)',
                  border: '1px solid rgba(226, 59, 74, 0.35)',
                  borderRadius: '12px',
                  padding: '10px 14px',
                  color: '#ff5c6a',
                  fontSize: '13px',
                }}
              >
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                setError('');
                setLoading(true);
                try {
                  await api.downloadExtension();
                } catch (err: any) {
                  setError(err?.message || 'Download failed.');
                } finally {
                  setLoading(false);
                }
              }}
              style={{
                height: 44,
                borderRadius: '9999px',
                background: '#ffffff',
                color: '#000000',
                border: 'none',
                fontWeight: 500,
                fontSize: '13.5px',
                cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {loading ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ animation: 'spin 0.8s linear infinite' }}>
                    <circle cx="12" cy="12" r="9" stroke="rgba(0,0,0,0.2)" strokeWidth="3" />
                    <path d="M12 3a9 9 0 0 1 9 9" stroke="#000000" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                  <span>Preparing Secure Download...</span>
                </>
              ) : (
                <>
                  <Download size={15} />
                  <span>Download Phishtra Extension (.zip)</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/extension');
              }}
              style={{
                height: 40,
                borderRadius: '9999px',
                background: 'transparent',
                color: '#9ca3af',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                fontWeight: 500,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Open Extension Setup Guide &rarr;
            </button>
          </div>
        ) : (
          <form onSubmit={handleClaim} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && (
              <div
                style={{
                  background: 'rgba(226, 59, 74, 0.14)',
                  border: '1px solid rgba(226, 59, 74, 0.35)',
                  borderRadius: '12px',
                  padding: '10px 14px',
                  color: '#ff5c6a',
                  fontSize: '13px',
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            <div
              style={{
                background: '#0d0e10',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '16px',
                padding: '16px',
                fontSize: '12.5px',
                color: '#c9c9cd',
                lineHeight: 1.6,
                maxHeight: 180,
                overflowY: 'auto',
              }}
            >
              <strong style={{ color: '#ffffff', display: 'block', marginBottom: 6 }}>
                Developer Evaluation &amp; Anti-Reverse-Engineering Agreement
              </strong>
              1. <strong>7-Day Evaluation Only:</strong> This temporary license grants 7 days of non-commercial developer testing and feedback access.<br />
              2. <strong>No Reverse Engineering:</strong> You agree not to decompile, disassemble, reverse-engineer, extract WASM/heuristic weights, or circumvent licensing checks.<br />
              3. <strong>One Trial Per Device / IP:</strong> Your IP address is logged to prevent duplicate free trials using multiple email accounts. Violations may result in immediate license revocation.
            </div>

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: '13px', color: '#e2e8f0', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                style={{ marginTop: 3, accentColor: '#00e1ff' }}
              />
              <span>
                I accept the Fair Use, 7-Day Trial Limit, and Anti-Reverse-Engineering Terms.
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              style={{
                height: 46,
                borderRadius: '9999px',
                background: '#ffffff',
                color: '#000000',
                border: 'none',
                fontWeight: 500,
                fontSize: '14px',
                cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <KeyRound size={16} /> {loading ? 'Issuing 7-Day Trial Key...' : 'Accept & Claim 7-Day Free Trial'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
