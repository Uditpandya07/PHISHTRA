import React from 'react';

export interface IllustrationProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

/**
 * Bespoke Architectural & Technical Blueprint SVG Illustrations
 * Crisp 1.25px vector linework with registration crosshairs and Signal Orange accents.
 * Zero external assets, zero emojis, 100% CSP-compliant.
 */

export const BlueprintShieldIllustration: React.FC<IllustrationProps> = ({ size = 96, className = '', animated = false }) => (
  <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className} style={{ animation: animated ? 'pulse 3s infinite ease-in-out' : undefined }}>
    {/* Architectural grid frame */}
    <rect x="8" y="8" width="80" height="80" stroke="var(--pg-border, rgba(244, 241, 234, 0.12))" strokeWidth="1" strokeDasharray="3 3" />
    <path d="M4 16H12M8 12V20M84 16H92M88 12V20M4 80H12M8 76V84M84 80H92M88 76V84" stroke="var(--pg-text-muted, #7e7a70)" strokeWidth="1" />
    {/* Outer shield geometry */}
    <path
      d="M48 16L24 25V46C24 62.5 34.2 76.6 48 81C61.8 76.6 72 62.5 72 46V25L48 16Z"
      fill="var(--pg-bg-elevated, #21211e)"
      stroke="var(--pg-border-strong, rgba(244, 241, 234, 0.18))"
      strokeWidth="1.5"
    />
    {/* Inner precision shield */}
    <path
      d="M48 23L31 29.5V46C31 58.6 38.3 69.5 48 73.2C57.7 69.5 65 58.6 65 46V29.5L48 23Z"
      fill="rgba(0, 240, 181, 0.08)"
      stroke="#00f0b5"
      strokeWidth="1.25"
    />
    {/* Checkmark / Signal node */}
    <path d="M40 48L45.5 53.5L57 41" stroke="#00f0b5" strokeWidth="2.2" strokeLinecap="square" />
    <circle cx="48" cy="16" r="2.5" fill="#ff4d00" />
  </svg>
);

export const OfflineVaultIllustration: React.FC<IllustrationProps> = ({ size = 96, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
    <circle cx="48" cy="48" r="38" stroke="var(--pg-border, rgba(244, 241, 234, 0.12))" strokeWidth="1" strokeDasharray="4 4" />
    <rect x="24" y="28" width="48" height="40" rx="2" fill="var(--pg-bg-elevated, #21211e)" stroke="var(--pg-border-strong, rgba(244, 241, 234, 0.18))" strokeWidth="1.5" />
    <rect x="30" y="34" width="36" height="28" rx="1" fill="#111110" stroke="var(--pg-border, rgba(244, 241, 234, 0.12))" strokeWidth="1" />
    {/* Padlock / Vault dial */}
    <circle cx="48" cy="48" r="9" stroke="#00f0b5" strokeWidth="1.75" />
    <circle cx="48" cy="48" r="3" fill="#00f0b5" />
    <path d="M48 39V36M48 60V57M39 48H36M60 48H57" stroke="var(--pg-text-muted, #7e7a70)" strokeWidth="1.5" />
    {/* Severed cloud connection indicator */}
    <path d="M14 22L22 14M74 82L82 74" stroke="#ff4d00" strokeWidth="1.5" />
  </svg>
);

export const InterceptionCrosshairIllustration: React.FC<IllustrationProps> = ({ size = 96, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
    <circle cx="48" cy="48" r="34" stroke="rgba(229, 57, 53, 0.35)" strokeWidth="1.25" />
    <circle cx="48" cy="48" r="22" stroke="#e53935" strokeWidth="1.25" strokeDasharray="3 3" />
    <circle cx="48" cy="48" r="8" fill="rgba(229, 57, 53, 0.12)" stroke="#e53935" strokeWidth="1.75" />
    <path d="M48 8V22M48 74V88M8 48H22M74 48H88" stroke="#e53935" strokeWidth="1.5" />
    <rect x="46.5" y="46.5" width="3" height="3" fill="#e53935" />
  </svg>
);

export const SignalWaveformIllustration: React.FC<IllustrationProps> = ({ size = 96, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true" className={className}>
    <rect x="12" y="20" width="72" height="56" rx="2" fill="var(--pg-bg-elevated, #21211e)" stroke="var(--pg-border-strong, rgba(244, 241, 234, 0.18))" strokeWidth="1.25" />
    <line x1="12" y1="48" x2="84" y2="48" stroke="var(--pg-border, rgba(244, 241, 234, 0.12))" strokeWidth="1" />
    <path
      d="M18 48H28L34 32L42 64L50 26L58 58L64 42L70 48H78"
      stroke="#00f0b5"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
    <circle cx="50" cy="26" r="2.5" fill="#00f0b5" />
    <circle cx="42" cy="64" r="2.5" fill="#ff4d00" />
  </svg>
);

export const EmptyArchiveIllustration: React.FC<IllustrationProps> = ({ size = 64, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
    <rect x="10" y="14" width="44" height="36" rx="2" stroke="var(--pg-border-strong, rgba(244, 241, 234, 0.18))" strokeWidth="1.25" strokeDasharray="3 3" />
    <line x1="18" y1="26" x2="46" y2="26" stroke="var(--pg-border-strong, rgba(244, 241, 234, 0.18))" strokeWidth="1.25" />
    <line x1="18" y1="34" x2="38" y2="34" stroke="var(--pg-border, rgba(244, 241, 234, 0.12))" strokeWidth="1.25" />
    <circle cx="48" cy="44" r="8" fill="var(--pg-bg-surface, #181816)" stroke="#ff4d00" strokeWidth="1.25" />
    <path d="M45 44H51M48 41V47" stroke="#ff4d00" strokeWidth="1.25" />
  </svg>
);
