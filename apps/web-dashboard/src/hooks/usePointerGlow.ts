import { useEffect, type RefObject } from 'react';

export function usePointerGlow(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let ticking = false;
    let clientX = 0;
    let clientY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      clientX = e.clientX;
      clientY = e.clientY;

      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          if (el) {
            const rect = el.getBoundingClientRect();
            const x = clientX - rect.left;
            const y = clientY - rect.top;
            el.style.setProperty('--pointer-x', `${x}px`);
            el.style.setProperty('--pointer-y', `${y}px`);
          }
          ticking = false;
        });
      }
    };

    el.addEventListener('pointermove', handlePointerMove as EventListener, { passive: true });
    return () => {
      el.removeEventListener('pointermove', handlePointerMove as EventListener);
    };
  }, [ref]);
}
