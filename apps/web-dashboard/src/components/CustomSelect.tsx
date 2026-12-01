import React, { useState, useRef, useEffect } from 'react';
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
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedOption = options?.find((o) => o.value === value) || options?.[0];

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
        ref={wrapperRef}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          width: '100%',
        }}
      >
        {options ? (
          <>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                setIsOpen((o) => !o);
                setIsFocused(true);
              }}
              className={`custom-select-control ${className}`}
              style={{
                width: '100%',
                height: '44px',
                padding: '0 40px 0 14px',
                borderRadius: '12px',
                background: isFocused || isOpen
                  ? '#14171a'
                  : isHovered
                  ? 'rgba(255, 255, 255, 0.05)'
                  : '#0d0e10',
                border: isFocused || isOpen
                  ? '1px solid #00e1ff'
                  : error
                  ? '1px solid #ff4d4f'
                  : isHovered
                  ? '1px solid rgba(255, 255, 255, 0.28)'
                  : '1px solid rgba(255, 255, 255, 0.12)',
                boxShadow: isFocused || isOpen
                  ? '0 0 0 3px rgba(0, 225, 255, 0.16)'
                  : 'none',
                color: '#ffffff',
                fontFamily: 'var(--font-sans)',
                fontSize: '13.5px',
                fontWeight: 500,
                textAlign: 'left',
                outline: 'none',
                cursor: disabled ? 'not-allowed' : 'pointer',
                opacity: disabled ? 0.6 : 1,
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                ...style,
              }}
            >
              {selectedOption?.label ?? ''}
            </button>
            {isOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  right: 0,
                  zIndex: 999,
                  background: 'rgba(13, 16, 24, 0.98)',
                  backdropFilter: 'blur(18px)',
                  border: '1px solid rgba(0, 225, 255, 0.3)',
                  borderRadius: '12px',
                  padding: '6px',
                  boxShadow: '0 16px 40px rgba(0, 0, 0, 0.6)',
                  maxHeight: '240px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '3px',
                }}
              >
                {options.map((opt) => {
                  const active = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => {
                        if (opt.disabled) return;
                        onChange?.({ target: { value: opt.value } } as React.ChangeEvent<HTMLSelectElement>);
                        setIsOpen(false);
                        setIsFocused(false);
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '9px 12px',
                        borderRadius: '8px',
                        border: 'none',
                        background: active ? 'rgba(0, 225, 255, 0.16)' : 'transparent',
                        color: opt.disabled ? '#64748b' : active ? '#00e1ff' : '#e2e8f0',
                        fontFamily: 'var(--font-sans)',
                        fontSize: '13px',
                        fontWeight: active ? 600 : 500,
                        cursor: opt.disabled ? 'not-allowed' : 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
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
              ? '1px solid #00e1ff'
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
            ? (options as Array<{ value: string; label: string; disabled?: boolean }>).map((opt) => (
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
        )}

        {/* Custom Chevron Indicator */}
        <div
          style={{
            position: 'absolute',
            right: '14px',
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: isFocused ? '#00e1ff' : isHovered ? '#ffffff' : '#8e8e93',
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
