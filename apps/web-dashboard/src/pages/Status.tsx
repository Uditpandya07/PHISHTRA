import { useEffect, useState, useCallback } from 'react';
import { Activity, RefreshCw, CheckCircle2, AlertTriangle, Cpu } from 'lucide-react';
import SEO from '../components/SEO';
import { API_BASE_URL } from '../api';

interface ServiceState {
  name: string;
  description: string;
  status: 'operational' | 'degraded' | 'checking';
  detail: string;
}

export default function Status() {
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [lastChecked, setLastChecked] = useState<string>('');
  const [checking, setChecking] = useState(false);

  const checkHealth = useCallback(async () => {
    setChecking(true);
    const start = performance.now();
    try {
      const res = await fetch(`${API_BASE_URL}/health`, { cache: 'no-store' });
      const elapsed = Math.round(performance.now() - start);
      setLatencyMs(elapsed);
      setApiOnline(res.ok);
    } catch {
      setLatencyMs(null);
      setApiOnline(false);
    } finally {
      setLastChecked(new Date().toLocaleTimeString());
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const services: ServiceState[] = [
    {
      name: 'Licensing & Account API',
      description: 'Authentication, CAPTCHA, OTP verification, and license key issuance.',
      status: apiOnline === null ? 'checking' : apiOnline ? 'operational' : 'degraded',
      detail:
        apiOnline === null
          ? 'Probing /health endpoint...'
          : apiOnline
          ? `Online (${latencyMs ?? 0} ms response)`
          : 'Unreachable from browser',
    },
    {
      name: 'On-Device Heuristic Engine (WASM / Native)',
      description: 'Local URL lexical inspection, homoglyph checks, and offline rule evaluation.',
      status: 'operational',
      detail: 'Runs locally in endpoint memory (no cloud dependency)',
    },
    {
      name: 'Web Dashboard & Documentation',
      description: 'Public portal, user account manager, and API reference.',
      status: 'operational',
      detail: 'Serving live from current origin',
    },
  ];

  return (
    <div style={{ minHeight: 'calc(100vh - 80px)', background: 'transparent', padding: '72px 24px 96px' }}>
      <SEO
        title="System Status - Phishtra"
        description="Live health check for Phishtra licensing API, web dashboard, and local endpoint engine."
      />

      <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
          <div>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: '9999px',
                background: 'rgba(0, 240, 181, 0.1)',
                border: '1px solid rgba(0, 240, 181, 0.25)',
                color: '#00f0b5',
                fontSize: '12px',
                fontWeight: 500,
                marginBottom: 14,
              }}
            >
              <Activity size={13} /> Live Telemetry Check
            </span>
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                fontWeight: 500,
                letterSpacing: '-0.03em',
                color: '#ffffff',
                margin: '0 0 8px 0',
              }}
            >
              System Status
            </h1>
            <p style={{ color: '#c9c9cd', fontSize: '14px', margin: 0 }}>
              Real-time probe of Phishtra services{lastChecked ? ` · Last checked at ${lastChecked}` : ''}.
            </p>
          </div>

          <button
            type="button"
            onClick={checkHealth}
            disabled={checking}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              borderRadius: '9999px',
              background: '#ffffff',
              color: '#000000',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: checking ? 'not-allowed' : 'pointer',
            }}
          >
            <RefreshCw size={14} /> {checking ? 'Checking...' : 'Refresh Status'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {services.map((svc) => (
            <div
              key={svc.name}
              style={{
                background: 'rgba(25, 28, 31, 0.86)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '20px',
                padding: '22px 24px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div>
                <div style={{ color: '#ffffff', fontSize: '16px', fontWeight: 500 }}>{svc.name}</div>
                <div style={{ color: '#9ca3af', fontSize: '13px', marginTop: 4 }}>{svc.description}</div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {svc.status === 'operational' ? (
                  <CheckCircle2 size={16} color="#00f0b5" />
                ) : svc.status === 'degraded' ? (
                  <AlertTriangle size={16} color="#ff5c6a" />
                ) : (
                  <Cpu size={16} color="#c9c9cd" />
                )}
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 500,
                    color:
                      svc.status === 'operational'
                        ? '#00f0b5'
                        : svc.status === 'degraded'
                        ? '#ff5c6a'
                        : '#c9c9cd',
                  }}
                >
                  {svc.detail}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
