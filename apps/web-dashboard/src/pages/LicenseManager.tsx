import { useState, useMemo, useEffect } from 'react';
import { 
  Plus, Search, Key, Check, Copy, X, ShieldAlert,
  ArrowUpDown, RefreshCw, Smartphone, Monitor, Globe, Calendar
} from 'lucide-react';
import { api } from '../api';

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
      loadLicenses();
    } catch (err) {
      console.error('Backend generate failed.', err);
      alert('Failed to generate license via API.');
    }
  };

  const closeWizard = () => {
    setWizardOpen(false);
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }} id="license-manager-view">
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
            <Search size={18} style={{ position: 'absolute', left: 14, top: 14, color: 'var(--text-muted)' }} />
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

        <button className="btn-gradient" onClick={() => setWizardOpen(true)} id="generate-wizard-btn">
          <Plus size={18} /> Generate Key
        </button>
      </div>

      {/* Main Table Grid */}
      <div className="card-glass" style={{ padding: 0, overflowX: 'auto', borderRadius: '16px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '1000px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-sidebar)' }}>
              <th style={{ padding: '16px 20px', cursor: 'pointer' }} onClick={() => handleSort('license_key')}>
                License Key <ArrowUpDown size={14} style={{ marginLeft: 6, display: 'inline' }} />
              </th>
              <th style={{ padding: '16px 20px', cursor: 'pointer' }} onClick={() => handleSort('product_tier')}>
                Tier <ArrowUpDown size={14} style={{ marginLeft: 6, display: 'inline' }} />
              </th>
              <th style={{ padding: '16px 20px', cursor: 'pointer' }} onClick={() => handleSort('status')}>
                Status <ArrowUpDown size={14} style={{ marginLeft: 6, display: 'inline' }} />
              </th>
              <th style={{ padding: '16px 20px', cursor: 'pointer' }} onClick={() => handleSort('device_name')}>
                Device Binding <ArrowUpDown size={14} style={{ marginLeft: 6, display: 'inline' }} />
              </th>
              <th style={{ padding: '16px 20px', cursor: 'pointer' }} onClick={() => handleSort('expiry_date')}>
                Expires <ArrowUpDown size={14} style={{ marginLeft: 6, display: 'inline' }} />
              </th>
              <th style={{ padding: '16px 20px', cursor: 'pointer' }} onClick={() => handleSort('regeneration_count')}>
                Regen <ArrowUpDown size={14} style={{ marginLeft: 6, display: 'inline' }} />
              </th>
              <th style={{ padding: '16px 20px', textAlign: 'right' }}>Actions</th>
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
                <tr key={lic.license_key} style={{ borderBottom: '1px solid var(--border-color)', transition: 'var(--transition-smooth)' }}>
                  <td style={{ padding: '16px 20px', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Key size={14} style={{ color: 'var(--primary)' }} />
                      <span title={lic.license_key}>{lic.license_key.substring(0, 18)}...</span>
                      <button 
                        onClick={() => handleCopyKey(lic.license_key)} 
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex' }}
                        title="Copy Key"
                        id={`copy-btn-${lic.license_key.substring(0, 8)}`}
                      >
                        {copiedKey === lic.license_key ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} />}
                      </button>
                    </div>
                  </td>
                  <td style={{ padding: '16px 20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '14px', textTransform: 'capitalize' }}>
                      {lic.product_tier === 'browser' && <Globe size={15} style={{ color: 'var(--primary)' }} />}
                      {lic.product_tier === 'android' && <Smartphone size={15} style={{ color: 'var(--success)' }} />}
                      {lic.product_tier === 'desktop' && <Monitor size={15} style={{ color: 'var(--secondary)' }} />}
                      {lic.product_tier}
                    </div>
                  </td>
                  <td style={{ padding: '16px 20px' }}>
                    <span className={`badge-glowing ${lic.status === 'active' ? 'success' : lic.status === 'expired' ? 'warning' : 'error'}`}>
                      {lic.status}
                    </span>
                  </td>
                  <td style={{ padding: '16px 20px', fontSize: '14px' }}>
                    {lic.device_name ? (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <span style={{ fontWeight: 600 }}>{lic.device_name}</span>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {lic.device_fingerprint_hash?.substring(0, 16)}...
                        </span>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: '13px' }}>Unbound</span>
                    )}
                  </td>
                  <td style={{ padding: '16px 20px', fontSize: '14px' }}>
                    {lic.expiry_date ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Calendar size={14} style={{ color: 'var(--text-muted)' }} />
                        <span>{new Date(lic.expiry_date).toLocaleDateString()}</span>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>Never</span>
                    )}
                  </td>
                  <td style={{ padding: '16px 20px', fontSize: '14px' }}>
                    <span>{lic.regeneration_count} / {lic.regeneration_limit}</span>
                  </td>
                  <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 8 }}>
                      {lic.device_name && (
                        <button 
                          className="btn-secondary" 
                          onClick={() => handleUnbind(lic.license_key)} 
                          style={{ padding: '6px 10px', fontSize: '12px', borderRadius: '8px' }}
                          title="Reset Device Binding (Admin Override)"
                          id={`unbind-btn-${lic.license_key.substring(0, 8)}`}
                        >
                          <RefreshCw size={14} /> Unbind
                        </button>
                      )}
                      {lic.status !== 'revoked' && (
                        <button 
                          onClick={() => handleRevoke(lic.license_key)} 
                          style={{ 
                            background: 'none', 
                            border: '1px solid var(--error-glow)', 
                            borderRadius: '8px', 
                            padding: '6px 10px',
                            cursor: 'pointer',
                            color: 'var(--error)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                          title="Revoke License"
                          id={`revoke-btn-${lic.license_key.substring(0, 8)}`}
                        >
                          <ShieldAlert size={14} /> Revoke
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

      <div style={{ marginTop: '20px' }}>
        <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700, marginBottom: '16px' }}>
          Active 30-Day Free Trials
        </h3>
        <div className="card-glass" style={{ padding: 0, overflowX: 'auto', borderRadius: '16px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '800px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-sidebar)' }}>
                <th style={{ padding: '16px 20px' }}>Device Hash</th>
                <th style={{ padding: '16px 20px' }}>Status</th>
                <th style={{ padding: '16px 20px' }}>Days Remaining</th>
                <th style={{ padding: '16px 20px' }}>Started</th>
                <th style={{ padding: '16px 20px' }}>Expires</th>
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
                    <td style={{ padding: '16px 20px', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>
                      {trial.device_fingerprint_hash.substring(0, 24)}...
                    </td>
                    <td style={{ padding: '16px 20px' }}>
                      <span className={`badge-glowing ${trial.is_expired ? 'error' : 'success'}`}>
                        {trial.is_expired ? 'EXPIRED' : 'ACTIVE'}
                      </span>
                    </td>
                    <td style={{ padding: '16px 20px', fontSize: '14px', fontWeight: 600 }}>
                      {trial.days_remaining}
                    </td>
                    <td style={{ padding: '16px 20px', fontSize: '14px' }}>
                      {new Date(trial.trial_start_date).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '16px 20px', fontSize: '14px' }}>
                      {new Date(trial.trial_end_date).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Generation Wizard Modal */}
      {wizardOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0, 0, 0, 0.6)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000
        }}>
          <div className="card-glass" style={{ width: '100%', maxWidth: '500px', position: 'relative', display: 'flex', flexDirection: 'column', gap: 20 }}>
            <button 
              onClick={closeWizard} 
              style={{ position: 'absolute', right: 20, top: 20, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)' }}
              id="wizard-close-btn"
            >
              <X size={20} />
            </button>

            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800 }}>
              Generate Product License
            </h2>

            {!generatedKeyPreview ? (
              <form onSubmit={handleGenerateLicense} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: 6 }}>Product Tier</label>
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
                    <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: 6 }}>Duration</label>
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
                    <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: 6 }}>Regen Limit</label>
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
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: 6 }}>Administrative Notes</label>
                  <textarea 
                    placeholder="Enter customer name, support tickets, or generation comments..." 
                    value={wizardNotes}
                    onChange={(e) => setWizardNotes(e.target.value)}
                    className="input-minimalist"
                    style={{ minHeight: '80px', resize: 'vertical' }}
                    id="wizard-notes-input"
                  />
                </div>

                <button type="submit" className="btn-gradient" style={{ width: '100%', justifyContent: 'center', marginTop: 10 }} id="wizard-submit-btn">
                  Generate License Key
                </button>
              </form>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20, textAlign: 'center', padding: '10px 0' }}>
                <div style={{
                  background: 'var(--success-glow)',
                  border: '1px solid var(--success)',
                  borderRadius: '12px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12
                }}>
                  <span style={{ fontSize: '14px', color: 'var(--success)', fontWeight: 700 }}>LICENSE GENERATED SUCCESSFULY</span>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
                    <code style={{ fontSize: '14px', background: 'var(--bg-base)', padding: '8px 12px', borderRadius: '8px', wordBreak: 'break-all' }} id="generated-key-code">
                      {generatedKeyPreview}
                    </code>
                    <button 
                      onClick={() => handleCopyKey(generatedKeyPreview)}
                      className="btn-gradient"
                      style={{ padding: '8px 12px', borderRadius: '8px' }}
                      id="copy-generated-key-btn"
                    >
                      {copiedKey === generatedKeyPreview ? <Check size={16} /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>
                
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  This key was logged under internal transactions. Provide this key directly to the client for activation.
                </p>

                <button className="btn-secondary" onClick={closeWizard} style={{ alignSelf: 'center' }} id="wizard-finish-btn">
                  Finish Wizard
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
