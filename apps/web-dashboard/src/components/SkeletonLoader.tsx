import React from 'react';

interface SkeletonLoaderProps {
  variant?: 'text' | 'card' | 'table';
  lines?: number;
  height?: string | number;
  style?: React.CSSProperties;
}

export default function SkeletonLoader({
  variant = 'text',
  lines = 3,
  height,
  style
}: SkeletonLoaderProps) {
  const itemHeight = height || (variant === 'card' ? 120 : 16);

  if (variant === 'card') {
    return (
      <div 
        className="pulse-glow" 
        style={{
          width: '100%',
          height: itemHeight,
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px dashed var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 12,
          padding: 24,
          ...style
        }}
      >
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(255, 255, 255, 0.05)' }} />
        <div style={{ width: '60%', height: '12px', background: 'rgba(255, 255, 255, 0.05)' }} />
        <div style={{ width: '40%', height: '8px', background: 'rgba(255, 255, 255, 0.03)' }} />
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%', ...style }} className="pulse-glow">
        <div style={{ display: 'flex', gap: 16, borderBottom: '1px solid var(--border-color)', paddingBottom: 12 }}>
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} style={{ flex: 1, height: '14px', background: 'rgba(255, 255, 255, 0.06)' }} />
          ))}
        </div>
        {Array.from({ length: lines }).map((_, rowIdx) => (
          <div key={rowIdx} style={{ display: 'flex', gap: 16, padding: '12px 0', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
            {Array.from({ length: 4 }).map((_, colIdx) => (
              <div 
                key={colIdx} 
                style={{ 
                  flex: 1, 
                  height: '12px', 
                  background: colIdx === 0 ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.02)',
                  width: colIdx === 0 ? '70%' : '100%' 
                }} 
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', ...style }} className="pulse-glow">
      {Array.from({ length: lines }).map((_, idx) => (
        <div 
          key={idx} 
          style={{ 
            width: idx === lines - 1 ? '70%' : '100%', 
            height: itemHeight, 
            background: 'rgba(255, 255, 255, 0.04)' 
          }} 
        />
      ))}
    </div>
  );
}
