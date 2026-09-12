import { useState, useMemo, useEffect } from 'react';
import { 
  Plus, Search, Key, Check, Copy, X, ShieldAlert,
  RefreshCw, Smartphone, Monitor, Globe, Calendar
} from 'lucide-react';
import { api } from '../api';
import { motion, AnimatePresence } from 'framer-motion';
import StaggerContainer from '../components/animations/StaggerContainer';
import FadeIn from '../components/animations/FadeIn';
import ScrambleText from '../components/animations/ScrambleText';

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
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'browser' | 'android' | 'desktop'>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  
  const [sortField] = useState<keyof MockLicense>('created_at');
  const [sortDirection] = useState<'asc' | 'desc'>('desc');

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);
  const [wizardTier, setWizardTier] = useState<'browser' | 'android' | 'desktop'>('browser');
  const [wizardNotes, setWizardNotes] = useState('');
  const [wizardDuration, setWizardDuration] = useState('30');
  const [generatedKeyPreview, setGeneratedKeyPreview] = useState<string | null>(null);

  const loadLicenses = async () => {
    try {
      const data = await api.listLicenses(statusFilter);
      setLicenses(data || []);
    } catch (err) {
      console.error('Backend API listLicenses failed', err);
    }
  };

  useEffect(() => {
    loadLicenses();
  }, [statusFilter]);

  const handleCopyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleRevoke = async (key: string) => {
    if (confirm('Are you sure you want to revoke this license? The user will instantly lose access.')) {
      try {
        await api.revokeLicense(key, 'Revoked by admin');
        await api.createAuditLog({ action: "REVOKE_LICENSE", details: `Revoked license: ${key}` }).catch(() => {});
        loadLicenses();
      } catch (err) {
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
      alert('Failed to generate license via API.');
    }
  };

  const closeWizard = () => {
    setWizardOpen(false);
    setTimeout(() => {
      setWizardStep(1);
      setGeneratedKeyPreview(null);
      setWizardNotes('');
    }, 500);
  };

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
    <StaggerContainer style={{ display: 'flex', flexDirection: 'column', gap: 40, position: 'relative' }} id="license-manager-view">
      
      {/* Editorial Header */}
      <FadeIn>
        <h1 style={{ 
          fontSize: '80px', 
          fontWeight: 900, 
          fontFamily: 'var(--font-heading)', 
          lineHeight: 0.9, 
          letterSpacing: '-0.03em',
          margin: 0,
          color: 'var(--text-primary)',
          textTransform: 'uppercase'
        }}>
          Identity<br/><span style={{ color: 'var(--primary)' }}>Matrix</span>
        </h1>
        <p style={{ marginTop: '16px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '2px', fontSize: '13px' }}>
          Node Access Protocol & Provisioning
        </p>
      </FadeIn>

      {/* Top Controls (Floating Glass) */}
      <FadeIn style={{ 
        display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'center',
        background: 'rgba(255,255,255,0.02)', padding: '16px 24px', borderRadius: '24px',
        backdropFilter: 'blur(10px)', border: '1px solid rgba(255,255,255,0.05)'
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, flex: 1, maxWidth: '800px' }}>
          <div style={{ position: 'relative', minWidth: '300px' }}>
            <input 
              type="text" 
              placeholder="Query by key, device hash, or notes..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: '100%',
                background: 'rgba(0,0,0,0.4)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: 'var(--text-primary)',
                padding: '12px 16px 12px 48px',
                borderRadius: '12px',
                fontFamily: 'var(--font-mono)',
                fontSize: '13px'
              }}
            />
            <Search size={18} style={{ position: 'absolute', left: 16, top: 12, color: 'var(--text-muted)' }} />
          </div>

          <select 
            value={statusFilter} 
            onChange={(e: any) => setStatusFilter(e.target.value)}
            style={{
              background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.1)',
              color: 'var(--text-primary)', padding: '12px 16px', borderRadius: '12px',
              fontFamily: 'var(--font-mono)', fontSize: '13px', textTransform: 'uppercase'
            }}
          >
            <option value="all">Any Status</option>
            <option value="active">Active Nodes</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
          </select>

          <select 
            value={tierFilter} 
            onChange={(e: any) => setTierFilter(e.target.value)}
            style={{
              background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.1)',
              color: 'var(--text-primary)', padding: '12px 16px', borderRadius: '12px',
              fontFamily: 'var(--font-mono)', fontSize: '13px', textTransform: 'uppercase'
            }}
          >
            <option value="all">All Tiers</option>
            <option value="browser">Browser</option>
            <option value="android">Android</option>
            <option value="desktop">Desktop</option>
          </select>
        </div>

        <button 
          onClick={() => setWizardOpen(true)} 
          style={{
            background: 'var(--primary)', color: 'var(--text-inverse)', border: 'none', padding: '12px 24px',
            borderRadius: '12px', display: 'flex', alignItems: 'center', gap: 8,
            fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '13px', cursor: 'pointer',
            textTransform: 'uppercase', letterSpacing: '1px'
          }}
        >
          <Plus size={16} /> Init Sequence
        </button>
      </FadeIn>

      {/* The Node Access Matrix List */}
      <FadeIn>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filteredLicenses.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '80px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              NO ACTIVE RECORDS FOUND
            </div>
          ) : (
            filteredLicenses.map((lic) => (
              <div 
                key={lic.license_key} 
                style={{ 
                  background: 'rgba(10,10,12,0.6)', 
                  border: '1px solid rgba(255,255,255,0.05)', 
                  borderRadius: '16px',
                  padding: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '32px',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                {/* Node Status Indicator */}
                <div style={{ 
                  position: 'absolute', left: 0, top: 0, bottom: 0, width: '4px',
                  background: lic.status === 'active' ? 'var(--success)' : lic.status === 'expired' ? 'var(--warning)' : 'var(--error)' 
                }} />

                {/* Key Section */}
                <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Key size={16} style={{ color: 'var(--primary)' }} />
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {lic.license_key}
                    </span>
                    <button 
                      onClick={() => handleCopyKey(lic.license_key)} 
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
                    >
                      {copiedKey === lic.license_key ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} />}
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 12, fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                    <span style={{ textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 4 }}>
                      {lic.product_tier === 'browser' && <Globe size={12} color="var(--primary)" />}
                      {lic.product_tier === 'android' && <Smartphone size={12} color="var(--success)" />}
                      {lic.product_tier === 'desktop' && <Monitor size={12} color="var(--secondary)" />}
                      {lic.product_tier}
                    </span>
                    <span>•</span>
                    <span style={{ color: lic.status === 'active' ? 'var(--success)' : 'var(--error)' }}>
                      {lic.status.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Device Binding */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>NODE BINDING</span>
                  {lic.device_name ? (
                    <>
                      <span style={{ fontWeight: 700, fontSize: '14px', fontFamily: 'var(--font-heading)' }}>{lic.device_name.toUpperCase()}</span>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {lic.device_fingerprint_hash?.substring(0, 16)}...
                      </span>
                    </>
                  ) : (
                    <span style={{ color: 'var(--text-muted)', fontSize: '14px', fontFamily: 'var(--font-mono)' }}>UNBOUND</span>
                  )}
                </div>

                {/* Expiry */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>EXPIRY</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px', fontFamily: 'var(--font-mono)' }}>
                    <Calendar size={14} style={{ color: 'var(--text-muted)' }} />
                    <span>{lic.expiry_date ? new Date(lic.expiry_date).toLocaleDateString() : 'NEVER'}</span>
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flex: 1 }}>
                  {lic.device_name && (
                    <button 
                      onClick={() => handleUnbind(lic.license_key)}
                      style={{ 
                        background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                        padding: '8px 12px', borderRadius: '8px', cursor: 'pointer',
                        color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '11px',
                        display: 'flex', alignItems: 'center', gap: 6, textTransform: 'uppercase'
                      }}
                    >
                      <RefreshCw size={12} /> Unbind
                    </button>
                  )}
                  {lic.status !== 'revoked' && (
                    <button 
                      onClick={() => handleRevoke(lic.license_key)}
                      style={{ 
                        background: 'rgba(255,0,0,0.1)', border: '1px solid var(--error)',
                        padding: '8px 12px', borderRadius: '8px', cursor: 'pointer',
                        color: 'var(--error)', fontFamily: 'var(--font-mono)', fontSize: '11px',
                        display: 'flex', alignItems: 'center', gap: 6, textTransform: 'uppercase'
                      }}
                    >
                      <ShieldAlert size={12} /> Revoke
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </FadeIn>

      {/* Decryption Wizard Modal */}
      <AnimatePresence>
        {wizardOpen && (
          <div style={{
            position: 'fixed', inset: 0,
            background: 'rgba(0, 0, 0, 0.9)', backdropFilter: 'blur(20px)',
            display: 'flex', justifyContent: 'center', alignItems: 'center',
            zIndex: 1000
          }}>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 40 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              style={{ 
                width: '100%', maxWidth: '600px', 
                background: 'var(--bg-surface)', 
                border: '1px solid rgba(0,255,255,0.2)',
                borderRadius: '24px', padding: '40px',
                position: 'relative', display: 'flex', flexDirection: 'column', gap: 32,
                boxShadow: '0 40px 100px rgba(0,255,255,0.1)'
              }}
            >
              <button 
                onClick={closeWizard} 
                style={{ position: 'absolute', right: 24, top: 24, background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '50%', padding: '8px', cursor: 'pointer', color: 'var(--text-primary)' }}
              >
                <X size={18} />
              </button>

              <div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '28px', fontWeight: 800, margin: 0, textTransform: 'uppercase' }}>
                  Protocol_Init
                </h2>
                <p style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--primary)', marginTop: 8, letterSpacing: '2px' }}>
                  SECURE NODE GENERATION
                </p>
              </div>

              {wizardStep === 1 ? (
                <form onSubmit={handleGenerateLicense} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: 8 }}>PRODUCT TIER</label>
                      <select 
                        value={wizardTier} 
                        onChange={(e: any) => setWizardTier(e.target.value)} 
                        style={{
                          width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)',
                          color: 'var(--text-primary)', padding: '14px', borderRadius: '12px',
                          fontFamily: 'var(--font-mono)', fontSize: '13px'
                        }}
                      >
                        <option value="browser">Browser Extension</option>
                        <option value="android">Android Relay</option>
                        <option value="desktop">Desktop Core</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: 8 }}>DURATION (DAYS)</label>
                      <select 
                        value={wizardDuration} 
                        onChange={(e) => setWizardDuration(e.target.value)} 
                        style={{
                          width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)',
                          color: 'var(--text-primary)', padding: '14px', borderRadius: '12px',
                          fontFamily: 'var(--font-mono)', fontSize: '13px'
                        }}
                      >
                        <option value="30">30 Standard</option>
                        <option value="90">90 Extended</option>
                        <option value="365">365 Annual</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginBottom: 8 }}>ADMINISTRATIVE METADATA</label>
                    <textarea 
                      placeholder="Customer ID, requisition notes..." 
                      value={wizardNotes}
                      onChange={(e) => setWizardNotes(e.target.value)}
                      style={{
                        width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)',
                        color: 'var(--text-primary)', padding: '14px', borderRadius: '12px',
                        fontFamily: 'var(--font-mono)', fontSize: '13px', minHeight: '100px', resize: 'vertical'
                      }}
                    />
                  </div>

                  <button 
                    type="submit" 
                    style={{
                      background: 'var(--primary)', color: 'var(--text-inverse)', border: 'none', padding: '16px',
                      borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '14px', cursor: 'pointer',
                      textTransform: 'uppercase', letterSpacing: '2px', marginTop: '16px'
                    }}
                  >
                    Execute Generation
                  </button>
                </form>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 32, alignItems: 'center', padding: '20px 0' }}>
                  <div style={{ textAlign: 'center' }}>
                    <span style={{ fontSize: '14px', color: 'var(--primary)', fontWeight: 700, fontFamily: 'var(--font-mono)', letterSpacing: '2px' }}>
                      <ScrambleText triggerOnMount>KEY_DISPATCHED</ScrambleText>
                    </span>
                  </div>
                  
                  <div style={{ 
                    background: 'rgba(0, 255, 255, 0.05)', 
                    border: '1px solid rgba(0,255,255,0.3)', 
                    padding: '24px', 
                    borderRadius: '16px',
                    display: 'flex', 
                    flexDirection: 'column', 
                    alignItems: 'center', 
                    gap: 16,
                    width: '100%'
                  }}>
                    <code style={{ fontSize: '24px', fontWeight: 300, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', wordBreak: 'break-all', textAlign: 'center' }}>
                      <ScrambleText triggerOnMount>{generatedKeyPreview || ''}</ScrambleText>
                    </code>
                    <button 
                      onClick={() => handleCopyKey(generatedKeyPreview!)}
                      style={{
                        background: 'rgba(255,255,255,0.1)', color: 'var(--text-primary)', border: 'none', padding: '8px 16px',
                        borderRadius: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                        fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: '11px', cursor: 'pointer',
                        textTransform: 'uppercase', letterSpacing: '1px'
                      }}
                    >
                      {copiedKey === generatedKeyPreview ? <><Check size={14} color="var(--success)" /> Copied</> : <><Copy size={14} /> Copy to Clipboard</>}
                    </button>
                  </div>

                  <button 
                    onClick={closeWizard} 
                    style={{
                      background: 'none', color: 'var(--text-muted)', border: '1px solid rgba(255,255,255,0.1)', padding: '12px 32px',
                      borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: '13px', cursor: 'pointer',
                      textTransform: 'uppercase', letterSpacing: '1px'
                    }}
                  >
                    Finish Protocol
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </StaggerContainer>
  );
}
