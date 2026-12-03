import { Link } from 'react-router-dom';
import { ServerCrash, CreditCard, Wrench, ShieldAlert, RefreshCw, ArrowLeft, MessageSquare } from 'lucide-react';
import SEO from '../components/SEO';

export type ServiceErrorKind = 'server-down' | 'payment-down' | 'maintenance' | 'not-found';

interface ServiceStatusPageProps {
  kind: ServiceErrorKind;
}

const CONFIG: Record<
  ServiceErrorKind,
  {
    code: string;
    title: string;
    subtitle: string;
    detail: string;
    accent: string;
    Icon: typeof ServerCrash;
  }
> = {
  'server-down': {
    code: '503 · SERVICE UNAVAILABLE',
    title: 'Licensing Server Temporarily Unreachable',
    subtitle: 'Our cloud licensing node is currently restarting or under maintenance.',
    detail:
      'Your local Phishtra browser extension continues protecting you 100% offline using on-device WASM and signed rulepacks.',
    accent: '#ef4444',
    Icon: ServerCrash,
  },
  'payment-down': {
    code: '502 · PAYMENT GATEWAY PAUSED',
    title: 'Checkout & Billing Temporarily Unavailable',
    subtitle: 'We are unable to reach the payment processor right now.',
    detail:
      'No charges were made. You can retry in a few moments or claim a 7-day free developer trial while billing reconnects.',
    accent: '#f59e0b',
    Icon: CreditCard,
  },
  maintenance: {
    code: 'MAINTENANCE WINDOW',
    title: 'Scheduled Infrastructure Upgrade',
    subtitle: 'Phishtra cloud services are undergoing a brief zero-downtime upgrade.',
    detail:
      'On-device phishing protection remains active. Cloud portal sync will resume automatically.',
    accent: '#00e1ff',
    Icon: Wrench,
  },
  'not-found': {
    code: '404 · ROUTE NOT FOUND',
    title: 'Page Not Found',
    subtitle: 'The requested Phishtra endpoint or page does not exist.',
    detail: 'Check the URL or return to the main dashboard.',
    accent: '#00e1ff',
    Icon: ShieldAlert,
  },
};

export default function ServiceStatusPage({ kind }: ServiceStatusPageProps) {
  const cfg = CONFIG[kind];
  const Icon = cfg.Icon;

  return (
    <div
      style={{
        minHeight: 'calc(100vh - 140px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '60px 20px',
      }}
    >
      <SEO title={`${cfg.title} - Phishtra`} description={cfg.subtitle} />
      <div
        className="liquid-glass"
        style={{
          maxWidth: '560px',
          width: '100%',
          padding: '36px 30px',
          borderRadius: '22px',
          border: `1px solid ${cfg.accent}44`,
          background: 'rgba(8, 13, 24, 0.86)',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '58px',
            height: '58px',
            borderRadius: '16px',
            margin: '0 auto 18px',
            background: `${cfg.accent}18`,
            border: `1px solid ${cfg.accent}55`,
            color: cfg.accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon size={28} />
        </div>

        <span
          style={{
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            letterSpacing: '0.1em',
            color: cfg.accent,
          }}
        >
          {cfg.code}
        </span>

        <h1
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(22px, 3.5vw, 28px)',
            fontWeight: 800,
            color: '#ffffff',
            margin: '10px 0 10px',
          }}
        >
          {cfg.title}
        </h1>

        <p style={{ color: 'rgba(255,255,255,0.78)', fontSize: '15px', margin: '0 0 12px', lineHeight: 1.55 }}>
          {cfg.subtitle}
        </p>

        <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '13.5px', margin: '0 0 26px', lineHeight: 1.6 }}>
          {cfg.detail}
        </p>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 18px',
              borderRadius: '9999px',
              background: '#00e1ff',
              color: '#040812',
              border: 'none',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} /> Retry
          </button>

          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 18px',
              borderRadius: '9999px',
              background: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(255,255,255,0.14)',
              color: '#ffffff',
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: '13px',
            }}
          >
            <ArrowLeft size={14} /> Home
          </Link>

          <Link
            to="/?contact=1"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 18px',
              borderRadius: '9999px',
              background: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(255,255,255,0.14)',
              color: '#ffffff',
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: '13px',
            }}
          >
            <MessageSquare size={14} /> Contact Support
          </Link>
        </div>
      </div>
    </div>
  );
}
