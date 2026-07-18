import { useEffect, useRef } from 'react';
import VanillaTilt from 'vanilla-tilt';

export function useTilt<T extends HTMLElement = HTMLDivElement>(options: any = {}) {
  const ref = useRef<T>(null);

  useEffect(() => {
    // Disable on mobile
    if (window.innerWidth < 768) return;
    if (!ref.current) return;

    VanillaTilt.init(ref.current, {
      max: 8,
      speed: 400,
      glare: true,
      'max-glare': 0.08,
      perspective: 1000,
      scale: 1.02,
      ...options,
    });

    const el = ref.current;
    return () => {
      // @ts-ignore
      if (el.vanillaTilt) el.vanillaTilt.destroy();
    };
  }, [options]);

  return ref;
}
