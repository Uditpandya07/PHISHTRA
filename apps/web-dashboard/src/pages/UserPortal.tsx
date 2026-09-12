import { useState, useEffect } from 'react';
import { 
  Key, Shield, ShieldCheck, Globe, Check, Copy, LogOut, User, Settings as SettingsIcon, CreditCard, Lock, Bell
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { motion, AnimatePresence } from 'framer-motion';
import BentoCard from '../components/BentoCard';
import StaggerContainer from '../components/animations/StaggerContainer';
import FadeIn from '../components/animations/FadeIn';
import SEO from '../components/SEO';
import BackgroundAtmosphere from '../components/landing/BackgroundAtmosphere';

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

export default function UserPortal() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'profile' | 'licenses' | 'settings' | 'billing'>('profile');
  const [userEmail, setUserEmail] = useState('user@example.com');
  const [fullName, setFullName] = useState(localStorage.getItem('fullName') || 'John Doe');
  const [phone, setPhone] = useState(localStorage.getItem('phone') || '');
  const [timezone, setTimezone] = useState(localStorage.getItem('timezone') || 'UTC (Coordinated Universal Time)');
  const [isSaving, setIsSaving] = useState(false);

  const handlePhoneChange = (val: string) => {
    const digitsOnly = val.replace(/\D/g, '');
    if (digitsOnly.length <= 10) {
      setPhone(digitsOnly);
    }
  };
  
  // License State
  const [licenses, setLicenses] = useState<ActiveLicense[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  
  // Settings State
  const [notifications, setNotifications] = useState(true);
  const [twoFactor, setTwoFactor] = useState(false);
  const [customRules, setCustomRules] = useState<any[]>([]);
  const [newRuleDomain, setNewRuleDomain] = useState('');
  const [newRuleAction, setNewRuleAction] = useState<'allow' | 'block'>('allow');

  const getUsername = (email: string) => {
    return email.split('@')[0];
  };

  const loadProfileData = async (email: string) => {
    try {
      const profile = await api.getUserProfile(getUsername(email));
      setUserEmail(profile.email);
    } catch (e) {
      console.warn('Failed to load profile', e);
    }
  };

  const loadLicenses = async (email: string) => {
    try {
      const userLicenses = await api.getUserLicenses(getUsername(email));
      setLicenses(userLicenses);
    } catch (e) {
      console.warn('Failed to load licenses', e);
    }
  };

  const loadCustomRules = async (email: string) => {
    try {
      const rules = await api.getUserRules(getUsername(email));
      setCustomRules(rules || []);
    } catch (e) {
      console.warn('Failed to load rules', e);
    }
  };

  useEffect(() => {
    const email = localStorage.getItem('userEmail');
    if (!localStorage.getItem('isLoggedIn')) {
      navigate('/login');
    }
    if (email) {
      setUserEmail(email);
      loadProfileData(email);
      loadLicenses(email);
      loadCustomRules(email);
    }
  }, [navigate]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleDomain) return;
    try {
      await api.addUserRule(getUsername(userEmail), { domain: newRuleDomain, action: newRuleAction });
      setNewRuleDomain('');
      loadCustomRules(userEmail);
    } catch (e) {
      console.error('Failed to add rule', e);
    }
  };

  const handleDeleteRule = async (ruleId: number) => {
    try {
      await api.deleteUserRule(getUsername(userEmail), ruleId);
      loadCustomRules(userEmail);
    } catch (e) {
      console.error('Failed to delete rule', e);
    }
  };

  const handleSaveProfile = () => {
    if (phone && phone.length !== 10) {
      alert('Error: Phone number must be exactly 10 digits.');
      return;
    }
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

  const handleCopy = (key: string) => {
    navigator.clipboard.writeText(key);
    copied ? setCopied(null) : setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const renderSidebar = () => (
    <div style={{ width: '250px', display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
      {[
        { id: 'profile', label: 'My Profile', icon: User },
        { id: 'licenses', label: 'Product Licenses', icon: Key },
        { id: 'settings', label: 'Account Settings', icon: SettingsIcon },
        { id: 'billing', label: 'Billing & Plans', icon: CreditCard }
      ].map(tab => {
        const Icon = tab.icon;
        const active = activeTab === tab.id;
        return (
          <button 
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: 12, 
              padding: '12px 16px', 
              background: active ? 'rgba(0, 255, 255, 0.05)' : 'transparent', 
              border: active ? '1px solid var(--primary)' : '1px solid transparent', 
              borderRadius: '0px', 
              color: active ? 'var(--primary)' : 'var(--text-secondary)', 
              cursor: 'pointer', 
              textAlign: 'left', 
              fontWeight: 700, 
              fontFamily: 'var(--font-heading)',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              transition: 'all 0.15s' 
            }}
          >
            <Icon size={16} /> {tab.label}
          </button>
        );
      })}
      
      <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)', margin: '16px 0' }} />
      
      <button 
        onClick={handleLogout}
        style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: 12, 
          padding: '12px 16px', 
          background: 'rgba(255, 0, 0, 0.05)', 
          border: '1px solid var(--error)', 
          borderRadius: '0px', 
          color: 'var(--error)', 
          cursor: 'pointer', 
          textAlign: 'left', 
          fontWeight: 700, 
          fontFamily: 'var(--font-heading)',
          textTransform: 'uppercase',
          letterSpacing: '0.5px'
        }}
      >
        <LogOut size={16} /> Sign Out
      </button>
    </div>
  );

  const renderProfile = () => (
    <BentoCard title="Profile Overview" subtitle="USER.PROFILE.DETAILS" style={{ flex: 1 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <div style={{ width: 64, height: 64, border: '1px solid var(--primary)', display: 'flex', alignItems: 'center', justifyItems: 'center', color: 'var(--primary)', justifyContent: 'center', background: 'var(--primary-glow)' }}>
            <User size={32} />
          </div>
          <div>
            <h3 style={{ fontSize: '18px', margin: '0 0 4px 0', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)' }}>{getUsername(userEmail).toUpperCase()}</h3>
            <p style={{ color: 'var(--text-secondary)', margin: 0, fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{userEmail}</p>
            <span className="badge-glowing success" style={{ marginTop: 8 }}>STANDARD_ACCOUNT</span>
          </div>
        </div>
        
        <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)' }} />
        
        <div className="grid-container grid-cols-2" style={{ gap: 20 }}>
          <div>
            <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>Full Name</label>
            <input type="text" className="input-minimalist" value={fullName} onChange={(e) => setFullName(e.target.value)} style={{ marginTop: 6 }} />
          </div>
          <div>
            <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>Email Address</label>
            <input type="email" className="input-minimalist" defaultValue={userEmail} disabled style={{ marginTop: 6, opacity: 0.5 }} />
          </div>
          <div>
            <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>Phone Number</label>
            <input type="text" className="input-minimalist" placeholder="10-digit number" value={phone} onChange={(e) => handlePhoneChange(e.target.value)} style={{ marginTop: 6 }} />
            {phone && phone.length !== 10 && (
              <span style={{ display: 'block', fontSize: '9px', color: 'var(--error)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                MUST BE EXACTLY 10 DIGITS
              </span>
            )}
          </div>
          <div>
            <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>Timezone</label>
            <select className="input-minimalist" value={timezone} onChange={(e) => setTimezone(e.target.value)} style={{ marginTop: 6 }}>
              <option>UTC (Coordinated Universal Time)</option>
              <option>PST (Pacific Standard Time)</option>
              <option>EST (Eastern Standard Time)</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn-cyber" onClick={handleSaveProfile} disabled={isSaving}>
            {isSaving ? 'SAVING...' : 'SAVE_PROFILE'}
          </button>
        </div>
      </div>
    </BentoCard>
  );

  const renderLicenses = () => (
    <BentoCard title="License Management" subtitle="USER.LICENSES.ACTIVE" style={{ flex: 1 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {licenses.length === 0 ? (
          <div style={{ background: 'var(--bg-sidebar)', padding: 24, border: '1px dashed var(--border-color)', textAlign: 'center' }}>
            <h3 style={{ fontSize: '14px', marginBottom: 12, fontFamily: 'var(--font-mono)' }}>NO_LICENSES_DEPLOYED</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>You do not have any active licenses. Secure a license block from the terminal requisition center.</p>
            <button onClick={() => loadLicenses(userEmail)} className="btn-cyber" style={{ marginTop: 12 }}>RELOAD_STATE</button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {licenses.map(lic => (
              <div key={lic.license_key} style={{ background: 'var(--bg-sidebar)', padding: 20, border: '1px solid var(--success)', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontWeight: 800, fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                    <ShieldCheck size={16} /> ACTIVE_PROTECTION
                  </div>
                  <span className={`badge-glowing ${lic.status === 'active' ? 'success' : 'error'}`} style={{ fontSize: '9px', padding: '2px 6px' }}>{lic.status.toUpperCase()}</span>
                </div>
                
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <code style={{ fontSize: '12px', background: 'transparent', padding: '10px', border: '1px solid var(--border-color)', flex: 1, color: 'var(--primary)' }}>{lic.license_key}</code>
                  <button onClick={() => handleCopy(lic.license_key)} className="btn-cyber" style={{ padding: '10px' }}>
                    {copied === lic.license_key ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>

                <div className="grid-container grid-cols-3" style={{ gap: 12 }}>
                  <div style={{ background: 'transparent', padding: 10, border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '9px', color: 'var(--text-muted)', marginBottom: 4, fontFamily: 'var(--font-mono)' }}>PRODUCT TIER</div>
                    <div style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: '12px', fontFamily: 'var(--font-mono)' }}>{lic.product_tier}</div>
                  </div>
                  <div style={{ background: 'transparent', padding: 10, border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '9px', color: 'var(--text-muted)', marginBottom: 4, fontFamily: 'var(--font-mono)' }}>DAYS REMAINING</div>
                    <div style={{ fontWeight: 700, fontSize: '12px', fontFamily: 'var(--font-mono)' }}>{lic.days_remaining} D</div>
                  </div>
                  <div style={{ background: 'transparent', padding: 10, border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '9px', color: 'var(--text-muted)', marginBottom: 4, fontFamily: 'var(--font-mono)' }}>DEVICE</div>
                    <div style={{ fontWeight: 700, fontSize: '12px', fontFamily: 'var(--font-mono)' }}>{lic.device_name ? lic.device_name.toUpperCase() : 'UNBOUND'}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ background: 'rgba(0, 255, 255, 0.02)', border: '1px solid var(--primary)', padding: 20, display: 'flex', alignItems: 'center', gap: 16 }}>
          <Shield size={24} color="var(--primary)" />
          <div style={{ flex: 1 }}>
            <h4 style={{ margin: '0 0 4px', fontSize: '13px', fontFamily: 'var(--font-heading)' }}>NEED MORE PROTECTION NODES?</h4>
            <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-secondary)' }}>Upgrade your account to support enterprise multi-agent deployments.</p>
          </div>
          <button className="btn-cyber" style={{ fontSize: '11px', padding: '6px 12px' }} onClick={() => setActiveTab('billing')}>VIEW PLANS</button>
        </div>
      </div>
    </BentoCard>
  );

  const renderSettings = () => (
    <BentoCard title="Account Settings" subtitle="USER.ACCOUNT.CONFIG" style={{ flex: 1 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Security Section */}
        <div>
          <h3 style={{ fontSize: '14px', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Lock size={16} /> SECURITY_PROTOCOL
          </h3>
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h4 style={{ margin: '0 0 4px', fontSize: '13px', fontFamily: 'var(--font-heading)' }}>TWO-FACTOR AUTHENTICATION (2FA)</h4>
              <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-secondary)' }}>Secure console logins utilizing app-scoped dynamic authenticator tokens.</p>
            </div>
            <button 
              onClick={() => setTwoFactor(!twoFactor)}
              className="btn-cyber"
              style={{ padding: '6px 16px', fontSize: '11px' }}
            >
              {twoFactor ? 'ENABLED' : 'ENABLE 2FA'}
            </button>
          </div>
          
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <div>
              <h4 style={{ margin: '0 0 4px', fontSize: '13px', fontFamily: 'var(--font-heading)' }}>CRYPTOGRAPHIC PASSWORD</h4>
              <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-secondary)' }}>Rotate security passcodes linked with your local signature.</p>
            </div>
            <button className="btn-secondary" style={{ fontSize: '11px' }}>UPDATE PASSWORD</button>
          </div>
        </div>

        {/* Notifications Section */}
        <div>
          <h3 style={{ fontSize: '14px', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Bell size={16} /> ALERT_TELEMETRY
          </h3>
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h4 style={{ margin: '0 0 4px', fontSize: '13px', fontFamily: 'var(--font-heading)' }}>EMAIL THREAT DISPATCH</h4>
              <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-secondary)' }}>Receive critical threat intercepts and license expiration warnings.</p>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={notifications} onChange={() => setNotifications(!notifications)} style={{ width: 16, height: 16, cursor: 'pointer' }} />
            </label>
          </div>
        </div>

        {/* Custom Rules Section */}
        <div>
          <h3 style={{ fontSize: '14px', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Globe size={16} /> LOCAL DNS POLICY RULES
          </h3>
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, border: '1px solid var(--border-color)' }}>
            <p style={{ margin: '0 0 16px 0', fontSize: '11px', color: 'var(--text-secondary)' }}>Define dynamic custom whitelist or blacklist domains. Rules are instantly compiled and pushed to active endpoint agents.</p>
            
            <form onSubmit={handleAddRule} style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
              <select 
                value={newRuleAction} 
                onChange={e => setNewRuleAction(e.target.value as 'allow' | 'block')}
                className="input-minimalist"
                style={{ width: 120, fontSize: '12px' }}
              >
                <option value="allow">ALLOW_RULE</option>
                <option value="block">BLOCK_RULE</option>
              </select>
              <input 
                type="text" 
                placeholder="e.g., bank-auth-portal.com" 
                value={newRuleDomain}
                onChange={e => setNewRuleDomain(e.target.value)}
                className="input-minimalist"
                style={{ flex: 1, fontSize: '12px' }}
                required
              />
              <button type="submit" className="btn-cyber" style={{ fontSize: '11px' }}>ADD_RULE</button>
            </form>

            {customRules.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {customRules.map(rule => (
                  <div key={rule.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'transparent', padding: '8px 12px', border: '1px solid var(--border-color)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className={`badge-glowing ${rule.action === 'allow' ? 'success' : 'error'}`} style={{ padding: '2px 6px', fontSize: '9px' }}>
                        {rule.action.toUpperCase()}
                      </span>
                      <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{rule.domain}</span>
                    </div>
                    <button onClick={() => handleDeleteRule(rule.id)} style={{ background: 'none', border: 'none', color: 'var(--error)', cursor: 'pointer', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>REMOVE</button>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)', fontSize: '11px', background: 'transparent', border: '1px dashed var(--border-color)', fontFamily: 'var(--font-mono)' }}>
                NO_CUSTOM_DNS_POLICIES_SET
              </div>
            )}
          </div>
        </div>
      </div>
    </BentoCard>
  );

  const renderBilling = () => (
    <BentoCard title="Billing & Plans" subtitle="USER.BILLING.STATUS" style={{ flex: 1 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ background: 'rgba(0, 255, 255, 0.02)', border: '1px solid var(--primary)', padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ color: 'var(--primary)', fontWeight: 700, fontSize: '11px', fontFamily: 'var(--font-mono)' }}>CURRENT ACTIVE PLAN</span>
            <h3 style={{ fontSize: '20px', margin: '4px 0 8px', fontFamily: 'var(--font-heading)' }}>FREE COHORT</h3>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>EVALUATING PHISHTRA WITH 1 ACTIVE DEV TRIAL NODE.</p>
          </div>
          <button className="btn-cyber" style={{ fontSize: '11px' }}>UPGRADE PLAN</button>
        </div>

        <div>
          <h3 style={{ fontSize: '14px', marginBottom: 12, fontFamily: 'var(--font-heading)' }}>PAYMENT CHANNELS</h3>
          <div style={{ background: 'var(--bg-sidebar)', padding: 24, border: '1px dashed var(--border-color)', textAlign: 'center' }}>
            <CreditCard size={28} color="var(--text-muted)" style={{ marginBottom: 12 }} />
            <p style={{ color: 'var(--text-secondary)', fontSize: '11px', margin: '0 0 16px 0', fontFamily: 'var(--font-mono)' }}>NO BILLING CARDS ASSOCIATED.</p>
            <button className="btn-secondary" style={{ fontSize: '11px' }}>LINK CREDIT CARD</button>
          </div>
        </div>

        <div>
          <h3 style={{ fontSize: '14px', marginBottom: 12, fontFamily: 'var(--font-heading)' }}>TRANSACTION HISTORY</h3>
          <div style={{ background: 'var(--bg-sidebar)', border: '1px solid var(--border-color)', padding: '24px', display: 'flex', justifyContent: 'center', alignItems: 'center', height: 100 }}>
            <p style={{ color: 'var(--text-muted)', fontSize: '11px', margin: 0, fontFamily: 'var(--font-mono)' }}>NO RECORDS FOUND.</p>
          </div>
        </div>
      </div>
    </BentoCard>
  );

  return (
    <div style={{ minHeight: 'calc(100vh - 80px)', background: '#080A19', paddingTop: '60px', paddingBottom: '80px', position: 'relative', overflowX: 'hidden' }}>
      <SEO title="User Portal - Phishtra" description="Manage your Phishtra account and settings." />
      
      {/* Novel Background Atmosphere Stage */}
      <BackgroundAtmosphere />

      <StaggerContainer style={{ position: 'relative', zIndex: 10, display: 'flex', gap: 32, padding: '0 32px', maxWidth: '1280px', margin: '0 auto', width: '100%', alignItems: 'flex-start' }} id="user-account-manager">
        <FadeIn style={{ width: '250px', flexShrink: 0 }}>
          {renderSidebar()}
        </FadeIn>
        
        <FadeIn style={{ flex: 1, display: 'flex' }}>
          <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial="hidden"
            animate="visible"
            exit="hidden"
            variants={{
              hidden: { opacity: 0, y: 10 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.15 } }
            }}
            style={{ flex: 1, display: 'flex' }}
          >
            {activeTab === 'profile' && renderProfile()}
            {activeTab === 'licenses' && renderLicenses()}
            {activeTab === 'settings' && renderSettings()}
            {activeTab === 'billing' && renderBilling()}
          </motion.div>
        </AnimatePresence>
        </FadeIn>
      </StaggerContainer>
    </div>
  );
}
