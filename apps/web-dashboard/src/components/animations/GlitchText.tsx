import React, { useState, useEffect } from 'react';

interface GlitchTextProps {
  children: string;
  className?: string;
  as?: keyof React.JSX.IntrinsicElements;
}

export default function GlitchText({ children, className = '', as: Component = 'span' }: GlitchTextProps) {
  const [isGlitching, setIsGlitching] = useState(false);

  useEffect(() => {
    // Initial glitch on mount
    const timer = setTimeout(() => {
      setIsGlitching(true);
      setTimeout(() => setIsGlitching(false), 850);
    }, 600);
    
    return () => clearTimeout(timer);
  }, []);

  const handleMouseEnter = () => {
    if (isGlitching) return;
    setIsGlitching(true);
    setTimeout(() => setIsGlitching(false), 300);
  };

  return React.createElement(
    Component,
    {
      className: `${className} ${isGlitching ? 'glitching' : ''}`,
      'data-text': children,
      onMouseEnter: handleMouseEnter
    },
    children
  );
}
