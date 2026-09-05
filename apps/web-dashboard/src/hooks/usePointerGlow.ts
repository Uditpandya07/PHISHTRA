import { useEffect, type RefObject } from 'react';

export function usePointerGlow(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      el.style.setProperty('--pointer-x', `${x}px`);
      el.style.setProperty('--pointer-y', `${y}px`);
    };

    el.addEventListener('pointermove', handlePointerMove as EventListener);
    return () => {
      el.removeEventListener('pointermove', handlePointerMove as EventListener);
    };
  }, [ref]);
}
