import { useEffect, useState, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api';

interface CaptchaFieldProps {
  value: string;
  onChange: (val: string) => void;
  onChallengeLoaded: (challengeId: string) => void;
  refreshSignal?: number;
}

export default function CaptchaField({
  value,
  onChange,
  onChallengeLoaded,
  refreshSignal = 0,
}: CaptchaFieldProps) {
  const [svg, setSvg] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadCaptcha = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.getCaptcha();
      setSvg(res.svg);
      onChallengeLoaded(res.challenge_id);
      onChange('');
    } catch {
      setErr('Security CAPTCHA unavailable (API offline)');
    } finally {
      setLoading(false);
    }
  }, [onChallengeLoaded, onChange]);

  useEffect(() => {
    loadCaptcha();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  const boxStyle: React.CSSProperties = {
    flex: '1 1 150px',
    minWidth: 140,
    maxWidth: 190,
    height: 52,
    borderRadius: 14,
    border: '1px solid rgba(255, 255, 255, 0.12)',
    background: '#0d0e10',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <label style={{ fontSize: '12.5px', color: '#c9c9cd', fontWeight: 500 }}>
          Security verification
        </label>
        <button
          type="button"
          onClick={loadCaptcha}
          disabled={loading}
          style={{
            background: 'rgba(255, 255, 255, 0.08)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: '9999px',
            color: '#ffffff',
            fontSize: '11.5px',
            fontWeight: 500,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            cursor: 'pointer',
            padding: '4px 12px',
            transition: 'background-color 0.2s cubic-bezier(0.15, 0.5, 0.5, 1)',
          }}
        >
          <RefreshCw size={11} /> Refresh
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        {svg ? (
          <div style={boxStyle}>
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`}
              alt="Security CAPTCHA"
              style={{ display: 'block', width: '100%', height: 'auto' }}
            />
          </div>
        ) : (
          <div style={boxStyle}>
            <span style={{ fontSize: '11px', color: '#717173', fontFamily: 'var(--font-mono)' }}>
              {err ? 'OFFLINE' : 'LOADING...'}
            </span>
          </div>
        )}

        <input
          type="text"
          maxLength={6}
          placeholder="6-char code"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          required
          style={{
            flex: '1 1 140px',
            minWidth: 130,
            width: '100%',
            boxSizing: 'border-box',
            height: 52,
            borderRadius: 14,
            padding: '0 14px',
            background: '#0d0e10',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            color: '#ffffff',
            fontFamily: 'var(--font-mono)',
            fontSize: '15px',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            outline: 'none',
          }}
        />
      </div>
      {err && <span style={{ fontSize: '11.5px', color: '#ff5c6a' }}>{err}</span>}
    </div>
  );
}
