import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            opts: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              width?: number;
            },
          ) => void;
        };
      };
    };
  }
}

interface GoogleSignInButtonProps {
  mode: 'login' | 'register';
  disabled?: boolean;
  onSuccess: (resp: {
    access_token: string;
    email: string;
    full_name?: string;
  }) => void;
  onError: (msg: string) => void;
}

const DEFAULT_GOOGLE_CLIENT_ID =
  '815351874471-9m6d9oq8hro6kbne44j9knk5ocaqg676.apps.googleusercontent.com';

const ENV_GOOGLE_CLIENT_ID = (
  (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID as string | undefined
)?.trim() || '';

export default function GoogleSignInButton({
  mode,
  disabled,
  onSuccess,
  onError,
}: GoogleSignInButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string>(
    ENV_GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID,
  );
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  // If VITE_GOOGLE_CLIENT_ID is not baked at build time, check backend config once
  useEffect(() => {
    if (ENV_GOOGLE_CLIENT_ID) {
      setClientId(ENV_GOOGLE_CLIENT_ID);
      return;
    }
    let cancelled = false;
    api
      .getGoogleOAuthConfig()
      .then((cfg) => {
        if (!cancelled && cfg.enabled && cfg.client_id) {
          setClientId(cfg.client_id);
        }
      })
      .catch(() => {
        // Backend unreachable or Google OAuth not configured; keep hidden cleanly
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!clientId || typeof window === 'undefined') return;

    let cancelled = false;

    const renderGsi = () => {
      if (cancelled || !window.google?.accounts?.id || !containerRef.current) return;
      containerRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (!response.credential) {
            onError('Google Sign-In did not return a credential.');
            return;
          }
          try {
            const auth = await api.googleLogin(response.credential);
            if (!auth.access_token) {
              throw new Error('Google Sign-In failed: No token received.');
            }
            onSuccess({
              access_token: auth.access_token,
              email: auth.email || auth.username,
              full_name: auth.full_name,
            });
          } catch (err: any) {
            onError(err?.message || 'Google Sign-In failed.');
          }
        },
      });
      const availWidth = containerRef.current.parentElement?.clientWidth || containerRef.current.clientWidth || 320;
      const buttonWidth = Math.min(360, Math.max(220, Math.floor(availWidth)));
      window.google.accounts.id.renderButton(containerRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        text: mode === 'register' ? 'signup_with' : 'continue_with',
        width: buttonWidth,
      });
      setReady(true);
    };

    if (window.google?.accounts?.id) {
      renderGsi();
      return () => {
        cancelled = true;
      };
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', renderGsi);
      return () => {
        cancelled = true;
        existing.removeEventListener('load', renderGsi);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = renderGsi;
    script.onerror = () => {
      if (!cancelled) {
        setReady(false);
        setLoadFailed(true);
      }
    };
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [clientId, mode, onSuccess, onError]);

  if (!clientId) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        ref={containerRef}
        style={{
          display: 'flex',
          justifyContent: 'center',
          width: '100%',
          maxWidth: '100%',
          overflow: 'hidden',
          minHeight: ready ? '44px' : '0px',
          opacity: disabled ? 0.55 : 1,
          pointerEvents: disabled ? 'none' : 'auto',
        }}
      />
      {loadFailed && !ready && (
        <p style={{ margin: 0, fontSize: '12px', color: '#94a3b8', textAlign: 'center' }}>
          Google Sign-In could not load (check browser tracker/ad-blocker settings).
        </p>
      )}
      {ready && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            color: 'rgba(255, 255, 255, 0.4)',
            fontSize: '11.5px',
            fontFamily: 'var(--font-mono)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
          }}
        >
          <span style={{ flex: 1, height: '1px', background: 'rgba(255, 255, 255, 0.1)' }} />
          <span>or continue with email</span>
          <span style={{ flex: 1, height: '1px', background: 'rgba(255, 255, 255, 0.1)' }} />
        </div>
      )}
    </div>
  );
}
