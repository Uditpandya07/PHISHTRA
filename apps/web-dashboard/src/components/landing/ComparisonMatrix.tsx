import { motion } from 'framer-motion';
import { Check, X, Cpu, CloudOff } from 'lucide-react';

const ROWS = [
  {
    feature: 'Inspection Latency',
    phishtra: '< 2ms Local WASM',
    cloud: '150–400ms Cloud Round-Trip',
  },
  {
    feature: 'Browsing Privacy',
    phishtra: '100% On-Device (Zero Telemetry)',
    cloud: 'URLs Logged on Remote Servers',
  },
  {
    feature: 'Zero-Day Homoglyphs',
    phishtra: 'Real-Time Punycode & Unicode Math',
    cloud: 'Waits Hours/Days for Blocklist Sync',
  },
  {
    feature: 'Offline / Air-Gapped Mode',
    phishtra: 'Full Protection via Signed Packs',
    cloud: 'Fails Open When Offline',
  },
  {
    feature: 'Evilginx 2FA Proxy Kits',
    phishtra: 'Heuristic + DOM Credential Shield',
    cloud: 'Missed by Static Domain Lists',
  },
];

export default function ComparisonMatrix() {
  return (
    <section style={{ padding: '44px 24px', position: 'relative', zIndex: 10 }}>
      <div style={{ maxWidth: '1060px', margin: '0 auto' }}>
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.45 }}
          style={{ textAlign: 'center', marginBottom: '32px' }}
        >
          <span
            style={{
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.12em',
              color: '#00e1ff',
              textTransform: 'uppercase',
            }}
          >
            ARCHITECTURAL ADVANTAGE
          </span>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(26px, 3.8vw, 40px)',
              fontWeight: 800,
              color: '#ffffff',
              margin: '10px 0 8px',
            }}
          >
            Phishtra vs. Traditional Cloud Blocklists
          </h2>
          <p style={{ color: 'rgba(255, 255, 255, 0.62)', fontSize: '15px', maxWidth: '580px', margin: '0 auto' }}>
            Why local-first WebAssembly outperforms legacy cloud-lookup extensions on speed, privacy, and zero-day coverage.
          </p>
        </motion.div>

        <div
          className="liquid-glass"
          style={{
            borderRadius: '20px',
            border: '1px solid rgba(0, 225, 255, 0.22)',
            background: 'rgba(8, 13, 24, 0.78)',
            overflow: 'hidden',
          }}
        >
          {/* Header Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.1fr 1fr 1fr',
              borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
              background: 'rgba(0, 225, 255, 0.04)',
            }}
          >
            <div style={{ padding: '18px 20px', fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>
              CAPABILITY
            </div>
            <div
              style={{
                padding: '18px 20px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '13px',
                fontFamily: 'var(--font-heading)',
                fontWeight: 800,
                color: '#00e1ff',
                background: 'rgba(0, 225, 255, 0.08)',
                borderLeft: '1px solid rgba(0, 225, 255, 0.2)',
                borderRight: '1px solid rgba(0, 225, 255, 0.2)',
              }}
            >
              <Cpu size={16} /> PHISHTRA (ON-DEVICE WASM)
            </div>
            <div
              style={{
                padding: '18px 20px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '13px',
                fontFamily: 'var(--font-heading)',
                fontWeight: 700,
                color: 'rgba(255, 255, 255, 0.6)',
              }}
            >
              <CloudOff size={16} /> LEGACY CLOUD EXTENSIONS
            </div>
          </div>

          {/* Comparison Rows */}
          {ROWS.map((row, idx) => (
            <motion.div
              key={row.feature}
              initial={{ opacity: 0, x: -12 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: '-30px' }}
              transition={{ duration: 0.35, delay: idx * 0.06 }}
              style={{
                display: 'grid',
                gridTemplateColumns: '1.1fr 1fr 1fr',
                borderBottom: idx < ROWS.length - 1 ? '1px solid rgba(255, 255, 255, 0.07)' : 'none',
              }}
            >
              <div style={{ padding: '16px 20px', fontSize: '13.5px', fontWeight: 600, color: '#ffffff' }}>
                {row.feature}
              </div>
              <div
                style={{
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '13px',
                  color: '#e0faff',
                  background: 'rgba(0, 225, 255, 0.04)',
                  borderLeft: '1px solid rgba(0, 225, 255, 0.16)',
                  borderRight: '1px solid rgba(0, 225, 255, 0.16)',
                }}
              >
                <span
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    background: 'rgba(0, 225, 255, 0.18)',
                    color: '#00e1ff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Check size={12} strokeWidth={3} />
                </span>
                {row.phishtra}
              </div>
              <div
                style={{
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '13px',
                  color: 'rgba(255, 255, 255, 0.55)',
                }}
              >
                <span
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    background: 'rgba(239, 68, 68, 0.14)',
                    color: '#ef4444',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <X size={12} strokeWidth={3} />
                </span>
                {row.cloud}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
