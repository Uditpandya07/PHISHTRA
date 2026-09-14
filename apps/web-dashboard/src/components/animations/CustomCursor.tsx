import { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';

export default function CustomCursor() {
  const cursorX = useMotionValue(-100);
  const cursorY = useMotionValue(-100);

  const springConfig = { damping: 25, stiffness: 400 };
  const smoothX = useSpring(cursorX, springConfig);
  const smoothY = useSpring(cursorY, springConfig);

  const [isHovering, setIsHovering] = useState(false);

  useEffect(() => {
    let ticking = false;

    const updateMousePosition = (e: MouseEvent) => {
      const clientX = e.clientX;
      const clientY = e.clientY;

      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          cursorX.set(clientX);
          cursorY.set(clientY);
          ticking = false;
        });
      }
    };

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target) return;
      const isInteractive = Boolean(
        target.tagName === 'A' || 
        target.tagName === 'BUTTON' ||
        target.closest('a') ||
        target.closest('button') ||
        target.classList.contains('magnetic')
      );
      setIsHovering((prev) => (prev !== isInteractive ? isInteractive : prev));
    };

    window.addEventListener('mousemove', updateMousePosition, { passive: true });
    window.addEventListener('mouseover', handleMouseOver, { passive: true });

    return () => {
      window.removeEventListener('mousemove', updateMousePosition);
      window.removeEventListener('mouseover', handleMouseOver);
    };
  }, [cursorX, cursorY]);

  return (
    <>
      <motion.div
        style={{
          position: 'fixed',
          top: -4,
          left: -4,
          x: cursorX,
          y: cursorY,
          width: '8px',
          height: '8px',
          backgroundColor: 'var(--primary)',
          borderRadius: '50%',
          pointerEvents: 'none',
          zIndex: 9999,
          scale: isHovering ? 0 : 1,
          willChange: 'transform',
        }}
      />
      <motion.div
        style={{
          position: 'fixed',
          top: -20,
          left: -20,
          x: smoothX,
          y: smoothY,
          width: '40px',
          height: '40px',
          border: '1px solid var(--primary)',
          borderRadius: '50%',
          pointerEvents: 'none',
          zIndex: 9998,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isHovering ? 'var(--primary-glow)' : 'transparent',
          scale: isHovering ? 1.4 : 1,
          willChange: 'transform',
        }}
      />
    </>
  );
}
