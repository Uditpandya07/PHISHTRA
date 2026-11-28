import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface CustomSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  icon?: React.ReactNode;
  options?: SelectOption[];
  error?: string;
  helperText?: string;
  containerStyle?: React.CSSProperties;
}

export default function CustomSelect({
  label,
  icon,
  options,
  children,
  error,
  helperText,
  containerStyle = {},
  style = {},
  disabled,
  value,
  onChange,
  className = '',
  ...rest
}: CustomSelectProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, ...containerStyle }}>
      {label && (
        <label
          style={{
            fontSize: '12px',
            fontWeight: 500,
            color: '#c9c9cd',
            fontFamily: 'var(--font-sans)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {icon && <span style={{ color: 'var(--text-muted)' }}>{icon}</span>}
          {label}
        </label>
      )}

      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          width: '100%',
        }}
      >
        <select
          value={value}
          onChange={onChange}
          disabled={disabled}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          className={`custom-select-control ${className}`}
          style={{
            width: '100%',
            height: '44px',
            padding: '0 40px 0 14px',
            borderRadius: '12px',
            background: isFocused
              ? '#14171a'
              : isHovered
              ? 'rgba(255, 255, 255, 0.05)'
              : '#0d0e10',
            border: isFocused
              ? '1px solid #00f0b5'
              : error
              ? '1px solid #ff4d4f'
              : isHovered
              ? '1px solid rgba(255, 255, 255, 0.28)'
              : '1px solid rgba(255, 255, 255, 0.12)',
            boxShadow: isFocused
              ? '0 0 0 3px rgba(0, 240, 181, 0.18)'
              : 'none',
            color: '#ffffff',
            fontFamily: 'var(--font-sans)',
            fontSize: '13.5px',
            fontWeight: 500,
            outline: 'none',
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.6 : 1,
            appearance: 'none',
            WebkitAppearance: 'none',
            MozAppearance: 'none',
            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            ...style,
          }}
          {...rest}
        >
          {options
            ? options.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                  style={{
                    background: '#191c1f',
                    color: '#ffffff',
                    padding: '10px 14px',
                    fontSize: '13.5px',
                  }}
                >
                  {opt.label}
                </option>
              ))
            : children}
        </select>

        {/* Custom Chevron Indicator */}
        <div
          style={{
            position: 'absolute',
            right: '14px',
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: isFocused ? '#00f0b5' : isHovered ? '#ffffff' : '#8e8e93',
            transition: 'transform 0.2s ease, color 0.2s ease',
            transform: isFocused ? 'rotate(180deg)' : 'rotate(0deg)',
          }}
        >
          <ChevronDown size={16} strokeWidth={2.2} />
        </div>
      </div>

      {error && (
        <span style={{ fontSize: '11.5px', color: '#ff4d4f', marginTop: 2 }}>
          {error}
        </span>
      )}
      {helperText && !error && (
        <span style={{ fontSize: '11.5px', color: '#717173', marginTop: 2 }}>
          {helperText}
        </span>
      )}
    </div>
  );
}
