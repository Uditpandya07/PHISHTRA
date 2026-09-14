import { useEffect, useRef } from 'react';

export function useParallax<T extends HTMLElement = HTMLDivElement>(speed: number) {
  const ref = useRef<T>(null);

  useEffect(() => {
    // Disable on mobile for performance
    if (window.innerWidth < 768) return;
    
    let animationFrameId: number;
    let lastScrollY = window.scrollY;
    let ticking = false;

    const handleScroll = () => {
      if (!ref.current || ticking) return;
      
      ticking = true;
      animationFrameId = requestAnimationFrame(() => {
        const currentScrollY = window.scrollY;
        if (ref.current && currentScrollY !== lastScrollY) {
          ref.current.style.transform = `translate3d(0, ${currentScrollY * speed}px, 0)`;
          lastScrollY = currentScrollY;
        }
        ticking = false;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    
    // Initial position
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [speed]);

  return ref;
}
