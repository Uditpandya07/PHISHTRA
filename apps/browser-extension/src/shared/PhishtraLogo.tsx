import React from 'react';

export interface PhishtraLogoProps {
  size?: number;
  className?: string;
  glow?: boolean;
  variant?: 'cyan' | 'mint' | 'signal' | 'safe' | 'danger' | 'ink' | 'purple' | 'emerald' | 'coral' | 'sand';
  useImage?: boolean;
}

/**
 * Official Phishtra Hexagonal Circuit Shield Emblem
 * Recreated with mathematical precision from the master brand assets in c:\Phishtra\branding.
 * Hexagonal architectural frame, radiating PCB bus traces, diamond nodal vias, and center split-shield.
 */
export const PhishtraBrandLogo: React.FC<PhishtraLogoProps> = ({
  size = 32,
  className = '',
  glow = true,
  variant = 'cyan',
  useImage = false,
}) => {
  const id = React.useId();
  const gradId = `phishtra-hex-${id}`;
  const glowId = `phishtra-glow-${id}`;

  // If useImage is requested or available via extension runtime URL
  if (useImage) {
    const iconUrl = typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('assets/brand/phishtra-icon-only.png')
      : '/assets/brand/phishtra-icon-only.png';

    return (
      <img
        src={iconUrl}
        alt="Phishtra Official Logo"
        width={size}
        height={size}
        className={`phishtra-brand-logo-img ${className}`}
        style={{
          display: 'inline-block',
          verticalAlign: 'middle',
          objectFit: 'contain',
          borderRadius: '4px',
          filter: glow ? 'drop-shadow(0 2px 8px rgba(0, 240, 181, 0.4))' : undefined,
          flexShrink: 0,
        }}
      />
    );
  }

  // Canonical Phishtra Brand Palettes
  type PaletteItem = { main: string; glow: string; dark: string; line: string };
  const fallbackPalette: PaletteItem = { main: '#00e1ff', glow: 'rgba(0, 240, 181, 0.45)', dark: '#061a16', line: '#ffffff' };
  const paletteMap: Record<string, PaletteItem> = {
    cyan:    { main: '#00e1ff', glow: 'rgba(0, 240, 181, 0.45)', dark: '#061a16', line: '#ffffff' },
    mint:    { main: '#2ead6b', glow: 'rgba(46, 173, 107, 0.45)', dark: '#081c12', line: '#e8f7ee' },
    safe:    { main: '#00e1ff', glow: 'rgba(0, 240, 181, 0.45)', dark: '#061a16', line: '#ffffff' },
    signal:  { main: '#ff4d00', glow: 'rgba(255, 77, 0, 0.45)',   dark: '#210a02', line: '#fff0eb' },
    danger:  { main: '#e53935', glow: 'rgba(229, 57, 53, 0.5)',   dark: '#210505', line: '#ffebee' },
    coral:   { main: '#ff524f', glow: 'rgba(255, 82, 79, 0.45)',  dark: '#210606', line: '#ffebee' },
    purple:  { main: '#00e1ff', glow: 'rgba(0, 240, 181, 0.45)', dark: '#061a16', line: '#ffffff' }, // Remapped to real brand cyan
    emerald: { main: '#00e1ff', glow: 'rgba(0, 240, 181, 0.45)', dark: '#061a16', line: '#ffffff' },
    ink:     { main: '#f4f1ea', glow: 'rgba(244, 241, 234, 0.2)', dark: '#181816', line: '#c4bfb3' },
    sand:    { main: '#c4bfb3', glow: 'rgba(196, 191, 179, 0.2)', dark: '#181816', line: '#f4f1ea' },
  };

  const p: PaletteItem = (variant && paletteMap[variant]) ? paletteMap[variant]! : fallbackPalette;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`phishtra-brand-logo ${className}`}
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        flexShrink: 0,
        filter: glow ? `drop-shadow(0 0 6px ${p.glow})` : undefined,
      }}
      aria-label="Phishtra Official Logo"
    >
      <defs>
        <linearGradient id={gradId} x1="50" y1="6" x2="50" y2="94" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={p.main} />
          <stop offset="100%" stopColor={p.main} stopOpacity="0.85" />
        </linearGradient>
        <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      {/* Hexagon Outer Frame */}
      <polygon
        points="50,6 88.1,28 88.1,72 50,94 11.9,72 11.9,28"
        stroke={p.main}
        strokeWidth="2.5"
        strokeLinejoin="round"
        fill="#080e18"
      />

      {/* Hexagon Middle Bevel Frame */}
      <polygon
        points="50,11 83.8,30.5 83.8,69.5 50,89 16.2,69.5 16.2,30.5"
        stroke={p.main}
        strokeWidth="1.2"
        strokeOpacity="0.6"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Hexagon Inner Conduit Frame */}
      <polygon
        points="50,16 79.5,33 79.5,67 50,84 20.5,67 20.5,33"
        stroke={p.main}
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Central Radiating Circuit Traces (PCB Bus Lines) */}
      {/* Top Vertical Conduits */}
      <line x1="50" y1="16" x2="50" y2="36" stroke={p.line} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="46" y1="20" x2="46" y2="35" stroke={p.main} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="54" y1="20" x2="54" y2="35" stroke={p.main} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="42" y1="25" x2="42" y2="34" stroke={p.line} strokeWidth="1" strokeLinecap="round" />
      <line x1="58" y1="25" x2="58" y2="34" stroke={p.line} strokeWidth="1" strokeLinecap="round" />

      {/* Bottom Vertical Conduits */}
      <line x1="50" y1="64" x2="50" y2="84" stroke={p.line} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="46" y1="65" x2="46" y2="80" stroke={p.main} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="54" y1="65" x2="54" y2="80" stroke={p.main} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="42" y1="66" x2="42" y2="75" stroke={p.line} strokeWidth="1" strokeLinecap="round" />
      <line x1="58" y1="66" x2="58" y2="75" stroke={p.line} strokeWidth="1" strokeLinecap="round" />

      {/* Left Radiating Angled Traces */}
      <path d="M23 37 L33 42 L37 42" stroke={p.main} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M22 50 L35 50" stroke={p.line} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M23 63 L33 58 L37 58" stroke={p.main} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M28 30 L36 38" stroke={p.line} strokeWidth="1.2" strokeLinecap="round" />
      <path d="M28 70 L36 62" stroke={p.line} strokeWidth="1.2" strokeLinecap="round" />

      {/* Right Radiating Angled Traces */}
      <path d="M77 37 L67 42 L63 42" stroke={p.main} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M78 50 L65 50" stroke={p.line} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M77 63 L67 58 L63 58" stroke={p.main} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M72 30 L64 38" stroke={p.line} strokeWidth="1.2" strokeLinecap="round" />
      <path d="M72 70 L64 62" stroke={p.line} strokeWidth="1.2" strokeLinecap="round" />

      {/* Diamond and Circle Vias / Nodes */}
      <polygon points="50,17 52,19 50,21 48,19" fill={p.main} />
      <polygon points="50,81 52,83 50,85 48,83" fill={p.main} />
      <polygon points="34,32 36,34 34,36 32,34" fill={p.main} />
      <polygon points="66,32 68,34 66,36 64,34" fill={p.main} />
      <polygon points="34,68 36,66 34,64 32,66" fill={p.main} />
      <polygon points="66,68 68,66 66,64 64,66" fill={p.main} />
      <circle cx="25" cy="50" r="1.5" fill={p.line} />
      <circle cx="75" cy="50" r="1.5" fill={p.line} />
      <circle cx="28" cy="38" r="1.2" fill={p.main} />
      <circle cx="72" cy="38" r="1.2" fill={p.main} />
      <circle cx="28" cy="62" r="1.2" fill={p.main} />
      <circle cx="72" cy="62" r="1.2" fill={p.main} />

      {/* Center Phishtra Shield Emblem (Split 3D Geometry) */}
      {/* Outer Shield Glow Frame */}
      <path
        d="M50 36 L63 41 C63 52 57 60 50 64 C43 60 37 52 37 41 Z"
        stroke={p.main}
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="#040a12"
      />

      {/* Inner Shield Left Half (Darker Shading) */}
      <path
        d="M50 38.5 L40 42.5 C40 51.5 45 58 50 61.5 Z"
        fill="#07141f"
      />

      {/* Inner Shield Right Half (Lighter / Highlight Shading) */}
      <path
        d="M50 38.5 L60 42.5 C60 51.5 55 58 50 61.5 Z"
        fill="#0d2538"
      />

      {/* Shield Center Seam / Ridge */}
      <line x1="50" y1="38.5" x2="50" y2="61.5" stroke={p.main} strokeWidth="1.2" strokeOpacity="0.8" />
    </svg>
  );
};

export const PhishtraBrandHeader: React.FC<{
  size?: number;
  subtitle?: string;
  badge?: string;
  useImage?: boolean;
}> = ({ size = 28, subtitle = 'OFFLINE PROTECTION', badge, useImage = false }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
    <div
      style={{
        width: size + 10,
        height: size + 10,
        display: 'grid',
        placeItems: 'center',
        border: '1px solid rgba(0, 240, 181, 0.25)',
        background: '#080e18',
        borderRadius: '6px',
        boxShadow: '0 0 12px rgba(0, 240, 181, 0.15)',
        flexShrink: 0,
      }}
    >
      <PhishtraBrandLogo size={size} variant="cyan" useImage={useImage} glow />
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span
          style={{
            fontFamily: 'var(--pg-font-display, "Space Grotesk", sans-serif)',
            fontSize: Math.max(16, Math.round(size * 0.65)),
            fontWeight: 800,
            letterSpacing: '0.1em',
            color: 'var(--pg-text-primary, #f4f1ea)',
            lineHeight: 1,
            textTransform: 'uppercase',
          }}
        >
          PHISHTRA
        </span>
        {badge && (
          <span
            style={{
              fontFamily: 'var(--pg-font-mono, "JetBrains Mono", monospace)',
              fontSize: '9.5px',
              fontWeight: 700,
              letterSpacing: '0.08em',
              padding: '2px 7px',
              borderRadius: '2px',
              background: 'rgba(0, 240, 181, 0.12)',
              border: '1px solid rgba(0, 240, 181, 0.35)',
              color: '#00e1ff',
              textTransform: 'uppercase',
            }}
          >
            {badge}
          </span>
        )}
      </div>
      {subtitle && (
        <span
          style={{
            fontFamily: 'var(--pg-font-mono, "JetBrains Mono", monospace)',
            fontSize: '9.5px',
            color: '#00e1ff',
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            fontWeight: 600,
            opacity: 0.85,
          }}
        >
          {subtitle}
        </span>
      )}
    </div>
  </div>
);

/**
 * Full Phishtra Wordmark Banner
 * Displays the high-resolution master brand mark (hex shield + wordmark + subtitle).
 */
export const PhishtraFullBrandBanner: React.FC<{
  width?: number | string;
  className?: string;
}> = ({ width = 280, className = '' }) => {
  const logoUrl = typeof chrome !== 'undefined' && chrome.runtime?.getURL
    ? chrome.runtime.getURL('assets/brand/phishtra-logo-full.png')
    : '/assets/brand/phishtra-logo-full.png';

  return (
    <div
      className={`phishtra-full-brand-banner ${className}`}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <img
        src={logoUrl}
        alt="Phishtra — Offline Protection"
        style={{
          width,
          maxWidth: '100%',
          height: 'auto',
          display: 'block',
          filter: 'drop-shadow(0 4px 16px rgba(0, 240, 181, 0.25))',
        }}
      />
    </div>
  );
};
