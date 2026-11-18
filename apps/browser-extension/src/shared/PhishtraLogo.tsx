import React from 'react';

export interface PhishtraLogoProps {
  size?: number;
  className?: string;
  glow?: boolean;
  variant?: 'purple' | 'emerald' | 'coral' | 'sand';
}

/**
 * Official Phishtra Cyber-Sigil Vector Logo
 * Extracted from the authoritative Phishtra brand assets (apps/web-dashboard/public/favicon.svg).
 * Canonical geometry: High-voltage cybernetic lightning-shield chevron.
 */
export const PhishtraBrandLogo: React.FC<PhishtraLogoProps> = ({
  size = 32,
  className = '',
  glow = true,
  variant = 'purple',
}) => {
  // Gradient definitions according to the user-specified palette:
  // Forest Green, Sand Beige, Electric Purple, and Coral
  const id = React.useId();
  const gradId = `phishtra-sigil-grad-${id}`;
  const filterId = `phishtra-glow-${id}`;

  const colors = {
    purple: {
      stop1: '#9d4edd',
      stop2: '#863bff',
      stop3: '#5a189a',
      glow: 'rgba(134, 59, 255, 0.65)',
    },
    emerald: {
      stop1: '#74c69d',
      stop2: '#40916c',
      stop3: '#1b4332',
      glow: 'rgba(82, 183, 136, 0.6)',
    },
    coral: {
      stop1: '#ff7b72',
      stop2: '#ff5964',
      stop3: '#e76f51',
      glow: 'rgba(255, 89, 100, 0.65)',
    },
    sand: {
      stop1: '#fbf7ee',
      stop2: '#e9dfce',
      stop3: '#d5c7b3',
      glow: 'rgba(244, 237, 226, 0.5)',
    },
  }[variant];

  return (
    <svg
      width={size}
      height={Math.round((size * 46) / 48)}
      viewBox="0 0 48 46"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`phishtra-brand-logo ${className}`}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
      aria-label="Phishtra Official Logo"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="48" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={colors.stop1} />
          <stop offset="50%" stopColor={colors.stop2} />
          <stop offset="100%" stopColor={colors.stop3} />
        </linearGradient>
        {glow && (
          <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor={colors.glow} />
          </filter>
        )}
      </defs>
      <path
        d="M25.946 44.938c-.664.845-2.021.375-2.021-.698V33.937a2.26 2.26 0 0 0-2.262-2.262H10.287c-.92 0-1.456-1.04-.92-1.788l7.48-10.471c1.07-1.497 0-3.578-1.842-3.578H1.237c-.92 0-1.456-1.04-.92-1.788L10.013.474c.214-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.471c-1.07 1.498 0 3.579 1.842 3.579h11.377c.943 0 1.473 1.088.89 1.83L25.947 44.94z"
        fill={`url(#${gradId})`}
        filter={glow ? `url(#${filterId})` : undefined}
      />
      {/* Precision inner core highlight accent */}
      <path
        d="M23.925 33.937a2.26 2.26 0 0 1 2.262 2.262v4.8l17.2-22.6-11.377-.001c-1.842 0-2.912-2.081-1.842-3.579l7.48-10.471H10.933L2.8 16.5h14.7c1.842 0 2.912 2.081 1.842 3.578l-7.48 10.471c-.24.336-.33.72-.27 1.07h12.333z"
        stroke="rgba(251, 247, 238, 0.35)"
        strokeWidth="0.75"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
};

export const PhishtraBrandHeader: React.FC<{
  size?: number;
  subtitle?: string;
  badge?: string;
}> = ({ size = 26, subtitle, badge }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
    <PhishtraBrandLogo size={size} variant="purple" glow />
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span
          style={{
            fontFamily: "'Inter', sans-serif",
            fontWeight: 800,
            fontSize: '15px',
            letterSpacing: '0.06em',
            color: 'var(--pg-sand-beige, #fbf7ee)',
            textTransform: 'uppercase',
          }}
        >
          PHISHTRA
        </span>
        {badge && (
          <span
            style={{
              fontSize: '10px',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '999px',
              background: 'rgba(134, 59, 255, 0.18)',
              color: 'var(--pg-electric-purple-light, #a855f7)',
              border: '1px solid rgba(134, 59, 255, 0.35)',
              letterSpacing: '0.05em',
            }}
          >
            {badge}
          </span>
        )}
      </div>
      {subtitle && (
        <span
          style={{
            fontSize: '11px',
            fontWeight: 500,
            color: 'var(--pg-sand-muted, #d5c7b3)',
            letterSpacing: '0.02em',
          }}
        >
          {subtitle}
        </span>
      )}
    </div>
  </div>
);
