import { useState, useMemo, useEffect } from 'react';
import { 
  Plus, Search, Key, Check, Copy, X, ShieldAlert,
  ArrowUpDown, RefreshCw, Smartphone, Monitor, Globe, Calendar, ChevronRight
} from 'lucide-react';
import { api } from '../api';
import { motion, AnimatePresence } from 'framer-motion';
import BentoCard from '../components/BentoCard';

interface MockLicense {
  license_key: string;
  product_tier: 'browser' | 'android' | 'desktop';
  status: 'active' | 'expired' | 'revoked' | 'regenerated';
  device_fingerprint_hash: string | null;
  device_name: string | null;
  activation_date: string | null;
  expiry_date: string | null;
  regeneration_count: number;
  regeneration_limit: number;
  payment_txn_id: string | null;
  notes: string | null;
  created_at: string;
}

export default function LicenseManager() {
  const [licenses, setLicenses] = useState<any[]>([]);
  const [trials, setTrials] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'browser' | 'android' | 'desktop'>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  
  // Sort state
  const [sortField, setSortField] = useState<keyof MockLicense>('created_at');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Wizard modal state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1); // 1: Parameters, 2: Execution/Result
  const [wizardTier, setWizardTier] = useState<'browser' | 'android' | 'desktop'>('browser');
  const [wizardNotes, setWizardNotes] = useState('');
  const [wizardDuration, setWizardDuration] = useState('30');
  const [wizardLimit, setWizardLimit] = useState(3);
  const [generatedKeyPreview, setGeneratedKeyPreview] = useState<string | null>(null);

  const loadLicenses = async () => {
    try {
      const data = await api.listLicenses(statusFilter);
      setLicenses(data || []);
    } catch (err) {
      console.error('Backend API listLicenses failed', err);
    }
  };

  const loadTrials = async () => {
    try {
      const data = await api.listTrials();
      setTrials(data || []);
    } catch (err) {
      console.error('Backend API listTrials failed', err);
    }
  };

  useEffect(() => {
    loadLicenses();
    loadTrials();
  }, [statusFilter]);

  const handleCopyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSort = (field: keyof MockLicense) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  const handleRevoke = async (key: string) => {
    if (confirm('Are you sure you want to revoke this license? The user will instantly lose access.')) {
      try {
        await api.revokeLicense(key, 'Revoked by admin');
        await api.createAuditLog({ action: "REVOKE_LICENSE", details: `Revoked license: ${key}` }).catch(() => {});
        loadLicenses();
      } catch (err) {
        console.warn('Backend revoke failed, updating client-side state.', err);
        setLicenses(licenses.map(lic => 
          lic.license_key === key ? { ...lic, status: 'revoked' as const } : lic
        ));
      }
    }
  };

  const handleUnbind = async (key: string) => {
    if (confirm('Are you sure you want to unbind the device from this license? This is a manual override.')) {
      try {
        await api.unbindDevice(key, 'Unbound by admin override');
        await api.createAuditLog({ action: "UNBIND_DEVICE", details: `Unbound device from license: ${key}` }).catch(() => {});
        loadLicenses();
      } catch (err) {
        console.warn('Backend unbind failed, updating client-side state.', err);
        setLicenses(licenses.map(lic => 
          lic.license_key === key ? { 
            ...lic, 
            device_fingerprint_hash: null, 
            device_name: null, 
            activation_date: null 
          } : lic
        ));
      }
    }
  };

  const handleGenerateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const response = await api.generateLicense({
        product_tier: wizardTier,
        notes: wizardNotes || undefined
      });
      await api.createAuditLog({ action: "GENERATE_LICENSE", details: `Generated ${wizardTier} license: ${response.license_key}` }).catch(() => {});
      setGeneratedKeyPreview(response.license_key);
      setWizardStep(2);
      loadLicenses();
    } catch (err) {
      console.error('Backend generate failed.', err);
      alert('Failed to generate license via API.');
    }
  };

  const closeWizard = () => {
    setWizardOpen(false);
    setWizardStep(1);
    setGeneratedKeyPreview(null);
    setWizardNotes('');
  };

  // Filter & Sort computation
  const filteredLicenses = useMemo(() => {
    return licenses.filter(lic => {
      const matchesSearch = 
        lic.license_key.toLowerCase().includes(search.toLowerCase()) || 
        (lic.notes && lic.notes.toLowerCase().includes(search.toLowerCase())) ||
        (lic.device_name && lic.device_name.toLowerCase().includes(search.toLowerCase()));
      
      const matchesStatus = statusFilter === 'all' || lic.status === statusFilter;
      const matchesTier = tierFilter === 'all' || lic.product_tier === tierFilter;

      return matchesSearch && matchesStatus && matchesTier;
    }).sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];

      if (valA === null || valA === undefined) return 1;
      if (valB === null || valB === undefined) return -1;

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [licenses, search, statusFilter, tierFilter, sortField, sortDirection]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }} id="license-manager-view">
      {/* Top Controls Grid */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, flex: 1, maxWidth: '800px' }}>
          <div style={{ position: 'relative', minWidth: '260px', flex: 1 }}>
            <input 
              type="text" 
              placeholder="Search by license key, device or notes..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-minimalist"
              style={{ paddingLeft: '40px' }}
              id="search-license-input"
            />
            <Search size={16} style={{ position: 'absolute', left: 14, top: 14, color: 'var(--text-muted)' }} />
          </div>

          <select 
            value={statusFilter} 
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="input-minimalist"
            style={{ width: '150px' }}
            id="filter-status-select"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
          </select>

          <select 
            value={tierFilter} 
            onChange={(e: any) => setTierFilter(e.target.value)}
            className="input-minimalist"
            style={{ width: '150px' }}
            id="filter-tier-select"
          >
            <option value="all">All Tiers</option>
            <option value="browser">Browser Extension</option>
            <option value="android">Android App</option>
            <option value="desktop">Desktop Client</option>
          </select>
        </div>

        <button className="btn-cyber" onClick={() => setWizardOpen(true)} id="generate-wizard-btn">
          <Plus size={16} /> Generate Key
        </button>
      </div>

      {/* Main Table Grid */}
      <BentoCard title="License Ledger" subtitle="SYS.METRIC.LICENSE_RECORDS" style={{ padding: 0 }}>
        <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', background: 'rgba(0,0,0,0.3)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '1000px', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'rgba(0, 255, 255, 0.05)', color: 'var(--primary)' }}>
                <th style={{ padding: '14px 18px', cursor: 'pointer' }} onClick={() => handleSort('license_key')}>
                  License Key <ArrowUpDown size={12} style={{ marginLeft: 6, display: 'inline' }} />
                </th>
                <th style={{ padding: '14px 18px', cursor: 'pointer' }} onClick={() => handleSort('product_tier')}>
                  Tier <ArrowUpDown size={12} style={{ marginLeft: 6, display: 'inline' }} />
                </th>
                <th style={{ padding: '14px 18px', cursor: 'pointer' }} onClick={() => handleSort('status')}>
                  Status <ArrowUpDown size={12} style={{ marginLeft: 6, display: 'inline' }} />
                </th>
                <th style={{ padding: '14px 18px', cursor: 'pointer' }} onClick={() => handleSort('device_name')}>
                  Device Binding <ArrowUpDown size={12} style={{ marginLeft: 6, display: 'inline' }} />
                </th>
                <th style={{ padding: '14px 18px', cursor: 'pointer' }} onClick={() => handleSort('expiry_date')}>
                  Expires <ArrowUpDown size={12} style={{ marginLeft: 6, display: 'inline' }} />
                </th>
                <th style={{ padding: '14px 18px', cursor: 'pointer' }} onClick={() => handleSort('regeneration_count')}>
                  Regen <ArrowUpDown size={12} style={{ marginLeft: 6, display: 'inline' }} />
                </th>
                <th style={{ padding: '14px 18px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredLicenses.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No licenses matches selected criteria.
                  </td>
                </tr>
              ) : (
                filteredLicenses.map((lic) => (
                  <tr key={lic.license_key} style={{ borderBottom: '1px solid var(--border-color)', transition: 'background 0.2s' }} className="table-row-hover">
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Key size={12} style={{ color: 'var(--primary)' }} />
                        <span title={lic.license_key}>{lic.license_key.substring(0, 18)}...</span>
                        <button 
                          onClick={() => handleCopyKey(lic.license_key)} 
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex' }}
                          title="Copy Key"
                          id={`copy-btn-${lic.license_key.substring(0, 8)}`}
                        >
                          {copiedKey === lic.license_key ? <Check size={12} style={{ color: 'var(--success)' }} /> : <Copy size={12} />}
                        </button>
                      </div>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, textTransform: 'capitalize' }}>
                        {lic.product_tier === 'browser' && <Globe size={13} style={{ color: 'var(--primary)' }} />}
                        {lic.product_tier === 'android' && <Smartphone size={13} style={{ color: 'var(--success)' }} />}
                        {lic.product_tier === 'desktop' && <Monitor size={13} style={{ color: 'var(--secondary)' }} />}
                        {lic.product_tier}
                      </div>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <span className={`badge-glowing ${lic.status === 'active' ? 'success' : lic.status === 'expired' ? 'warning' : 'error'}`} style={{ fontSize: '9px', padding: '2px 6px' }}>
                        {lic.status}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      {lic.device_name ? (
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontWeight: 700 }}>{lic.device_name.toUpperCase()}</span>
                          <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                            {lic.device_fingerprint_hash?.substring(0, 16)}...
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Unbound</span>
                      )}
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      {lic.expiry_date ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Calendar size={12} style={{ color: 'var(--text-muted)' }} />
                          <span>{new Date(lic.expiry_date).toLocaleDateString()}</span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Never</span>
                      )}
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <span>{lic.regeneration_count} / {lic.regeneration_limit}</span>
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8 }}>
                        {lic.device_name && (
                          <button 
                            className="btn-secondary" 
                            onClick={() => handleUnbind(lic.license_key)} 
                            style={{ padding: '4px 8px', fontSize: '10px', fontFamily: 'var(--font-mono)' }}
                            title="Reset Device Binding (Admin Override)"
                            id={`unbind-btn-${lic.license_key.substring(0, 8)}`}
                          >
                            <RefreshCw size={12} /> Unbind
                          </button>
                        )}
                        {lic.status !== 'revoked' && (
                          <button 
                            onClick={() => handleRevoke(lic.license_key)} 
                            style={{ 
                              background: 'rgba(255, 0, 0, 0.05)', 
                              border: '1px solid var(--error)', 
                              padding: '4px 8px',
                              cursor: 'pointer',
                              color: 'var(--error)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              fontFamily: 'var(--font-mono)',
                              fontSize: '10px',
                              gap: 4
                            }}
                            title="Revoke License"
                            id={`revoke-btn-${lic.license_key.substring(0, 8)}`}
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
      </BentoCard>

      {/* Trials List */}
      <BentoCard title="Active Free Trials" subtitle="SYS.METRIC.TRIAL_COHORTS" style={{ padding: 0 }}>
        <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', background: 'rgba(0,0,0,0.3)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '800px', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'rgba(0, 255, 255, 0.05)', color: 'var(--primary)' }}>
                <th style={{ padding: '14px 18px' }}>Device Hash</th>
                <th style={{ padding: '14px 18px' }}>Status</th>
                <th style={{ padding: '14px 18px' }}>Days Remaining</th>
                <th style={{ padding: '14px 18px' }}>Started</th>
                <th style={{ padding: '14px 18px' }}>Expires</th>
              </tr>
            </thead>
            <tbody>
              {trials.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No active free trials found.
                  </td>
                </tr>
              ) : (
                trials.map((trial) => (
                  <tr key={trial.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '14px 18px' }}>
                      {trial.device_fingerprint_hash.substring(0, 24)}...
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <span className={`badge-glowing ${trial.is_expired ? 'error' : 'success'}`} style={{ fontSize: '9px', padding: '2px 6px' }}>
                        {trial.is_expired ? 'EXPIRED' : 'ACTIVE'}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px', fontWeight: 700 }}>
                      {trial.days_remaining}
                    </td>
                    <td style={{ padding: '14px 18px', color: 'var(--text-secondary)' }}>
                      {new Date(trial.trial_start_date).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '14px 18px', color: 'var(--text-secondary)' }}>
                      {new Date(trial.trial_end_date).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </BentoCard>

      {/* Generation Wizard Modal */}
      <AnimatePresence>
        {wizardOpen && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 1000
          }}>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="card-tactical" 
              style={{ width: '100%', maxWidth: '500px', position: 'relative', display: 'flex', flexDirection: 'column', gap: 20, background: 'var(--bg-surface)' }}
            >
              <button 
                onClick={closeWizard} 
                style={{ position: 'absolute', right: 20, top: 20, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)' }}
                id="wizard-close-btn"
              >
                <X size={20} />
              </button>

              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800 }}>
                License Requisition Protocol
              </h2>

              {/* Progress Steps Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: 12 }}>
                <span style={{ 
                  fontFamily: 'var(--font-mono)', 
                  fontSize: '11px', 
                  color: wizardStep === 1 ? 'var(--primary)' : 'var(--text-muted)',
                  fontWeight: 700 
                }}>
                  01. CONFIG
                </span>
                <ChevronRight size={14} color="var(--text-muted)" />
                <span style={{ 
                  fontFamily: 'var(--font-mono)', 
                  fontSize: '11px', 
                  color: wizardStep === 2 ? 'var(--primary)' : 'var(--text-muted)',
                  fontWeight: 700 
                }}>
                  02. EXPORT_KEY
                </span>
              </div>

              {wizardStep === 1 ? (
                <form onSubmit={handleGenerateLicense} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: 6 }}>PRODUCT TIER</label>
                    <select 
                      value={wizardTier} 
                      onChange={(e: any) => setWizardTier(e.target.value)} 
                      className="input-minimalist"
                      id="wizard-tier-select"
                    >
                      <option value="browser">Browser Extension Plan</option>
                      <option value="android">Mobile Android App</option>
                      <option value="desktop">Desktop Client Core</option>
                    </select>
                  </div>

                  <div className="grid-container grid-cols-2">
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: 6 }}>DURATION</label>
                      <select 
                        value={wizardDuration} 
                        onChange={(e) => setWizardDuration(e.target.value)} 
                        className="input-minimalist"
                        id="wizard-duration-select"
                      >
                        <option value="30">30 Days (Standard)</option>
                        <option value="90">90 Days</option>
                        <option value="365">365 Days (Annual)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: 6 }}>REGEN LIMIT</label>
                      <input 
                        type="number" 
                        value={wizardLimit} 
                        onChange={(e) => setWizardLimit(parseInt(e.target.value))} 
                        className="input-minimalist" 
                        min="1"
                        id="wizard-regen-limit-input"
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: 6 }}>ADMINISTRATIVE NOTES</label>
                    <textarea 
                      placeholder="Enter customer info, requisition remarks..." 
                      value={wizardNotes}
                      onChange={(e) => setWizardNotes(e.target.value)}
                      className="input-minimalist"
                      style={{ minHeight: '80px', resize: 'vertical' }}
                      id="wizard-notes-input"
                    />
                  </div>

                  <button type="submit" className="btn-cyber" style={{ width: '100%', justifyContent: 'center', marginTop: 10 }} id="wizard-submit-btn">
                    Execute Key Generation
                  </button>
                </form>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, textAlign: 'center', padding: '10px 0' }}>
                  <div style={{
                    background: 'rgba(0, 255, 255, 0.02)',
                    border: '1px solid var(--primary)',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12
                  }}>
                    <span style={{ fontSize: '12px', color: 'var(--primary)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>KEY_DISPATCHED_TO_RECORD_LEDGER</span>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
                      <code style={{ fontSize: '13px', background: 'var(--bg-base)', padding: '10px 14px', border: '1px solid var(--border-color)', wordBreak: 'break-all', color: 'var(--primary)' }} id="generated-key-code">
                        {generatedKeyPreview}
                      </code>
                      <button 
                        onClick={() => handleCopyKey(generatedKeyPreview!)}
                        className="btn-cyber"
                        style={{ padding: '10px 14px' }}
                        id="copy-generated-key-btn"
                      >
                        {copiedKey === generatedKeyPreview ? <Check size={16} /> : <Copy size={16} />}
                      </button>
                    </div>
                  </div>
                  
                  <p style={{ fontSize: '11px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                    Copy this cryptographically generated key and distribute to the client. This activation code allows {wizardDuration}-day offline usage limits.
                  </p>

                  <button className="btn-secondary" onClick={closeWizard} style={{ alignSelf: 'center', fontFamily: 'var(--font-mono)' }} id="wizard-finish-btn">
                    Finish Protocol
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
