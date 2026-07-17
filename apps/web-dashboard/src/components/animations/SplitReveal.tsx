import { useEffect, useRef } from 'react';

interface SplitRevealProps {
  children: string;
  className?: string;
  style?: React.CSSProperties;
  stagger?: number;
}

export default function SplitReveal({ children, className, style, stagger = 0.08 }: SplitRevealProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    
    const words = containerRef.current.querySelectorAll('.split-word');
    
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          words.forEach((word, i) => {
            (word as HTMLElement).style.animation = `fade-rise 0.8s ease-out ${i * stagger}s both`;
          });
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    
    observer.observe(containerRef.current);
    
    return () => observer.disconnect();
  }, [stagger]);

  return (
    <div ref={containerRef} className={className} style={style}>
      {children.split(' ').map((word, i) => (
        <span 
          key={i} 
          style={{ 
            display: 'inline-block', 
            overflow: 'hidden',
            verticalAlign: 'bottom',
            marginRight: '0.25em'
          }}
        >
          <span 
            className="split-word" 
            style={{ 
              display: 'inline-block', 
              opacity: 0, 
              transform: 'translateY(28px)' 
            }}
          >
            {word}
          </span>
        </span>
      ))}
    </div>
  );
}
