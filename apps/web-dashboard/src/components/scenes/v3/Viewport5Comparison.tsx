import { Cpu, Cloud, Check, X, EyeOff } from 'lucide-react';

const COMPARISON_ITEMS = [
  { feature: 'URL Privacy & Leakage', phishtra: '0% Leakage (100% On-Device)', cloud: 'Full URL sent to remote servers' },
  { feature: 'Inspection Latency', phishtra: '< 2.0 milliseconds', cloud: '150 ms – 600 ms network roundtrips' },
  { feature: 'Offline Protection', phishtra: 'Full Local Protection Active', cloud: 'Zero protection without internet' },
  { feature: 'Third-Party Telemetry', phishtra: 'Zero Trackers or SDKs', cloud: 'Remote analytics & cloud logging' },
  { feature: 'Rulepack Integrity', phishtra: 'Ed25519 Cryptographic Signatures', cloud: 'Unverifiable server API responses' }
];

export default function Viewport5Comparison() {
  return (
    <div 
      id="comparison"
      style={{ 
        minHeight: 'auto', 
        width: '100%',
        position: 'relative', 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'flex-start', 
        padding: '40px 24px 50px',
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      <style>{`
        .comparison-desktop-table { display: block; }
        .comparison-mobile-cards { display: none; }
        @media (max-width: 768px) {
          .comparison-desktop-table { display: none !important; }
          .comparison-mobile-cards { display: flex !important; flex-direction: column; gap: 14px; }
        }
      `}</style>

      <div style={{ width: '100%', maxWidth: '1100px', marginBottom: '36px', textAlign: 'left' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
          <EyeOff size={14} /> PRIVACY ARCHITECTURE COMPARISON
        </div>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 900, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase', letterSpacing: '-1.5px' }}>
          On-Device Speed vs. Cloud Telemetry.
        </h2>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: '15px', color: 'var(--text-secondary)', marginTop: '8px', maxWidth: '650px', lineHeight: 1.6 }}>
          Traditional security products upload your full browsing history to remote servers for scanning. Phishtra executes all security logic inside local browser memory.
        </p>
      </div>

      {/* Main Container */}
      <div style={{ width: '100%', maxWidth: '1100px', zIndex: 10 }}>
        
        {/* Desktop Table View */}
        <div className="comparison-desktop-table" style={{ 
          background: 'var(--bg-surface)', 
          border: '1px solid var(--border-color)', 
          borderRadius: '16px', 
          overflow: 'hidden',
          boxShadow: '0 12px 40px rgba(0,0,0,0.12)'
        }}>
          
          {/* Table Header */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: '1.5fr 1fr 1fr', 
            background: 'transparent', 
            borderBottom: '1px solid var(--border-color)', 
            padding: '20px 24px',
            alignItems: 'center'
          }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
              SECURITY ARCHITECTURE METRIC
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '16px' }}>
              <Cpu size={18} /> PHISHTRA (LOCAL AI)
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '16px' }}>
              <Cloud size={18} /> TRADITIONAL CLOUD APIs
            </div>
          </div>

          {/* Table Rows */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {COMPARISON_ITEMS.map((item, idx) => (
              <div 
                key={idx}
                style={{ 
                  display: 'grid', 
                  gridTemplateColumns: '1.5fr 1fr 1fr', 
                  padding: '18px 24px', 
                  borderBottom: idx < COMPARISON_ITEMS.length - 1 ? '1px solid var(--border-color)' : 'none',
                  alignItems: 'center',
                  background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.01)'
                }}
              >
                <span style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {item.feature}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--success)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700 }}>
                  <Check size={16} /> {item.phishtra}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--error)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 500 }}>
                  <X size={16} /> {item.cloud}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Mobile Responsive Cards */}
        <div className="comparison-mobile-cards">
          {COMPARISON_ITEMS.map((item, idx) => (
            <div 
              key={idx} 
              style={{
                padding: '16px',
                borderRadius: '14px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'var(--font-heading)' }}>
                {item.feature}
              </span>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--success)',
                fontSize: '12px',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                backgroundColor: 'var(--success-glow)',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid var(--success)'
              }}>
                <Check size={14} style={{ flexShrink: 0 }} />
                <span>Phishtra: {item.phishtra}</span>
              </div>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--error)',
                fontSize: '12px',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                backgroundColor: 'var(--error-glow)',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid var(--error)'
              }}>
                <X size={14} style={{ flexShrink: 0 }} />
                <span>Cloud Proxy: {item.cloud}</span>
              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
