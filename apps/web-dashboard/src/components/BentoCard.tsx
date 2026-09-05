import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { usePointerGlow } from '../hooks/usePointerGlow';

interface BentoCardProps {
  title?: string;
  subtitle?: string;
  statusLabel?: string;
  statusColor?: 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'muted';
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

const cardVariants = {
  hidden: { opacity: 0, y: 15 },
  visible: { 
    opacity: 1, 
    y: 0,
    transition: { type: "spring" as const, stiffness: 400, damping: 30 }
  }
};

export default function BentoCard({
  title,
  subtitle,
  statusLabel,
  statusColor = 'primary',
  className = '',
  style,
  children
}: BentoCardProps) {
  const getStatusColorHex = (color: string) => {
    switch (color) {
      case 'primary': return 'var(--primary)';
      case 'secondary': return 'var(--secondary)';
      case 'success': return 'var(--success)';
      case 'warning': return 'var(--warning)';
      case 'error': return 'var(--error)';
      default: return 'var(--text-muted)';
    }
  };

  const cardRef = useRef<HTMLDivElement>(null);
  usePointerGlow(cardRef);

  return (
    <motion.div 
      ref={cardRef as any}
      variants={cardVariants}
      className={`liquid-glass spotlight-card ${className}`} 
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: '24px',
        borderRadius: '16px',
        ...style
      }}
    >
      {/* Card Header */}
      {(title || subtitle || statusLabel) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-color)', paddingBottom: 12 }}>
          <div>
            {title && (
              <h3 style={{ 
                fontFamily: 'var(--font-heading)', 
                fontSize: '15px', 
                fontWeight: 700, 
                color: 'var(--text-primary)', 
                letterSpacing: '1px',
                margin: 0
              }}>
                {title}
              </h3>
            )}
            {subtitle && (
              <span style={{ 
                fontFamily: 'var(--font-mono)', 
                fontSize: '10px', 
                color: 'var(--text-muted)',
                textTransform: 'uppercase'
              }}>
                {subtitle}
              </span>
            )}
          </div>
          {statusLabel && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="pulse-glow" style={{ 
                width: 6, 
                height: 6, 
                borderRadius: '50%', 
                background: getStatusColorHex(statusColor) 
              }} />
              <span style={{ 
                fontFamily: 'var(--font-mono)', 
                fontSize: '9px', 
                fontWeight: 700, 
                color: getStatusColorHex(statusColor),
                textTransform: 'uppercase',
                letterSpacing: '0.5px'
              }}>
                [{statusLabel}]
              </span>
            </div>
          )}
        </div>
      )}
      
      {/* Content */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {children}
      </div>
    </motion.div>
  );
}
