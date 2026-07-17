import { useEffect, useRef } from 'react';

interface ScrambleTextProps {
  children: string;
  className?: string;
  triggerOnMount?: boolean;
}

const CHAR_SET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$";

export default function ScrambleText({ children, className, triggerOnMount = false }: ScrambleTextProps) {
  const textRef = useRef<HTMLSpanElement>(null);
  const hasRun = useRef(false);

  useEffect(() => {
    if (!textRef.current) return;
    
    const scramble = () => {
      if (hasRun.current) return;
      hasRun.current = true;
      
      const originalText = children || "";
      const length = originalText.length;
      if (length === 0) return;
      let frame = 0;
      const maxFrames = 30; // ~1 second at 30fps

      const animate = () => {
        let output = "";
        const progress = frame / maxFrames;
        const revealCount = Math.floor(progress * length);

        for (let i = 0; i < length; i++) {
          if (originalText[i] === ' ') {
            output += ' ';
            continue;
          }
          if (i < revealCount) {
            output += originalText[i];
          } else {
            output += CHAR_SET[Math.floor(Math.random() * CHAR_SET.length)];
          }
        }

        if (textRef.current) {
          textRef.current.innerText = output;
        }

        if (frame < maxFrames) {
          frame++;
          setTimeout(() => requestAnimationFrame(animate), 30);
        } else {
          if (textRef.current) textRef.current.innerText = originalText;
        }
      };

      animate();
    };

    if (triggerOnMount) {
      scramble();
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) {
            scramble();
            observer.disconnect();
          }
        },
        { threshold: 0.1 }
      );
      observer.observe(textRef.current);
      return () => observer.disconnect();
    }
  }, [children, triggerOnMount]);

  return (
    <span ref={textRef} className={className}>
      {children}
    </span>
  );
}
