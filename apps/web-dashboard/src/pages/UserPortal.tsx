import { useState } from 'react';
import { 
  Key, Shield, AlertTriangle, ShieldCheck, RefreshCw, Download, 
  Smartphone, Globe, Monitor, Check, Copy, LogOut
} from 'lucide-react';

interface ActiveLicense {
  license_key: string;
  product_tier: 'browser' | 'android' | 'desktop';
  status: 'active' | 'expired' | 'revoked';
  device_name: string | null;
  expiry_date: string;
  days_remaining: number;
  regeneration_count: number;
  regeneration_limit: number;
}

const MOCK_USER_LICENSES: Record<string, ActiveLicense> = {
  '3b2d1c9e-5f8a-4d7c-8e9b-0a1b2c3d4e5f': {
    license_key: '3b2d1c9e-5f8a-4d7c-8e9b-0a1b2c3d4e5f',
    product_tier: 'browser',
    status: 'active',
    device_name: 'Chrome Ext - Work PC',
    expiry_date: '2026-07-15T10:30:00Z',
    days_remaining: 37,
    regeneration_count: 0,
    regeneration_limit: 3
  },
  '7a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d': {
    license_key: '7a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d',
    product_tier: 'android',
    status: 'active',
    device_name: 'Samsung Galaxy S24',
    expiry_date: '2026-07-01T14:45:00Z',
    days_remaining: 23,
    regeneration_count: 1,
    regeneration_limit: 3
  }
};

export default function UserPortal() {
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [license, setLicense] = useState<ActiveLicense | null>(null);
  const [copied, setCopied] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const found = MOCK_USER_LICENSES[keyInput.trim()];
    if (found) {
      setLicense(found);
    } else {
      setError('Invalid or inactive license key. Please check and try again.');
    }
  };

  const handleCopy = () => {
    if (!license) return;
    navigator.clipboard.writeText(license.license_key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSelfUnbind = () => {
    if (!license) return;
    if (confirm('Are you sure you want to release the device binding? This lets you activate this key on a new device.')) {
      setActionLoading(true);
      setTimeout(() => {
        setLicense({
          ...license,
          device_name: null
        });
        setActionLoading(false);
      }, 1000);
    }
  };

  const handleSelfRegenerate = () => {
    if (!license) return;
    if (license.regeneration_count >= license.regeneration_limit) {
      alert('You have reached the maximum allowed key regenerations. Please contact support.');
      return;
    }
    if (confirm('Regenerating will revoke this current key and generate a new key chain. Are you sure?')) {
      setActionLoading(true);
      setTimeout(() => {
        const newKey = crypto.randomUUID();
        setLicense({
          ...license,
          license_key: newKey,
          regeneration_count: license.regeneration_count + 1,
          device_name: null
        });
        setActionLoading(false);
        alert(`New key generated successfully: ${newKey}. Copy it now!`);
      }, 1000);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, padding: '40px 20px' }} id="user-portal-view">
      {!license ? (
        <div className="card-glass" style={{ width: '100%', maxWidth: '440px', padding: '32px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
            <div style={{
              background: 'var(--primary-glow)',
              padding: 16,
              borderRadius: '50%',
              color: 'var(--primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Shield size={36} />
            </div>
          </div>

          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, textAlign: 'center', marginBottom: 8 }}>
            Access Licensing Portal
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', textAlign: 'center', marginBottom: 24 }}>
            Enter your active product license key to manage bindings or download resources.
          </p>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ position: 'relative' }}>
              <input 
                type="text" 
                placeholder="Enter license key (UUID)"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                className="input-minimalist"
                style={{ paddingLeft: '40px' }}
                id="portal-key-input"
              />
              <Key size={18} style={{ position: 'absolute', left: 14, top: 14, color: 'var(--text-muted)' }} />
            </div>

            {error && (
              <div style={{ display: 'flex', gap: 8, color: 'var(--error)', fontSize: '13px', background: 'var(--error-glow)', padding: '10px 12px', borderRadius: '8px' }}>
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="btn-gradient" style={{ justifyContent: 'center' }} id="portal-login-btn">
              Verify License
            </button>
          </form>
        </div>
      ) : (
        <div className="card-glass" style={{ width: '100%', maxWidth: '640px', display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={24} style={{ color: 'var(--success)' }} />
              <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--success)' }}>License Active</span>
            </div>
            <button 
              onClick={() => { setLicense(null); setKeyInput(''); }} 
              style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '14px' }}
              id="portal-logout-btn"
            >
              <LogOut size={16} /> Disconnect
            </button>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)' }} />

          {/* Key Details */}
          <div>
            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>YOUR LICENSE KEY</span>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6 }}>
              <code style={{ fontSize: '15px', background: 'var(--bg-base)', padding: '10px 16px', borderRadius: '10px', flex: 1, wordBreak: 'break-all' }} id="user-portal-key-code">
                {license.license_key}
              </code>
              <button onClick={handleCopy} className="btn-secondary" style={{ padding: '10px 12px', borderRadius: '10px' }} id="portal-copy-key-btn">
                {copied ? <Check size={16} style={{ color: 'var(--success)' }} /> : <Copy size={16} />}
              </button>
            </div>
          </div>

          {/* Meta Details */}
          <div className="grid-container grid-cols-3">
            <div className="card-glass" style={{ padding: 16, background: 'var(--bg-sidebar)' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>PRODUCT TIER</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontWeight: 600, textTransform: 'capitalize' }}>
                {license.product_tier === 'browser' && <Globe size={16} style={{ color: 'var(--primary)' }} />}
                {license.product_tier === 'android' && <Smartphone size={16} style={{ color: 'var(--success)' }} />}
                {license.product_tier === 'desktop' && <Monitor size={16} style={{ color: 'var(--secondary)' }} />}
                {license.product_tier}
              </div>
            </div>
            <div className="card-glass" style={{ padding: 16, background: 'var(--bg-sidebar)' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>DAYS REMAINING</span>
              <div style={{ marginTop: 4, fontWeight: 600 }}>{license.days_remaining} Days</div>
            </div>
            <div className="card-glass" style={{ padding: 16, background: 'var(--bg-sidebar)' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>REGENERATIONS</span>
              <div style={{ marginTop: 4, fontWeight: 600 }}>{license.regeneration_count} / {license.regeneration_limit}</div>
            </div>
          </div>

          {/* Active Device */}
          <div className="card-glass" style={{ padding: 20 }}>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '16px', fontWeight: 700, marginBottom: 12 }}>Device Status</h3>
            {license.device_name ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '15px' }}>{license.device_name}</div>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Activated on this device fingerprint</span>
                </div>
                <button 
                  className="btn-secondary" 
                  onClick={handleSelfUnbind} 
                  disabled={actionLoading}
                  style={{ padding: '8px 12px', fontSize: '13px' }}
                  id="portal-self-unbind-btn"
                >
                  <RefreshCw size={14} style={{ marginRight: 6 }} /> Release Device
                </button>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '10px 0' }}>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: 12 }}>
                  This key is currently not bound to any device. Install the product below and enter this key to bind it.
                </p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: 12 }}>
            <button 
              className="btn-secondary" 
              onClick={handleSelfRegenerate}
              disabled={actionLoading || license.regeneration_count >= license.regeneration_limit}
              style={{ flex: 1, justifyContent: 'center' }}
              id="portal-self-regen-btn"
            >
              <RefreshCw size={16} /> Regenerate Key
            </button>

            <a 
              href={license.product_tier === 'android' ? '/downloads/phishguard.apk' : '/downloads/phishguard-extension.zip'} 
              className="btn-gradient" 
              style={{ flex: 1, justifyContent: 'center' }}
              id="portal-download-btn"
            >
              <Download size={16} /> Download Product
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
