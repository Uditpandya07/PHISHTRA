import { useState, useEffect } from 'react';
import { Shield, SlidersHorizontal, X } from 'lucide-react';
import { Link } from 'react-router-dom';

const STORAGE_KEY = 'phishtra_cookie_consent_v1';

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefsEnabled, setPrefsEnabled] = useState(true);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) {
        setVisible(true);
      }
    } catch {
      setVisible(false);
    }
  }, []);

  const saveConsent = (preferencesAllowed: boolean) => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          essential: true,
          preferences: preferencesAllowed,
          analytics: false,
          marketing: false,
          savedAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore storage errors
    }
    setVisible(false);
    setShowPrefs(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Privacy and cookie preferences"
      style={{
        position: 'fixed',
        bottom: 20,
        left: 20,
        right: 20,
        maxWidth: 520,
        zIndex: 9500,
        background: 'rgba(25, 28, 31, 0.94)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: '20px',
        padding: '20px 22px',
        boxShadow: '0 20px 60px rgba(0, 0, 0, 0.65)',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Shield size={18} color="#00e1ff" />
          <span style={{ color: '#ffffff', fontSize: '14px', fontWeight: 600 }}>Privacy &amp; Storage Notice</span>
        </div>
        <button
          type="button"
          onClick={() => saveConsent(false)}
          aria-label="Dismiss privacy notice"
          style={{
            background: 'transparent',
            border: 'none',
            color: '#9ca3af',
            cursor: 'pointer',
            padding: 2,
          }}
        >
          <X size={16} />
        </button>
      </div>

      <p style={{ color: '#c9c9cd', fontSize: '13px', lineHeight: 1.5, margin: 0 }}>
        Phishtra uses <strong>zero advertising or third-party tracking cookies</strong>. Only essential local storage is used
        for authentication sessions and your UI preferences. Read our{' '}
        <Link to="/cookies" style={{ color: '#00e1ff', textDecoration: 'underline' }}>Cookie Policy</Link>.
      </p>

      {showPrefs && (
        <div
          style={{
            background: '#0d0e10',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '14px',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            fontSize: '12.5px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#ffffff' }}>
            <span>Essential Auth &amp; Security</span>
            <span style={{ color: '#00e1ff', fontWeight: 500 }}>Always Active</span>
          </div>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#c9c9cd', cursor: 'pointer' }}>
            <span>UI Preferences (Language / Layout)</span>
            <input
              type="checkbox"
              checked={prefsEnabled}
              onChange={(e) => setPrefsEnabled(e.target.checked)}
              style={{ accentColor: '#00e1ff' }}
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#717173' }}>
            <span>Third-Party Ad / Analytics Trackers</span>
            <span>Disabled (None Used)</span>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={() => setShowPrefs((v) => !v)}
          style={{
            padding: '8px 14px',
            borderRadius: '9999px',
            background: 'rgba(255, 255, 255, 0.08)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            color: '#ffffff',
            fontSize: '12.5px',
            fontWeight: 500,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <SlidersHorizontal size={13} /> {showPrefs ? 'Hide Options' : 'Preferences'}
        </button>
        <button
          type="button"
          onClick={() => saveConsent(showPrefs ? prefsEnabled : true)}
          style={{
            padding: '8px 18px',
            borderRadius: '9999px',
            background: '#ffffff',
            border: 'none',
            color: '#000000',
            fontSize: '12.5px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          {showPrefs ? 'Save Preferences' : 'Acknowledge'}
        </button>
      </div>
    </div>
  );
}
