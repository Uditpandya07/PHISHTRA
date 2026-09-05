import { useEffect, useState } from 'react';
import { motion, useSpring, useTransform } from 'framer-motion';

interface AnimatedCounterProps {
  value: number;
  direction?: 'up' | 'down';
  className?: string;
  prefix?: string;
  suffix?: string;
}

export default function AnimatedCounter({ 
  value, 
  direction: _direction = 'up',
  className,
  prefix = '',
  suffix = ''
}: AnimatedCounterProps) {
  const [hasMounted, setHasMounted] = useState(false);
  const spring = useSpring(0, {
    mass: 0.8,
    stiffness: 75,
    damping: 15
  });
  
  const displayValue = useTransform(spring, (current) => 
    Math.round(current).toLocaleString()
  );

  useEffect(() => {
    setHasMounted(true);
  }, []);

  useEffect(() => {
    if (hasMounted) {
      spring.set(value);
    }
  }, [value, hasMounted, spring]);

  return (
    <motion.span className={className}>
      {prefix}
      {hasMounted ? <motion.span>{displayValue}</motion.span> : <span>{value.toLocaleString()}</span>}
      {suffix}
    </motion.span>
  );
}
