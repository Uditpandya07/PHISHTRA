import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ServerCrash,
  CreditCard,
  Wrench,
  ShieldAlert,
  Lock,
  Gauge,
  RefreshCw,
  ArrowLeft,
  MessageSquare,
  Home,
  LogIn,
} from 'lucide-react';
import SEO from '../components/SEO';

export type ServiceErrorKind =
  | 'server-down'
  | 'payment-down'
  | 'maintenance'
  | 'not-found'
  | 'unauthorized'
  | 'rate-limited';

interface ServiceStatusPageProps {
  kind: ServiceErrorKind;
}

const CONFIG: Record<
  ServiceErrorKind,
  {
    code: string;
    numericCode: string;
    title: string;
    subtitle: string;
    detail: string;
    accent: string;
    Icon: typeof ServerCrash;
    primaryAction: 'reload' | 'home' | 'login' | 'cooldown';
  }
> = {
  'not-found': {
    code: '404 · ROUTE NOT FOUND',
    numericCode: '404',
    title: 'Sector Not Found',
    subtitle: 'The requested Phishtra route or endpoint does not exist.',
    detail:
      'The link may have moved or been mistyped. Your local browser protection remains active.',
    accent: '#00e1ff',
    Icon: ShieldAlert,
    primaryAction: 'home',
  },
  unauthorized: {
    code: '401 / 403 · ACCESS RESTRICTED',
    numericCode: '403',
    title: 'Authentication Required',
    subtitle: 'You do not have an active session or permission for this area.',
    detail:
      'Sign in with an authorized account or return to the main Phishtra portal.',
    accent: '#a855f7',
    Icon: Lock,
    primaryAction: 'login',
  },
  'server-down': {
    code: '503 · SERVICE UNAVAILABLE',
    numericCode: '503',
    title: 'Licensing Node Temporarily Unreachable',
    subtitle: 'Our cloud licensing service is restarting or temporarily unreachable.',
    detail:
      'Your local Phishtra browser extension continues protecting you 100% offline using on-device WASM and signed rulepacks.',
    accent: '#ef4444',
    Icon: ServerCrash,
    primaryAction: 'reload',
  },
  'payment-down': {
    code: '502 · PAYMENT GATEWAY PAUSED',
    numericCode: '502',
    title: 'Checkout Temporarily Unavailable',
    subtitle: 'We are unable to reach the payment processor right now.',
    detail:
      'No charges were made. Retry in a few moments or claim a 7-day free developer trial while billing reconnects.',
    accent: '#f59e0b',
    Icon: CreditCard,
    primaryAction: 'reload',
  },
  'rate-limited': {
    code: '429 · RATE LIMIT EXCEEDED',
    numericCode: '429',
    title: 'Too Many Requests',
    subtitle: 'Security rate-limiting paused requests from this session briefly.',
    detail:
      'Wait for the cooldown timer below to finish before retrying your action.',
    accent: '#f59e0b',
    Icon: Gauge,
    primaryAction: 'cooldown',
  },
  maintenance: {
    code: '503 · MAINTENANCE WINDOW',
    numericCode: 'SYNC',
    title: 'Scheduled Infrastructure Upgrade',
    subtitle: 'Phishtra cloud services are undergoing a brief upgrade.',
    detail:
      'On-device phishing protection remains active. Cloud portal sync will resume automatically.',
    accent: '#00e1ff',
    Icon: Wrench,
    primaryAction: 'reload',
  },
};

function AnimatedErrorVisual({
  kind,
  accent,
  Icon,
  cooldown,
}: {
  kind: ServiceErrorKind;
  accent: string;
  Icon: typeof ServerCrash;
  cooldown: number;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      style={{
        position: 'relative',
        width: '108px',
        height: '108px',
        margin: '0 auto 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Outer animated telemetry ring */}
      <motion.svg
        width="108"
        height="108"
        viewBox="0 0 108 108"
        style={{ position: 'absolute', inset: 0 }}
        animate={
          reduceMotion
            ? undefined
            : kind === 'maintenance' || kind === 'not-found'
              ? { rotate: 360 }
              : { rotate: -360 }
        }
        transition={{
          duration: kind === 'rate-limited' ? 6 : 12,
          repeat: Infinity,
          ease: 'linear',
        }}
      >
        <circle
          cx="54"
          cy="54"
          r="48"
          fill="none"
          stroke={`${accent}33`}
          strokeWidth="1.5"
          strokeDasharray={kind === 'server-down' ? '8 6' : '18 10'}
        />
        <circle
          cx="54"
          cy="6"
          r="3"
          fill={accent}
        />
      </motion.svg>

      {/* Pulse / radar ring for 404, 503, 502 */}
      {!reduceMotion && (kind === 'not-found' || kind === 'server-down' || kind === 'payment-down') && (
        <motion.div
          style={{
            position: 'absolute',
            width: '74px',
            height: '74px',
            borderRadius: '20px',
            border: `1.5px solid ${accent}`,
          }}
          initial={{ scale: 0.9, opacity: 0.65 }}
          animate={{ scale: 1.38, opacity: 0 }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
        />
      )}

      {/* Center icon container */}
      <motion.div
        initial={reduceMotion ? false : { scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 18 }}
        style={{
          width: '66px',
          height: '66px',
          borderRadius: '18px',
          background: `${accent}16`,
          border: `1px solid ${accent}55`,
          color: accent,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          zIndex: 2,
          boxShadow: `0 0 28px ${accent}22`,
        }}
      >
        {kind === 'rate-limited' && cooldown > 0 ? (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', fontWeight: 800 }}>
            {cooldown}s
          </span>
        ) : (
          <Icon size={28} />
        )}
      </motion.div>
    </div>
  );
}

export default function ServiceStatusPage({ kind }: ServiceStatusPageProps) {
  const cfg = CONFIG[kind];
  const reduceMotion = useReducedMotion();
  const [cooldown, setCooldown] = useState(kind === 'rate-limited' ? 15 : 0);

  useEffect(() => {
    if (kind !== 'rate-limited') return;
    setCooldown(15);
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [kind]);

  return (
    <div
      style={{
        minHeight: 'calc(100vh - 140px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px 16px',
        position: 'relative',
      }}
    >
      <SEO title={`${cfg.title} - Phishtra`} description={cfg.subtitle} />
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        style={{
          maxWidth: '580px',
          width: '100%',
          padding: 'clamp(28px, 5vw, 42px) clamp(20px, 4vw, 34px)',
          borderRadius: '20px',
          border: `1px solid ${cfg.accent}40`,
          background: '#0a0f1a',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 24px 70px rgba(0, 0, 0, 0.55)',
        }}
      >
        {/* Top scanning accent bar */}
        {!reduceMotion && (
          <motion.div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              height: '2px',
              width: '45%',
              background: `linear-gradient(90deg, transparent, ${cfg.accent}, transparent)`,
            }}
            animate={{ x: ['-100%', '280%'] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}

        <AnimatedErrorVisual
          kind={kind}
          accent={cfg.accent}
          Icon={cfg.Icon}
          cooldown={cooldown}
        />

        <span
          style={{
            display: 'inline-block',
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            letterSpacing: '0.1em',
            color: cfg.accent,
            padding: '4px 10px',
            borderRadius: '999px',
            background: `${cfg.accent}14`,
            border: `1px solid ${cfg.accent}33`,
          }}
        >
          {cfg.code}
        </span>

        <h1
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(24px, 4vw, 32px)',
            fontWeight: 800,
            color: '#ffffff',
            margin: '14px 0 10px',
            letterSpacing: '-0.02em',
          }}
        >
          {cfg.title}
        </h1>

        <p style={{ color: 'rgba(255,255,255,0.82)', fontSize: '15.5px', margin: '0 0 10px', lineHeight: 1.55 }}>
          {cfg.subtitle}
        </p>

        <p style={{ color: 'rgba(255,255,255,0.58)', fontSize: '13.5px', margin: '0 0 28px', lineHeight: 1.6 }}>
          {cfg.detail}
        </p>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
          {cfg.primaryAction === 'home' && (
            <Link
              to="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '11px 20px',
                borderRadius: '999px',
                background: '#00e1ff',
                color: '#040812',
                fontWeight: 700,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              <Home size={15} /> Return Home
            </Link>
          )}

          {cfg.primaryAction === 'login' && (
            <Link
              to="/login"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '11px 20px',
                borderRadius: '999px',
                background: '#00e1ff',
                color: '#040812',
                fontWeight: 700,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              <LogIn size={15} /> Sign In
            </Link>
          )}

          {(cfg.primaryAction === 'reload' || cfg.primaryAction === 'cooldown') && (
            <button
              type="button"
              disabled={cfg.primaryAction === 'cooldown' && cooldown > 0}
              onClick={() => window.location.reload()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '11px 20px',
                borderRadius: '999px',
                background:
                  cfg.primaryAction === 'cooldown' && cooldown > 0
                    ? 'rgba(255,255,255,0.12)'
                    : '#00e1ff',
                color:
                  cfg.primaryAction === 'cooldown' && cooldown > 0
                    ? 'rgba(255,255,255,0.5)'
                    : '#040812',
                fontWeight: 700,
                fontSize: '13px',
                border: 'none',
                cursor:
                  cfg.primaryAction === 'cooldown' && cooldown > 0
                    ? 'not-allowed'
                    : 'pointer',
              }}
            >
              <RefreshCw size={14} />
              {cfg.primaryAction === 'cooldown' && cooldown > 0
                ? `Retry in ${cooldown}s`
                : 'Retry Now'}
            </button>
          )}

          <Link
            to={cfg.primaryAction === 'home' ? '/status' : '/'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '11px 18px',
              borderRadius: '999px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.14)',
              color: '#ffffff',
              fontSize: '13px',
              textDecoration: 'none',
            }}
          >
            <ArrowLeft size={14} /> {cfg.primaryAction === 'home' ? 'System Status' : 'Home'}
          </Link>

          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('open-contact-modal', {
                  detail: { category: 'technical', subject: `Error (${cfg.numericCode}): ${cfg.title}` },
                }),
              )
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '11px 18px',
              borderRadius: '999px',
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.14)',
              color: '#94a3b8',
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            <MessageSquare size={14} /> Report Issue
          </button>
        </div>
      </motion.div>
    </div>
  );
}
