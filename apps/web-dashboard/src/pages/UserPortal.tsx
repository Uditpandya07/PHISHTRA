import { useState, useEffect } from 'react';
import { 
  Key, Shield, AlertTriangle, ShieldCheck, RefreshCw, Download, 
  Smartphone, Globe, Monitor, Check, Copy, LogOut, User, Settings as SettingsIcon, CreditCard, Lock, Bell, Search
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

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
  }
};

export default function UserPortal() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'profile' | 'licenses' | 'settings' | 'billing'>('profile');
  const [userEmail, setUserEmail] = useState('user@example.com');
  const [fullName, setFullName] = useState(localStorage.getItem('fullName') || 'John Doe');
  const [phone, setPhone] = useState(localStorage.getItem('phone') || '');
  const [timezone, setTimezone] = useState(localStorage.getItem('timezone') || 'UTC (Coordinated Universal Time)');
  const [isSaving, setIsSaving] = useState(false);
  
  // License State
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [license, setLicense] = useState<ActiveLicense | null>(null);
  const [copied, setCopied] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Settings State
  const [notifications, setNotifications] = useState(true);
  const [twoFactor, setTwoFactor] = useState(false);
  const [customRules, setCustomRules] = useState<any[]>([]);
  const [newRuleDomain, setNewRuleDomain] = useState('');
  const [newRuleAction, setNewRuleAction] = useState<'allow' | 'block'>('allow');

  useEffect(() => {
    const email = localStorage.getItem('userEmail');
    if (!localStorage.getItem('isLoggedIn')) {
      navigate('/login');
    }
    if (email) setUserEmail(email);
  }, [navigate]);

  useEffect(() => {
    if (userEmail && userEmail !== 'user@example.com') {
      loadCustomRules();
    }
  }, [userEmail]);

  const loadCustomRules = async () => {
    try {
      const rules = await api.getUserRules(userEmail);
      setCustomRules(rules || []);
    } catch (e) {
      console.warn('Failed to load rules', e);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleDomain) return;
    try {
      await api.addUserRule(userEmail, { domain: newRuleDomain, action: newRuleAction });
      setNewRuleDomain('');
      loadCustomRules();
    } catch (e) {
      console.error('Failed to add rule', e);
    }
  };

  const handleDeleteRule = async (ruleId: number) => {
    try {
      await api.deleteUserRule(userEmail, ruleId);
      loadCustomRules();
    } catch (e) {
      console.error('Failed to delete rule', e);
    }
  };

  const handleSaveProfile = () => {
    setIsSaving(true);
    setTimeout(() => {
      localStorage.setItem('fullName', fullName);
      localStorage.setItem('phone', phone);
      localStorage.setItem('timezone', timezone);
      setIsSaving(false);
      alert('Profile updated successfully!');
    }, 800);
  };

  const handleLogout = () => {
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('token');
    window.dispatchEvent(new Event('auth-change'));
    navigate('/login');
  };

  const handleVerifyLicense = (e: React.FormEvent) => {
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

  const renderSidebar = () => (
    <div style={{ width: '250px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button 
        onClick={() => setActiveTab('profile')}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: activeTab === 'profile' ? 'var(--bg-sidebar)' : 'transparent', border: 'none', borderRadius: '8px', color: activeTab === 'profile' ? 'var(--primary)' : 'var(--text-secondary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600, transition: 'all 0.2s' }}>
        <User size={18} /> My Profile
      </button>
      <button 
        onClick={() => setActiveTab('licenses')}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: activeTab === 'licenses' ? 'var(--bg-sidebar)' : 'transparent', border: 'none', borderRadius: '8px', color: activeTab === 'licenses' ? 'var(--primary)' : 'var(--text-secondary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600, transition: 'all 0.2s' }}>
        <Key size={18} /> Product Licenses
      </button>
      <button 
        onClick={() => setActiveTab('settings')}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: activeTab === 'settings' ? 'var(--bg-sidebar)' : 'transparent', border: 'none', borderRadius: '8px', color: activeTab === 'settings' ? 'var(--primary)' : 'var(--text-secondary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600, transition: 'all 0.2s' }}>
        <SettingsIcon size={18} /> Account Settings
      </button>
      <button 
        onClick={() => setActiveTab('billing')}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: activeTab === 'billing' ? 'var(--bg-sidebar)' : 'transparent', border: 'none', borderRadius: '8px', color: activeTab === 'billing' ? 'var(--primary)' : 'var(--text-secondary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600, transition: 'all 0.2s' }}>
        <CreditCard size={18} /> Billing & Plans
      </button>

      
      <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)', margin: '16px 0' }} />
      
      <button 
        onClick={handleLogout}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: 'transparent', border: 'none', borderRadius: '8px', color: 'var(--error)', cursor: 'pointer', textAlign: 'left', fontWeight: 600 }}>
        <LogOut size={18} /> Sign Out
      </button>
    </div>
  );

  const renderProfile = () => (
    <div className="card-glass" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24, flex: 1 }}>
      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800 }}>Profile Overview</h2>
      <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
        <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'var(--primary-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}>
          <User size={40} />
        </div>
        <div>
          <h3 style={{ fontSize: '20px', margin: '0 0 4px 0' }}>{userEmail.split('@')[0]}</h3>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{userEmail}</p>
          <span style={{ display: 'inline-block', marginTop: 8, padding: '4px 10px', background: 'rgba(56, 189, 248, 0.1)', color: 'var(--primary)', borderRadius: '20px', fontSize: '12px', fontWeight: 600 }}>Standard Member</span>
        </div>
      </div>
      <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)' }} />
      <div className="grid-container grid-cols-2" style={{ gap: 20 }}>
        <div>
          <label style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Full Name</label>
          <input type="text" className="input-minimalist" value={fullName} onChange={(e) => setFullName(e.target.value)} style={{ marginTop: 6 }} />
        </div>
        <div>
          <label style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Email Address</label>
          <input type="email" className="input-minimalist" defaultValue={userEmail} disabled style={{ marginTop: 6, opacity: 0.7 }} />
        </div>
        <div>
          <label style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Phone Number</label>
          <input type="text" className="input-minimalist" placeholder="+1 (555) 000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ marginTop: 6 }} />
        </div>
        <div>
          <label style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Timezone</label>
          <select className="input-minimalist" value={timezone} onChange={(e) => setTimezone(e.target.value)} style={{ marginTop: 6 }}>
            <option>UTC (Coordinated Universal Time)</option>
            <option>PST (Pacific Standard Time)</option>
            <option>EST (Eastern Standard Time)</option>
          </select>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn-gradient" onClick={handleSaveProfile} disabled={isSaving}>
          {isSaving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </div>
  );

  const renderLicenses = () => (
    <div className="card-glass" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24, flex: 1 }}>
      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800 }}>License Management</h2>
      
      {!license ? (
        <div style={{ background: 'var(--bg-sidebar)', padding: 24, borderRadius: 12 }}>
          <h3 style={{ fontSize: '16px', marginBottom: 12 }}>Link an Existing License</h3>
          <form onSubmit={handleVerifyLicense} style={{ display: 'flex', gap: 12 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <input 
                type="text" 
                placeholder="Enter license key (UUID)"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                className="input-minimalist"
                style={{ paddingLeft: '40px' }}
              />
              <Key size={18} style={{ position: 'absolute', left: 14, top: 14, color: 'var(--text-muted)' }} />
            </div>
            <button type="submit" className="btn-gradient">Verify</button>
          </form>
          {error && <p style={{ color: 'var(--error)', fontSize: '13px', marginTop: 8 }}>{error}</p>}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ background: 'var(--bg-sidebar)', padding: 24, borderRadius: 12, border: '1px solid var(--success)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontWeight: 600 }}>
                <ShieldCheck size={20} /> Active Protection
              </div>
              <button onClick={() => setLicense(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>Close View</button>
            </div>
            
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
              <code style={{ fontSize: '14px', background: 'var(--bg-base)', padding: '10px', borderRadius: '8px', flex: 1 }}>{license.license_key}</code>
              <button onClick={handleCopy} className="btn-secondary" style={{ padding: '10px' }}>
                {copied ? <Check size={16} color="var(--success)" /> : <Copy size={16} />}
              </button>
            </div>

            <div className="grid-container grid-cols-3" style={{ gap: 16 }}>
              <div style={{ background: 'var(--bg-base)', padding: 12, borderRadius: 8 }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: 4 }}>PRODUCT TIER</div>
                <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{license.product_tier}</div>
              </div>
              <div style={{ background: 'var(--bg-base)', padding: 12, borderRadius: 8 }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: 4 }}>DAYS REMAINING</div>
                <div style={{ fontWeight: 600 }}>{license.days_remaining} Days</div>
              </div>
              <div style={{ background: 'var(--bg-base)', padding: 12, borderRadius: 8 }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: 4 }}>DEVICE</div>
                <div style={{ fontWeight: 600, fontSize: '13px' }}>{license.device_name || 'Unbound'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div style={{ marginTop: 'auto', background: 'rgba(56, 189, 248, 0.05)', padding: 20, borderRadius: 12, display: 'flex', alignItems: 'center', gap: 16 }}>
        <Shield size={32} color="var(--primary)" />
        <div>
          <h4 style={{ margin: '0 0 4px', fontSize: '15px' }}>Need more licenses?</h4>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>Upgrade your account to manage multiple device bindings and enterprise keys.</p>
        </div>
        <button className="btn-secondary" style={{ marginLeft: 'auto' }}>View Pricing</button>
      </div>
    </div>
  );

  const renderSettings = () => (
    <div className="card-glass" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24, flex: 1 }}>
      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800 }}>Account Settings</h2>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Security Section */}
        <div>
          <h3 style={{ fontSize: '16px', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Lock size={18} /> Security
          </h3>
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, borderRadius: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h4 style={{ margin: '0 0 4px' }}>Two-Factor Authentication (2FA)</h4>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>Add an extra layer of security to your account using an authenticator app.</p>
            </div>
            <button 
              onClick={() => setTwoFactor(!twoFactor)}
              style={{ background: twoFactor ? 'var(--success)' : 'var(--bg-base)', border: '1px solid var(--border-color)', color: twoFactor ? '#000' : 'var(--text-primary)', padding: '8px 16px', borderRadius: 20, fontWeight: 600, cursor: 'pointer' }}
            >
              {twoFactor ? 'Enabled' : 'Enable 2FA'}
            </button>
          </div>
          
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, borderRadius: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <div>
              <h4 style={{ margin: '0 0 4px' }}>Password</h4>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>Last changed 3 months ago.</p>
            </div>
            <button className="btn-secondary">Update Password</button>
          </div>
        </div>

        {/* Notifications Section */}
        <div>
          <h3 style={{ fontSize: '16px', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Bell size={18} /> Notifications
          </h3>
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, borderRadius: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h4 style={{ margin: '0 0 4px' }}>Email Alerts</h4>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>Receive notifications about suspicious device logins and license expirations.</p>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={notifications} onChange={() => setNotifications(!notifications)} style={{ width: 18, height: 18, cursor: 'pointer' }} />
            </label>
          </div>
        </div>

        {/* Custom Rules Section */}
        <div>
          <h3 style={{ fontSize: '16px', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Globe size={18} /> Custom Domain Rules
          </h3>
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, borderRadius: 12 }}>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: 'var(--text-secondary)' }}>Define your own whitelist (trusted domains) and blacklist (blocked domains). These rules will instantly sync to your extension.</p>
            
            <form onSubmit={handleAddRule} style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
              <select 
                value={newRuleAction} 
                onChange={e => setNewRuleAction(e.target.value as 'allow' | 'block')}
                className="input-minimalist"
                style={{ width: 120 }}
              >
                <option value="allow">Allow List</option>
                <option value="block">Block List</option>
              </select>
              <input 
                type="text" 
                placeholder="e.g., mybank.com" 
                value={newRuleDomain}
                onChange={e => setNewRuleDomain(e.target.value)}
                className="input-minimalist"
                style={{ flex: 1 }}
                required
              />
              <button type="submit" className="btn-gradient">Add Rule</button>
            </form>

            {customRules.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {customRules.map(rule => (
                  <div key={rule.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-base)', padding: '10px 16px', borderRadius: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className={`badge-glowing ${rule.action === 'allow' ? 'success' : 'error'}`} style={{ padding: '2px 8px', fontSize: '10px' }}>
                        {rule.action.toUpperCase()}
                      </span>
                      <span style={{ fontSize: '14px', fontFamily: 'var(--font-mono)' }}>{rule.domain}</span>
                    </div>
                    <button onClick={() => handleDeleteRule(rule.id)} style={{ background: 'none', border: 'none', color: 'var(--error)', cursor: 'pointer', fontSize: '13px' }}>Remove</button>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)', fontSize: '13px', background: 'var(--bg-base)', borderRadius: 8 }}>
                No custom domain rules defined yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const renderBilling = () => (
    <div className="card-glass" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24, flex: 1 }}>
      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800 }}>Billing & Plans</h2>
      
      <div style={{ background: 'var(--primary-glow)', border: '1px solid var(--primary)', padding: 24, borderRadius: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <span style={{ color: 'var(--primary)', fontWeight: 700, fontSize: '14px', textTransform: 'uppercase', letterSpacing: 1 }}>Current Plan</span>
          <h3 style={{ fontSize: '24px', margin: '4px 0 8px' }}>Free Tier</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '14px' }}>You are currently evaluating PhishGuard with 1 trial license.</p>
        </div>
        <button className="btn-gradient">Upgrade Plan</button>
      </div>

      <div>
        <h3 style={{ fontSize: '16px', marginBottom: 16 }}>Payment Methods</h3>
        <div style={{ background: 'var(--bg-sidebar)', padding: 24, borderRadius: 12, textAlign: 'center' }}>
          <CreditCard size={32} color="var(--text-muted)" style={{ marginBottom: 12 }} />
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '0 0 16px 0' }}>No payment methods linked to this account.</p>
          <button className="btn-secondary">Add Payment Method</button>
        </div>
      </div>

      <div>
        <h3 style={{ fontSize: '16px', marginBottom: 16 }}>Billing History</h3>
        <div style={{ background: 'var(--bg-sidebar)', padding: '24px', borderRadius: 12, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 100 }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', margin: 0 }}>No past invoices found.</p>
        </div>
      </div>
    </div>
  );



  return (
    <div style={{ display: 'flex', gap: 32, padding: '40px 32px', maxWidth: '1200px', margin: '0 auto', width: '100%', alignItems: 'flex-start' }} id="user-account-manager">
      {renderSidebar()}
      
      {activeTab === 'profile' && renderProfile()}
      {activeTab === 'licenses' && renderLicenses()}
      {activeTab === 'settings' && renderSettings()}
      {activeTab === 'billing' && renderBilling()}
    </div>
  );
}
