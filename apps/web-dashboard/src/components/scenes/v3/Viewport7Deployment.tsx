import { useState } from 'react';
import { motion } from 'framer-motion';
import { Shield, ArrowRight, Lock, Check } from 'lucide-react';

interface DeploymentOption {
  id: string;
  name: string;
  level: string;
  desc: string;
  instructions: string;
}

const OPTIONS: DeploymentOption[] = [
  { id: 'browser', name: 'BROWSER_EXTENSION', level: 'CLEARANCE_L1', desc: 'Secure DOM monitoring for enterprise users.', instructions: 'Deploys via Google Workspace GPO or Active Directory policy configurations.' },
  { id: 'android', name: 'ANDROID_SHIELD', level: 'CLEARANCE_L1', desc: 'SMS phishing & browser link validation wrapper.', instructions: 'Distributes via corporate APK sideloading or Mobile Device Management (MDM).' },
  { id: 'enterprise', name: 'ENTERPRISE_GATEWAY', level: 'CLEARANCE_L2', desc: 'SOC telemetry pipeline & centralized logs management.', instructions: 'Links directly via webhook payload parameters or local syslog servers.' },
  { id: 'education', name: 'ACADEMIC_COMPLIANCE', level: 'CLEARANCE_L1', desc: 'Low-latency heuristic scanning for campus networks.', instructions: 'Gated network-wide DNS routing protection wrapper.' },
  { id: 'government', name: 'GOVERNMENT_SHIELD', level: 'CLEARANCE_L3', desc: 'Rigid zero-trust framework mapping FIPS compliance.', instructions: 'Deploys via secure air-gapped hardware token keys.' },
  { id: 'airgapped', name: 'AIR_GAPPED_WEIGHTS', level: 'CLEARANCE_L4', desc: '100% offline local model inference weights configuration.', instructions: 'Secure USB distribution matching absolute zero network connectivity.' }
];

export default function Viewport7Deployment() {
  const [selectedOption, setSelectedOption] = useState<string>('browser');
  const [requestState, setRequestState] = useState<'idle' | 'submitting' | 'success'>('idle');
  const [email, setEmail] = useState('');

  const submitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setRequestState('submitting');
    setTimeout(() => {
      setRequestState('success');
    }, 2000);
  };

  return (
    <div 
      id="clearance"
      style={{ 
        minHeight: '100vh', 
        width: '100vw',
        position: 'relative', 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'center', 
        overflow: 'hidden',
        padding: '80px 0'
      }}
    >
      <div style={{ position: 'absolute', top: 40, left: 40 }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase' }}>
          Ready to secure your workforce?
        </h2>
        <p style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
          Deploy enterprise-grade phishing protection in minutes. Compatible with all major browsers and MDM solutions.
        </p>
      </div>

      <div style={{ width: '1100px', display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '40px', zIndex: 10, marginTop: 40 }}>
        
        {/* Left Column: Interactive Grid Options */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          {OPTIONS.map((opt) => {
            const isSelected = selectedOption === opt.id;
            return (
              <div 
                key={opt.id}
                onClick={() => setSelectedOption(opt.id)}
                style={{ 
                  padding: '20px', 
                  background: isSelected ? 'rgba(0, 255, 204, 0.05)' : '#09090b', 
                  border: isSelected ? '2px solid var(--primary)' : '1px solid #222',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  position: 'relative',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 800, color: 'var(--text-primary)' }}>{opt.name}</span>
                  <span style={{ fontSize: '9px', fontFamily: 'var(--font-mono)', color: isSelected ? 'var(--primary)' : '#555' }}>{opt.level}</span>
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>{opt.desc}</p>
              </div>
            );
          })}
        </div>

        {/* Right Column: Console Details and Request access Form */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Active Option Info */}
          <div style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '24px', borderRadius: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', borderBottom: '1px solid #222', paddingBottom: '12px', marginBottom: '16px' }}>
              <Shield size={14} color="var(--primary)" /> CONFIG_PARAMETERS
            </div>
            
            {(() => {
              const opt = OPTIONS.find(o => o.id === selectedOption);
              if (!opt) return null;
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                  <div><span style={{ color: 'var(--text-secondary)' }}>ID:</span> <span style={{ color: 'var(--text-primary)' }}>{opt.name}</span></div>
                  <div><span style={{ color: 'var(--text-secondary)' }}>REQUIRED_CLEARANCE:</span> <span style={{ color: 'var(--primary)' }}>{opt.level}</span></div>
                  <div><span style={{ color: 'var(--text-secondary)' }}>DESTRUCTION_INSTRUCTIONS:</span></div>
                  <div style={{ color: 'var(--text-primary)', background: 'transparent', padding: '12px', border: '1px solid #111', lineHeight: 1.4 }}>
                    {opt.instructions}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Secure access request */}
          <div style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '24px', borderRadius: '8px' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', borderBottom: '1px solid #222', paddingBottom: '12px', marginBottom: '16px' }}>
              <Lock size={14} color="var(--error)" /> ACCESS_REQUISITION_PROTOCOL
            </div>

            {requestState !== 'success' ? (
              <form onSubmit={submitRequest} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ position: 'relative' }}>
                  <input 
                    type="email" 
                    placeholder="ENTER_CORPORATE_EMAIL" 
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    style={{ width: '100%', height: '44px', background: 'transparent', border: '1px solid var(--border-color)', padding: '0 16px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                  />
                </div>
                
                <button 
                  type="submit"
                  disabled={requestState === 'submitting'}
                  style={{ 
                    height: '44px', 
                    background: 'var(--error)', 
                    color: 'var(--text-primary)', 
                    border: 'none', 
                    fontFamily: 'var(--font-mono)', 
                    fontSize: '12px', 
                    fontWeight: 800, 
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: '0 0 15px rgba(255,0,60,0.1)'
                  }}
                >
                  {requestState === 'submitting' ? 'AUTHENTICATING...' : (
                    <>REQUEST_SYSTEM_CLEARANCE <ArrowRight size={14} /></>
                  )}
                </button>
              </form>
            ) : (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '12px 0', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--primary)' }}
              >
                <div style={{ width: '48px', height: '48px', borderRadius: '50%', border: '2px solid var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Check size={20} />
                </div>
                <div style={{ fontWeight: 800, textTransform: 'uppercase' }}>REQUEST_SUBMITTED_SUCCESSFULLY</div>
                <div style={{ color: 'var(--text-secondary)', textAlign: 'center', fontSize: '11px' }}>
                  An authorization token will be delivered to {email} after credential validation completes.
                </div>
              </motion.div>
            )}

          </div>

        </div>

      </div>
    </div>
  );
}
