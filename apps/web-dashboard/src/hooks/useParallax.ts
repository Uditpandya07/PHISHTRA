import { useEffect, useRef } from 'react';

export function useParallax<T extends HTMLElement = HTMLDivElement>(speed: number) {
  const ref = useRef<T>(null);

  useEffect(() => {
    // Disable on mobile for performance
    if (window.innerWidth < 768) return;
    
    let animationFrameId: number;
    let lastScrollY = window.scrollY;

    const handleScroll = () => {
      if (!ref.current) return;
      
      // Use requestAnimationFrame for smooth 60fps updates
      animationFrameId = requestAnimationFrame(() => {
        const currentScrollY = window.scrollY;
        // Only update if scroll position changed
        if (currentScrollY !== lastScrollY) {
          ref.current!.style.transform = `translateY(${currentScrollY * speed}px)`;
          lastScrollY = currentScrollY;
        }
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
