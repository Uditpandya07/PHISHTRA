import React, { useEffect, useRef, useState } from 'react';

/**
 * DecryptedText — Inspired by ReactBits DecryptedText.
 * Scrambles characters briefly before locking into the final string,
 * giving telemetry labels and verdicts a tactile instrument readout feel.
 */
export const DecryptedText: React.FC<{
  text: string;
  speed?: number;
  className?: string;
  triggerOnHover?: boolean;
}> = ({ text, speed = 22, className = '', triggerOnHover = false }) => {
  const [display, setDisplay] = useState(text);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/._-';
  const intervalRef = useRef<number | null>(null);

  const runScramble = () => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(text);
      return;
    }
    if (intervalRef.current) window.clearInterval(intervalRef.current);
    let iteration = 0;
    intervalRef.current = window.setInterval(() => {
      setDisplay(
        text
          .split('')
          .map((char, index) => {
            if (char === ' ') return ' ';
            if (index < iteration) return text[index];
            return chars[Math.floor(Math.random() * chars.length)];
          })
          .join('')
      );
      iteration += 1 / 2;
      if (iteration >= text.length) {
        if (intervalRef.current) window.clearInterval(intervalRef.current);
        setDisplay(text);
      }
    }, speed);
  };

  useEffect(() => {
    runScramble();
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [text]);

  return (
    <span
      className={className}
      onMouseEnter={triggerOnHover ? runScramble : undefined}
    >
      {display}
    </span>
  );
};

/**
 * SpotlightCard — Inspired by ReactBits SpotlightCard.
 * Projects a subtle, cursor-tracking warm spotlight onto crisp 1px architectural panels.
 */
export const SpotlightCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}> = ({ children, className = '', style, onClick }) => {
  const cardRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--spot-x', '-999px');
    el.style.setProperty('--spot-y', '-999px');
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
      style={style}
      className={`tactile-card ${className}`}
    >
      {children}
    </div>
  );
};

/**
 * CountUpNumber — Smooth tabular-nums readout counter.
 */
export const CountUpNumber: React.FC<{
  value: number;
  durationMs?: number;
  className?: string;
}> = ({ value, durationMs = 450, className = '' }) => {
  const [current, setCurrent] = useState(value);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setCurrent(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCurrent(Math.round(value * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs]);

  return <span className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>{current}</span>;
};

/**
 * SegmentedMeter — Physical hardware 20-tick LED bar gauge.
 */
export const SegmentedMeter: React.FC<{
  percent: number;
  tone: 'safe' | 'caution' | 'danger' | 'signal';
  segments?: number;
}> = ({ percent, tone, segments = 20 }) => {
  const activeCount = Math.round((Math.max(0, Math.min(100, percent)) / 100) * segments);
  const toneColor = {
    safe: 'var(--pg-safe)',
    caution: 'var(--pg-caution)',
    danger: 'var(--pg-danger-bright)',
    signal: 'var(--pg-signal)',
  }[tone];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${segments}, 1fr)`,
        gap: '3px',
        width: '100%',
      }}
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: segments }).map((_, i) => {
        const active = i < activeCount;
        return (
          <span
            key={i}
            style={{
              height: '6px',
              borderRadius: '1px',
              background: active ? toneColor : 'var(--pg-border)',
              transition: `background-color 0.2s ease ${i * 12}ms`,
            }}
          />
        );
      })}
    </div>
  );
};
