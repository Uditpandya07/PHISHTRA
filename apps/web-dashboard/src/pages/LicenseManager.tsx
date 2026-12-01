import { useState, useMemo, useEffect } from 'react';
import {
  Plus, Search, Check, Copy, X, ShieldAlert,
  RefreshCw, Pause, Play, Eye, CalendarPlus, CreditCard, User as UserIcon,
} from 'lucide-react';
import { api } from '../api';
import CustomSelect from '../components/CustomSelect';

interface LicenseRecord {
  license_key: string;
  product_tier: 'browser' | 'android' | 'desktop' | 'ios';
  status: 'active' | 'paused' | 'expired' | 'revoked' | 'regenerated';
  device_fingerprint_hash: string | null;
  device_name: string | null;
  username: string | null;
  user_email: string | null;
  user_full_name: string | null;
  user_organization: string | null;
  user_country: string | null;
  payment_txn_id: string | null;
  trial_ip_address: string | null;
  activation_date: string | null;
  expiry_date: string | null;
  days_remaining: number;
  regeneration_count: number;
  regeneration_limit: number;
  notes: string | null;
  created_at: string;
}

export default function LicenseManager() {
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Inspect Details Modal
  const [selectedLicense, setSelectedLicense] = useState<LicenseRecord | null>(null);

  // Generate License Modal
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardTier, setWizardTier] = useState<'browser' | 'android' | 'desktop'>('browser');
  const [wizardPaymentId, setWizardPaymentId] = useState('');
  const [wizardNotes, setWizardNotes] = useState('');
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);

  const loadLicenses = async () => {
    setLoading(true);
    try {
      const data = await api.listLicenses(statusFilter === 'all' ? undefined : statusFilter);
      setLicenses(data || []);
    } catch (err) {
      console.error('Failed to load licenses:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLicenses();
  }, [statusFilter]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleCopyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handlePause = async (lic: LicenseRecord) => {
    const reason = prompt('Optional reason for pausing this subscription:', 'Temporary admin hold');
    if (reason === null) return;
    try {
      const res = await api.pauseLicense(lic.license_key, reason || undefined);
      showToast(res.message);
      loadLicenses();
    } catch (err: any) {
      showToast(err?.message || 'Failed to pause license.');
    }
  };

  const handleResume = async (lic: LicenseRecord) => {
    try {
      const res = await api.resumeLicense(lic.license_key);
      showToast(res.message);
      loadLicenses();
    } catch (err: any) {
      showToast(err?.message || 'Failed to resume license.');
    }
  };

  const handleExtend = async (lic: LicenseRecord, days: number) => {
    try {
      const res = await api.extendLicense(lic.license_key, days);
      showToast(res.message);
      loadLicenses();
    } catch (err: any) {
      showToast(err?.message || 'Failed to extend license.');
    }
  };

  const handleUnbind = async (lic: LicenseRecord) => {
    if (!confirm('Reset device binding so the user can activate on a new device?')) return;
    try {
      const res = await api.unbindDevice(lic.license_key, 'Admin manual override');
      showToast(res.message);
      loadLicenses();
    } catch (err: any) {
      showToast(err?.message || 'Failed to unbind device.');
    }
  };

  const handleRevoke = async (lic: LicenseRecord) => {
    if (!confirm('Permanently revoke this license? The user device will lock immediately.')) return;
    try {
      const res = await api.revokeLicense(lic.license_key, 'Revoked by administrator');
      showToast(res.message);
      loadLicenses();
    } catch (err: any) {
      showToast(err?.message || 'Failed to revoke license.');
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.generateLicense({
        product_tier: wizardTier,
        payment_txn_id: wizardPaymentId.trim() || undefined,
        notes: wizardNotes.trim() || undefined,
      });
      setGeneratedKey(res.license_key);
      loadLicenses();
    } catch (err: any) {
      showToast(err?.message || 'Failed to generate license.');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return licenses.filter((l) => {
      const matchesTier = tierFilter === 'all' || l.product_tier === tierFilter;
      if (!matchesTier) return false;
      if (!q) return true;
      return (
        l.license_key.toLowerCase().includes(q) ||
        (l.username || '').toLowerCase().includes(q) ||
        (l.user_email || '').toLowerCase().includes(q) ||
        (l.user_full_name || '').toLowerCase().includes(q) ||
        (l.payment_txn_id || '').toLowerCase().includes(q) ||
        (l.device_name || '').toLowerCase().includes(q) ||
        (l.notes || '').toLowerCase().includes(q)
      );
    });
  }, [licenses, search, tierFilter]);

  const statusBadge = (status: LicenseRecord['status']) => {
    const cfg = {
      active: { color: 'var(--success)', bg: 'var(--success-glow)' },
      paused: { color: 'var(--warning)', bg: 'var(--warning-glow)' },
      revoked: { color: 'var(--error)', bg: 'var(--error-glow)' },
      expired: { color: 'var(--text-muted)', bg: 'var(--bg-elevated)' },
      regenerated: { color: 'var(--text-muted)', bg: 'var(--bg-elevated)' },
    }[status] || { color: 'var(--text-muted)', bg: 'var(--bg-elevated)' };

    return (
      <span
        style={{
          display: 'inline-block',
          padding: '3px 9px',
          borderRadius: '9999px',
          fontSize: '11px',
          fontWeight: 600,
          fontFamily: 'var(--font-mono)',
          textTransform: 'uppercase',
          color: cfg.color,
          background: cfg.bg,
        }}
      >
        {status}
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, maxWidth: 1380, margin: '0 auto', paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)', letterSpacing: '0.08em' }}>
            CRYPTOGRAPHIC KEY &amp; SUBSCRIPTION CONTROL
          </span>
          <h1 style={{ margin: '6px 0 0', fontSize: '30px', fontWeight: 700, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)' }}>
            License Management
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={loadLicenses}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '10px 16px', borderRadius: '9999px',
              background: 'var(--bg-surface)', border: '1px solid var(--border-color)',
              color: 'var(--text-primary)', fontSize: '13px', fontWeight: 500, cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => { setGeneratedKey(null); setWizardOpen(true); }}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '10px 18px', borderRadius: '9999px',
              background: 'var(--primary)', border: 'none',
              color: 'var(--text-inverse)', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            <Plus size={15} /> Issue License Key
          </button>
        </div>
      </div>

      {feedback && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            background: 'var(--success-glow)',
            border: '1px solid var(--success)',
            color: 'var(--success)',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          {feedback}
        </div>
      )}

      {/* Search & Filters */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          padding: '14px 16px',
        }}
      >
        <div style={{ flex: '1 1 280px', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-elevated)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0 12px', height: 40 }}>
          <Search size={15} color="var(--text-muted)" />
          <input
            type="text"
            placeholder="Search by key, email, full name, payment ID, or device..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%', border: 'none', outline: 'none', background: 'transparent',
              color: 'var(--text-primary)', fontSize: '13px',
            }}
          />
        </div>

        <div style={{ width: 170 }}>
          <CustomSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'active', label: 'Active' },
              { value: 'paused', label: 'Paused' },
              { value: 'revoked', label: 'Revoked' },
              { value: 'expired', label: 'Expired' },
            ]}
          />
        </div>

        <div style={{ width: 170 }}>
          <CustomSelect
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Tiers' },
              { value: 'browser', label: 'Browser Extension' },
              { value: 'android', label: 'Android' },
              { value: 'desktop', label: 'Desktop' },
            ]}
          />
        </div>
      </div>

      {/* Tabular License Directory */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          overflowX: 'auto',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: 980 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-elevated)', fontSize: '11.5px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              <th style={{ padding: '14px 16px' }}>License Key / Tier</th>
              <th style={{ padding: '14px 16px' }}>Registered User</th>
              <th style={{ padding: '14px 16px' }}>Status &amp; Term</th>
              <th style={{ padding: '14px 16px' }}>Device</th>
              <th style={{ padding: '14px 16px' }}>Payment / Origin</th>
              <th style={{ padding: '14px 16px', textAlign: 'right' }}>Admin Controls</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13.5px' }}>
                  Loading license directory...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13.5px' }}>
                  No licenses match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((lic) => (
                <tr key={lic.license_key} style={{ borderBottom: '1px solid var(--border-color)', fontSize: '13px', color: 'var(--text-primary)' }}>
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <code style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-primary)' }}>
                        {lic.license_key.slice(0, 14)}...
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopyKey(lic.license_key)}
                        title="Copy full license key"
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2 }}
                      >
                        {copiedKey === lic.license_key ? <Check size={13} color="var(--success)" /> : <Copy size={13} />}
                      </button>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: 3, textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>
                      {lic.product_tier}
                    </div>
                  </td>

                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {lic.user_full_name || lic.username || 'Unassigned'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {lic.user_email || '—'}
                    </div>
                    {lic.trial_ip_address && (
                      <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                        Trial IP: {lic.trial_ip_address}
                      </div>
                    )}
                  </td>

                  <td style={{ padding: '14px 16px' }}>
                    {statusBadge(lic.status)}
                    <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: 4 }}>
                      {lic.expiry_date
                        ? `${lic.days_remaining}d left (${new Date(lic.expiry_date).toLocaleDateString()})`
                        : 'Starts on activation'}
                    </div>
                  </td>

                  <td style={{ padding: '14px 16px', color: 'var(--text-secondary)', fontSize: '12.5px' }}>
                    {lic.device_name || (lic.device_fingerprint_hash ? 'Bound Device' : 'Unbound')}
                  </td>

                  <td style={{ padding: '14px 16px', fontSize: '12px' }}>
                    {lic.payment_txn_id ? (
                      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>{lic.payment_txn_id}</span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>
                        {lic.notes?.includes('trial') ? '7-Day Dev Trial' : 'Admin / Manual'}
                      </span>
                    )}
                  </td>

                  <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedLicense(lic)}
                        title="View full user & payment details"
                        style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--bg-elevated)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <Eye size={12} /> Details
                      </button>

                      {lic.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handlePause(lic)}
                          title="Temporarily pause subscription"
                          style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--warning-glow)', border: '1px solid var(--warning)', color: 'var(--warning)', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <Pause size={12} /> Pause
                        </button>
                      )}

                      {lic.status === 'paused' && (
                        <button
                          type="button"
                          onClick={() => handleResume(lic)}
                          title="Resume subscription"
                          style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--success-glow)', border: '1px solid var(--success)', color: 'var(--success)', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <Play size={12} /> Resume
                        </button>
                      )}

                      {lic.status !== 'revoked' && (
                        <button
                          type="button"
                          onClick={() => handleExtend(lic, 30)}
                          title="Extend by +30 days"
                          style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--bg-elevated)', border: '1px solid var(--border-color)', color: 'var(--primary)', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <CalendarPlus size={12} /> +30d
                        </button>
                      )}

                      {lic.device_fingerprint_hash && lic.status !== 'revoked' && (
                        <button
                          type="button"
                          onClick={() => handleUnbind(lic)}
                          style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--bg-elevated)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontSize: '11.5px', cursor: 'pointer' }}
                        >
                          Unbind
                        </button>
                      )}

                      {lic.status !== 'revoked' && (
                        <button
                          type="button"
                          onClick={() => handleRevoke(lic)}
                          style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--error-glow)', border: '1px solid var(--error)', color: 'var(--error)', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <ShieldAlert size={12} /> Revoke
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect User & Payment Details Modal */}
      {selectedLicense && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed', inset: 0, zIndex: 10060,
            background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(10px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          }}
        >
          <div onClick={() => setSelectedLicense(null)} style={{ position: 'absolute', inset: 0 }} />
          <div
            style={{
              position: 'relative', zIndex: 1, width: '100%', maxWidth: 580,
              background: 'var(--bg-surface)', border: '1px solid var(--border-color)',
              borderRadius: '20px', padding: '26px', display: 'flex', flexDirection: 'column', gap: 16,
              maxHeight: '90vh', overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '19px', color: 'var(--text-primary)' }}>License &amp; Subscriber Details</h2>
              <button type="button" onClick={() => setSelectedLicense(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '13px' }}>
              <div style={{ background: 'var(--bg-elevated)', padding: 14, borderRadius: 12, border: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--primary)', fontWeight: 600, marginBottom: 8 }}>
                  <UserIcon size={14} /> User Profile
                </div>
                <div><strong>Name:</strong> {selectedLicense.user_full_name || '—'}</div>
                <div><strong>Email:</strong> {selectedLicense.user_email || selectedLicense.username || '—'}</div>
                <div><strong>Org:</strong> {selectedLicense.user_organization || '—'}</div>
                <div><strong>Country:</strong> {selectedLicense.user_country || '—'}</div>
                <div><strong>Trial IP:</strong> {selectedLicense.trial_ip_address || '—'}</div>
              </div>

              <div style={{ background: 'var(--bg-elevated)', padding: 14, borderRadius: 12, border: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--success)', fontWeight: 600, marginBottom: 8 }}>
                  <CreditCard size={14} /> Payment &amp; Lifecycle
                </div>
                <div><strong>Tier:</strong> {selectedLicense.product_tier}</div>
                <div><strong>Status:</strong> {selectedLicense.status}</div>
                <div><strong>Payment Txn:</strong> {selectedLicense.payment_txn_id || 'Trial / Manual'}</div>
                <div><strong>Created:</strong> {new Date(selectedLicense.created_at).toLocaleString()}</div>
                <div><strong>Expires:</strong> {selectedLicense.expiry_date ? new Date(selectedLicense.expiry_date).toLocaleString() : 'On first activation'}</div>
              </div>
            </div>

            <div style={{ background: 'var(--bg-elevated)', padding: 14, borderRadius: 12, border: '1px solid var(--border-color)', fontSize: '12.5px' }}>
              <div><strong>Full License Key:</strong> <code style={{ fontFamily: 'var(--font-mono)' }}>{selectedLicense.license_key}</code></div>
              <div style={{ marginTop: 6 }}><strong>Device Fingerprint Hash:</strong> <code style={{ fontFamily: 'var(--font-mono)' }}>{selectedLicense.device_fingerprint_hash || 'Not bound yet'}</code></div>
              <div style={{ marginTop: 6 }}><strong>Notes:</strong> {selectedLicense.notes || 'None'}</div>
            </div>
          </div>
        </div>
      )}

      {/* Issue New License Modal */}
      {wizardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed', inset: 0, zIndex: 10060,
            background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(10px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          }}
        >
          <div onClick={() => setWizardOpen(false)} style={{ position: 'absolute', inset: 0 }} />
          <div
            style={{
              position: 'relative', zIndex: 1, width: '100%', maxWidth: 460,
              background: 'var(--bg-surface)', border: '1px solid var(--border-color)',
              borderRadius: '20px', padding: '26px', display: 'flex', flexDirection: 'column', gap: 16,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '19px', color: 'var(--text-primary)' }}>Issue New License Key</h2>
              <button type="button" onClick={() => setWizardOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            {generatedKey ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ padding: 14, borderRadius: 12, background: 'var(--success-glow)', border: '1px solid var(--success)', color: 'var(--success)', fontSize: '13px' }}>
                  <strong>Generated Key:</strong><br />
                  <code style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{generatedKey}</code>
                </div>
                <button
                  type="button"
                  onClick={() => { handleCopyKey(generatedKey); setWizardOpen(false); }}
                  style={{ height: 42, borderRadius: '9999px', background: 'var(--primary)', color: 'var(--text-inverse)', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                >
                  Copy Key &amp; Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleGenerate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Product Tier</label>
                <CustomSelect
                  value={wizardTier}
                  onChange={(e) => setWizardTier(e.target.value as any)}
                  options={[
                    { value: 'browser', label: 'Browser Extension' },
                    { value: 'android', label: 'Android Companion' },
                    { value: 'desktop', label: 'Desktop' },
                  ]}
                />
                <input
                  type="text"
                  placeholder="Payment Transaction ID (optional)"
                  value={wizardPaymentId}
                  onChange={(e) => setWizardPaymentId(e.target.value)}
                  style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-elevated)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '13px' }}
                />
                <textarea
                  placeholder="Admin Notes / Recipient Email (optional)"
                  rows={3}
                  value={wizardNotes}
                  onChange={(e) => setWizardNotes(e.target.value)}
                  style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-elevated)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '13px' }}
                />
                <button
                  type="submit"
                  style={{ height: 42, borderRadius: '9999px', background: 'var(--primary)', color: 'var(--text-inverse)', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                >
                  Generate Cryptographic Key
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
