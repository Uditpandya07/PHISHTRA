import { useState, useEffect } from 'react';
import { 
  Key, Shield, ShieldCheck, Globe, Check, Copy, LogOut, User, Settings as SettingsIcon, CreditCard, Lock, Bell, Trash2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { motion, AnimatePresence } from 'framer-motion';
import BentoCard from '../components/BentoCard';
import StaggerContainer from '../components/animations/StaggerContainer';
import FadeIn from '../components/animations/FadeIn';
import SEO from '../components/SEO';
import CaptchaField from '../components/CaptchaField';
import CustomSelect from '../components/CustomSelect';

interface ActiveLicense {
  license_key: string;
  product_tier: 'browser' | 'android' | 'desktop';
  plan_tier?: 'developer_trial' | 'pro_shield' | 'enterprise_fleet' | string;
  max_devices?: number;
  active_devices?: number;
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
  const [fullName, setFullName] = useState(localStorage.getItem('fullName') || '');
  const [phone, setPhone] = useState(localStorage.getItem('phone') || '');
  const [organization, setOrganization] = useState('');
  const [country, setCountry] = useState('India');
  const [timezone] = useState(localStorage.getItem('timezone') || 'UTC (Coordinated Universal Time)');
  const [isSaving, setIsSaving] = useState(false);

  // Change Password State
  const [showChangePw, setShowChangePw] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [pwFeedback, setPwFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Delete Account State
  const [showDeleteZone, setShowDeleteZone] = useState(false);
  const [delPassword, setDelPassword] = useState('');
  const [delOtp, setDelOtp] = useState('');
  const [delConfirmText, setDelConfirmText] = useState('');
  const [delCaptchaId, setDelCaptchaId] = useState('');
  const [delCaptchaAnswer, setDelCaptchaAnswer] = useState('');
  const [delCaptchaRefresh, setDelCaptchaRefresh] = useState(0);
  const [delDevOtp, setDelDevOtp] = useState<string | null>(null);
  const [delFeedback, setDelFeedback] = useState<string | null>(null);

  const handlePhoneChange = (val: string) => {
    const digitsOnly = val.replace(/\D/g, '');
    if (digitsOnly.length <= 10) {
      setPhone(digitsOnly);
    }
  };
  
  // License State
  const [licenses, setLicenses] = useState<ActiveLicense[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [expandedLicense, setExpandedLicense] = useState<string | null>(null);
  
  // Settings State
  const [notifications, setNotifications] = useState(true);
  const [twoFactor, setTwoFactor] = useState(false);
  const [customRules, setCustomRules] = useState<any[]>([]);
  const [newRuleDomain, setNewRuleDomain] = useState('');
  const [newRuleAction, setNewRuleAction] = useState<'allow' | 'block'>('allow');

  const getUsername = (email: string) => email.trim().toLowerCase();

  const loadProfileData = async (email: string) => {
    try {
      const profile = await api.getUserProfile(getUsername(email));
      setUserEmail(profile.email);
      if (profile.full_name) setFullName(profile.full_name);
      if (profile.phone) setPhone(profile.phone);
      if (profile.organization) setOrganization(profile.organization);
      if (profile.country) setCountry(profile.country);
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

  const handleSaveProfile = async () => {
    if (phone && phone.length < 7) {
      alert('Error: Please enter a valid phone number.');
      return;
    }
    setIsSaving(true);
    try {
      const updated = await api.updateUserProfile(getUsername(userEmail), {
        full_name: fullName,
        phone,
        organization,
        country,
      });
      localStorage.setItem('fullName', updated.full_name || fullName);
      localStorage.setItem('phone', updated.phone || phone);
      localStorage.setItem('timezone', timezone);
      alert('Profile saved to database!');
    } catch (err: any) {
      alert(err.message || 'Failed to update profile.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwFeedback(null);
    if (newPw !== confirmNewPw) {
      setPwFeedback({ type: 'err', text: 'New passwords do not match.' });
      return;
    }
    try {
      const res = await api.changePassword({
        current_password: currentPw,
        new_password: newPw,
        confirm_password: confirmNewPw,
      });
      setPwFeedback({ type: 'ok', text: res.message });
      setCurrentPw('');
      setNewPw('');
      setConfirmNewPw('');
    } catch (err: any) {
      setPwFeedback({ type: 'err', text: err.message || 'Failed to change password.' });
    }
  };

  const handleSendDeleteOtp = async () => {
    setDelFeedback(null);
    setDelDevOtp(null);
    if (!delCaptchaAnswer.trim()) {
      setDelFeedback('Please enter the security CAPTCHA first.');
      return;
    }
    try {
      const res = await api.sendOtp({
        email: userEmail,
        purpose: 'delete_account',
        captcha_id: delCaptchaId,
        captcha_answer: delCaptchaAnswer.trim(),
      });
      setDelDevOtp(res.dev_otp_preview || null);
      setDelFeedback(res.message);
      setDelCaptchaRefresh((c) => c + 1);
    } catch (err: any) {
      setDelFeedback(err.message || 'Failed to send deletion OTP.');
      setDelCaptchaRefresh((c) => c + 1);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDelFeedback(null);
    try {
      await api.deleteAccount({
        password: delPassword,
        otp_code: delOtp.trim(),
        confirmation_text: delConfirmText.trim(),
      });
      localStorage.removeItem('isLoggedIn');
      localStorage.removeItem('userEmail');
      localStorage.removeItem('token');
      localStorage.removeItem('fullName');
      window.dispatchEvent(new Event('auth-change'));
      navigate('/login');
    } catch (err: any) {
      setDelFeedback(err.message || 'Failed to delete account.');
    }
  };

  const handleLogout = () => {
    const base = (import.meta as any).env?.VITE_API_URL || 'http://127.0.0.1:8081';
    fetch(`${base}/api/v1/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('token');
    window.dispatchEvent(new Event('auth-change'));
    navigate('/login');
  };

  const handleCopy = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const renderSidebar = () => (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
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
            <input type="email" className="input-minimalist" value={userEmail} disabled style={{ marginTop: 6, opacity: 0.6 }} />
          </div>
          <div>
            <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>Phone Number</label>
            <input type="text" className="input-minimalist" placeholder="10-digit number" value={phone} onChange={(e) => handlePhoneChange(e.target.value)} style={{ marginTop: 6 }} />
            {phone && phone.replace(/\D/g, '').length < 10 && (
              <span style={{ display: 'block', fontSize: '9px', color: 'var(--error)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                MUST BE EXACTLY 10 DIGITS
              </span>
            )}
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
          <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', background: 'var(--bg-sidebar)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '10px' }}>
                  <th style={{ padding: '12px 14px' }}>LICENSE KEY</th>
                  <th style={{ padding: '12px 14px' }}>TIER</th>
                  <th style={{ padding: '12px 14px' }}>STATUS</th>
                  <th style={{ padding: '12px 14px' }}>DEVICE</th>
                  <th style={{ padding: '12px 14px' }}>DAYS LEFT</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>DETAILS</th>
                </tr>
              </thead>
              <tbody>
                {licenses.map(lic => {
                  const isRevoked = lic.status === 'revoked';
                  const isExpanded = expandedLicense === lic.license_key;
                  return (
                    <>
                      <tr
                        key={lic.license_key}
                        onClick={() => setExpandedLicense(isExpanded ? null : lic.license_key)}
                        style={{
                          borderBottom: '1px solid var(--border-color)',
                          cursor: 'pointer',
                          background: isExpanded ? 'rgba(0, 225, 255, 0.05)' : 'transparent',
                        }}
                      >
                        <td style={{ padding: '12px 14px', color: 'var(--primary)', fontWeight: 600 }}>
                          {lic.license_key.slice(0, 14)}...
                        </td>
                        <td style={{ padding: '12px 14px', textTransform: 'uppercase' }}>
                          {lic.product_tier}
                          {lic.plan_tier ? (
                            <span style={{ display: 'block', fontSize: '9px', color: 'var(--primary)', marginTop: 2 }}>
                              {lic.plan_tier.replace(/_/g, ' ')} ({lic.active_devices ?? (lic.device_name ? 1 : 0)}/{lic.max_devices ?? 1})
                            </span>
                          ) : null}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <span className={`badge-glowing ${lic.status === 'active' ? 'success' : 'error'}`} style={{ fontSize: '9px', padding: '2px 6px' }}>
                            {lic.status.toUpperCase()}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', color: 'var(--text-secondary)' }}>
                          {lic.device_name ? lic.device_name.toUpperCase() : 'UNBOUND'}
                        </td>
                        <td style={{ padding: '12px 14px' }}>{lic.days_remaining} D</td>
                        <td style={{ padding: '12px 14px', textAlign: 'right', color: 'var(--primary)', fontSize: '11px' }}>
                          {isExpanded ? 'HIDE ▲' : 'VIEW ▼'}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${lic.license_key}-details`} style={{ borderBottom: '1px solid var(--border-color)', background: 'rgba(0, 0, 0, 0.15)' }}>
                          <td colSpan={6} style={{ padding: '18px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: isRevoked ? 'var(--error)' : 'var(--success)', fontWeight: 800, fontSize: '11px' }}>
                                  <ShieldCheck size={16} /> {isRevoked ? 'LICENSE REVOKED BY ADMIN' : 'ACTIVE_PROTECTION'}
                                </div>
                              </div>

                              {isRevoked && (
                                <div style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                                  <div style={{ fontSize: '13px', color: '#fca5a5', lineHeight: 1.5, fontFamily: 'var(--font-sans)' }}>
                                    This license was revoked by an administrator. Review our Terms &amp; Conditions, contact support, or renew your plan.
                                  </div>
                                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                    <a href="/terms" style={{ padding: '6px 14px', borderRadius: '9999px', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: '12px', textDecoration: 'none' }}>Terms &amp; Conditions</a>
                                    <button
                                      type="button"
                                      onClick={() => window.dispatchEvent(new CustomEvent('open-contact-modal', { detail: { category: 'license_revoked', subject: `License Revoked Appeal (${lic.license_key})` } }))}
                                      style={{ padding: '6px 14px', borderRadius: '9999px', background: 'rgba(255,255,255,0.08)', border: 'none', color: '#fff', fontSize: '12px', cursor: 'pointer' }}
                                    >
                                      Contact Support
                                    </button>
                                    <a href="/pricing" style={{ padding: '6px 14px', borderRadius: '9999px', background: '#ffffff', color: '#000', fontSize: '12px', fontWeight: 600, textDecoration: 'none' }}>Renew License</a>
                                  </div>
                                </div>
                              )}

                              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <code style={{ fontSize: '12px', background: 'transparent', padding: '10px', border: '1px solid var(--border-color)', flex: 1, color: 'var(--primary)' }}>{lic.license_key}</code>
                                <button onClick={() => handleCopy(lic.license_key)} className="btn-cyber" style={{ padding: '10px' }}>
                                  {copied === lic.license_key ? <Check size={14} /> : <Copy size={14} />}
                                </button>
                              </div>

                              {lic.status === 'active' && (lic.device_name || (lic as any).device_fingerprint_hash) && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-color)' }}>
                                  <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}>
                                    Reinstalled browser or switched device? ({Math.max(0, (lic.regeneration_limit ?? 3) - (lic.regeneration_count ?? 0))} of {lic.regeneration_limit ?? 3} transfers left)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!confirm('Unbind your current device so you can activate this license on a new browser or device?')) return;
                                      try {
                                        const res = await api.selfUnbindDevice(lic.license_key);
                                        alert(res.message);
                                        loadLicenses(userEmail);
                                      } catch (err: any) {
                                        alert(err?.message || 'Unable to reset device binding.');
                                      }
                                    }}
                                    className="btn-secondary"
                                    style={{ fontSize: '11.5px', padding: '6px 14px', borderRadius: '9999px', cursor: 'pointer' }}
                                  >
                                    Reset / Transfer Device
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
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
          
          <div style={{ background: 'var(--bg-sidebar)', padding: 20, border: '1px solid var(--border-color)', marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h4 style={{ margin: '0 0 4px', fontSize: '13px', fontFamily: 'var(--font-heading)' }}>Change Password</h4>
                <p style={{ margin: 0, fontSize: '11.5px', color: 'var(--text-secondary)' }}>Update your account password with PBKDF2-HMAC-SHA256 encryption.</p>
              </div>
              <button type="button" onClick={() => setShowChangePw((s) => !s)} className="btn-secondary" style={{ fontSize: '12px', padding: '7px 16px' }}>
                {showChangePw ? 'Close' : 'Update Password'}
              </button>
            </div>

            {showChangePw && (
              <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-color)' }}>
                <input
                  type="password"
                  placeholder="Current password"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  className="input-minimalist"
                  required
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <input
                    type="password"
                    placeholder="New password (8+ chars, strong)"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="input-minimalist"
                    required
                  />
                  <input
                    type="password"
                    placeholder="Confirm new password"
                    value={confirmNewPw}
                    onChange={(e) => setConfirmNewPw(e.target.value)}
                    className="input-minimalist"
                    required
                  />
                </div>
                {pwFeedback && (
                  <span style={{ fontSize: '12px', color: pwFeedback.type === 'ok' ? '#00e1ff' : 'var(--error)' }}>
                    {pwFeedback.text}
                  </span>
                )}
                <div>
                  <button type="submit" className="btn-cyber" style={{ fontSize: '12px', padding: '8px 18px' }}>
                    Save New Password
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Delete Account Danger Zone */}
          <div style={{ background: 'rgba(226, 59, 74, 0.06)', padding: 20, border: '1px solid rgba(226, 59, 74, 0.3)', borderRadius: 12, marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h4 style={{ margin: '0 0 4px', fontSize: '13.5px', fontFamily: 'var(--font-heading)', color: '#ff5c6a', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Trash2 size={14} /> Delete Account
                </h4>
                <p style={{ margin: 0, fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                  Permanently remove your Phishtra account, custom rules, and verification records.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteZone((s) => !s)}
                style={{
                  background: 'rgba(226, 59, 74, 0.16)',
                  color: '#ff5c6a',
                  border: '1px solid rgba(226, 59, 74, 0.4)',
                  borderRadius: '9999px',
                  padding: '7px 16px',
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                {showDeleteZone ? 'Cancel' : 'Delete Account'}
              </button>
            </div>

            {showDeleteZone && (
              <form onSubmit={handleDeleteAccount} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16, paddingTop: 16, borderTop: '1px solid rgba(226, 59, 74, 0.25)' }}>
                <input
                  type="password"
                  placeholder="Enter your current password"
                  value={delPassword}
                  onChange={(e) => setDelPassword(e.target.value)}
                  className="input-minimalist"
                  required
                />

                <CaptchaField
                  value={delCaptchaAnswer}
                  onChange={setDelCaptchaAnswer}
                  onChallengeLoaded={setDelCaptchaId}
                  refreshSignal={delCaptchaRefresh}
                />

                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="6-digit Email OTP"
                    value={delOtp}
                    onChange={(e) => setDelOtp(e.target.value.replace(/\D/g, ''))}
                    className="input-minimalist"
                    style={{ flex: 1 }}
                    required
                  />
                  <button type="button" onClick={handleSendDeleteOtp} className="btn-secondary" style={{ fontSize: '12px', padding: '10px 16px' }}>
                    Send Delete OTP
                  </button>
                </div>

                {delDevOtp && (
                  <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: '#00e1ff' }}>
                    Local Dev Delete OTP: <strong>{delDevOtp}</strong>
                  </span>
                )}

                <input
                  type="text"
                  placeholder='Type "DELETE" to permanently erase your account'
                  value={delConfirmText}
                  onChange={(e) => setDelConfirmText(e.target.value)}
                  className="input-minimalist"
                  required
                />

                {delFeedback && <span style={{ fontSize: '12px', color: '#ff5c6a' }}>{delFeedback}</span>}

                <div>
                  <button
                    type="submit"
                    style={{
                      background: '#e23b4a',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '9999px',
                      padding: '10px 22px',
                      fontSize: '13px',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    Permanently Delete Account
                  </button>
                </div>
              </form>
            )}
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
            
            <form onSubmit={handleAddRule} style={{ display: 'flex', gap: 12, marginBottom: 20, alignItems: 'flex-start' }}>
              <div style={{ width: 140 }}>
                <CustomSelect
                  value={newRuleAction}
                  onChange={e => setNewRuleAction(e.target.value as 'allow' | 'block')}
                  options={[
                    { value: 'allow', label: 'ALLOW_RULE' },
                    { value: 'block', label: 'BLOCK_RULE' },
                  ]}
                  style={{ height: '40px', fontSize: '12px' }}
                />
              </div>
              <input 
                type="text" 
                placeholder="e.g., bank-auth-portal.com" 
                value={newRuleDomain}
                onChange={e => setNewRuleDomain(e.target.value)}
                className="input-minimalist"
                style={{ flex: 1, fontSize: '12px', height: '40px' }}
                required
              />
              <button type="submit" className="btn-cyber" style={{ fontSize: '11px', height: '40px' }}>ADD_RULE</button>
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
          <button
            type="button"
            className="btn-cyber"
            style={{ fontSize: '11px' }}
            onClick={async () => {
              try {
                const origin = window.location.origin;
                const res = await api.createCheckoutSession({
                  plan_tier: 'pro_shield',
                  billing_cycle: 'annual',
                  success_url: `${origin}/#/portal`,
                  cancel_url: `${origin}/#/pricing`,
                });
                if (res.checkout_url) window.location.href = res.checkout_url;
              } catch (err: any) {
                alert(err?.message || 'Online checkout is unavailable. Please contact support.');
              }
            }}
          >
            UPGRADE TO PRO SHIELD
          </button>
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
    <div style={{ minHeight: 'calc(100vh - 80px)', paddingTop: '60px', paddingBottom: '120px', position: 'relative', overflowX: 'hidden' }}>
      <SEO title="User Portal - Phishtra" description="Manage your Phishtra account and settings." />

      <StaggerContainer style={{ position: 'relative', zIndex: 10, display: 'flex', gap: 32, padding: '0 32px', maxWidth: '1280px', margin: '0 auto', width: '100%', alignItems: 'flex-start' }} id="user-account-manager">
        <FadeIn style={{ width: '250px', flexShrink: 0 }}>
          {renderSidebar()}
        </FadeIn>
        
        <FadeIn style={{ flex: 1, minWidth: 0, width: '100%', display: 'flex' }}>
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
            style={{ flex: 1, minWidth: 0, width: '100%', display: 'flex' }}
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
