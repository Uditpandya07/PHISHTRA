import { useEffect, useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';

export default function BackgroundAtmosphere() {
  const containerRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll();

  // Optimized Scroll-Coupled Ambient Color Halos traversing the screen
  const orbY1 = useTransform(scrollYProgress, [0, 0.5, 1], ['-10%', '40%', '90%']);
  const orbY2 = useTransform(scrollYProgress, [0, 0.5, 1], ['20%', '75%', '15%']);
  const orbY3 = useTransform(scrollYProgress, [0, 0.5, 1], ['75%', '15%', '60%']);
  const orbY4 = useTransform(scrollYProgress, [0, 0.5, 1], ['45%', '90%', '35%']);

  useEffect(() => {
    let mouseX = -1000;
    let mouseY = -1000;
    let ticking = false;

    const handleMouseMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;

      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          if (spotlightRef.current) {
            const mask = `radial-gradient(circle 320px at ${mouseX}px ${mouseY}px, rgba(0,0,0,1) 0%, rgba(0,0,0,0.4) 50%, rgba(0,0,0,0) 80%)`;
            spotlightRef.current.style.webkitMaskImage = mask;
            spotlightRef.current.style.maskImage = mask;
            spotlightRef.current.style.opacity = '1';
          }
          ticking = false;
        });
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        maxWidth: '100vw',
        maxHeight: '100vh',
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        background: '#080A19',
        transform: 'translateZ(0)',
      }}
    >
      {/* 1. Ambient Cyber Threat Grid Matrix (Base Layer) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `
            linear-gradient(to right, rgba(0, 240, 255, 0.06) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(0, 240, 255, 0.06) 1px, transparent 1px)
          `,
          backgroundSize: '48px 48px',
          opacity: 0.7,
        }}
      />

      {/* 2. Hardware-Accelerated Ambient Nebula Video Plate */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          willChange: 'transform',
          transform: 'translateZ(0)',
        }}
      >
        <video
          autoPlay
          loop
          muted
          playsInline
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: 0.45,
            filter: 'contrast(1.1)',
          }}
          src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260813_092641_de52eb87-daf2-41db-92cb-7a56eae012a5.mp4"
        />

        {/* 3. Floating Volumetric Ambient Motion Orbs */}
        {/* Orb 1: Electric Cyan Core */}
        <motion.div
          style={{
            position: 'absolute',
            left: '10%',
            top: orbY1,
            width: '750px',
            height: '750px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(0, 240, 255, 0.22) 0%, rgba(0, 240, 255, 0.05) 45%, transparent 70%)',
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        />

        {/* Orb 2: Ultraviolet Deep Space Halo */}
        <motion.div
          style={{
            position: 'absolute',
            right: '5%',
            top: orbY2,
            width: '850px',
            height: '850px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(121, 40, 202, 0.20) 0%, rgba(121, 40, 202, 0.05) 50%, transparent 75%)',
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        />

        {/* Orb 3: Electric Magenta Glow */}
        <motion.div
          style={{
            position: 'absolute',
            left: '35%',
            top: orbY3,
            width: '700px',
            height: '700px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(236, 72, 153, 0.16) 0%, rgba(121, 40, 202, 0.06) 45%, transparent 70%)',
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        />

        {/* Orb 4: Secondary Cyan Core */}
        <motion.div
          style={{
            position: 'absolute',
            right: '25%',
            top: orbY4,
            width: '800px',
            height: '800px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(0, 240, 255, 0.18) 0%, rgba(0, 240, 255, 0.04) 50%, transparent 75%)',
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        />
      </div>

      {/* 3. Cyber Threat Radar Spotlight Canvas */}
      <div
        ref={spotlightRef}
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0,
          transition: 'opacity 0.3s ease',
          willChange: 'mask-image, -webkit-mask-image',
        }}
      >
        {/* Cyber Threat Radar Grid Matrix */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `
              linear-gradient(to right, rgba(0, 240, 255, 0.12) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(0, 240, 255, 0.12) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px',
          }}
        />

        {/* Sweeping Radar Beam */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: '600px',
            height: '600px',
            marginTop: '-300px',
            marginLeft: '-300px',
            borderRadius: '50%',
            border: '1px solid rgba(0, 240, 255, 0.25)',
            background: 'conic-gradient(from 0deg, rgba(0, 240, 255, 0.25) 0deg, transparent 60deg, transparent 360deg)',
            animation: 'scan 6s linear infinite',
            transformOrigin: 'center center',
          }}
        />

        {/* Glowing Threat Radar Nodes */}
        <div style={{ position: 'absolute', top: '25%', left: '30%', width: '8px', height: '8px', borderRadius: '50%', background: '#ff4d4d', boxShadow: '0 0 12px #ff4d4d' }} />
        <div style={{ position: 'absolute', top: '65%', left: '70%', width: '8px', height: '8px', borderRadius: '50%', background: '#ff4d4d', boxShadow: '0 0 12px #ff4d4d' }} />
        <div style={{ position: 'absolute', top: '40%', left: '60%', width: '8px', height: '8px', borderRadius: '50%', background: '#00f0ff', boxShadow: '0 0 12px #00f0ff' }} />
        <div style={{ position: 'absolute', top: '80%', left: '20%', width: '8px', height: '8px', borderRadius: '50%', background: '#00f0ff', boxShadow: '0 0 12px #00f0ff' }} />
      </div>



      {/* 5. Architectural Container Guide Lines with Node Dots */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 'max(24px, calc(50% - 38rem))',
          width: '1px',
          backgroundColor: 'rgba(255, 255, 255, 0.05)',
        }}
        className="hidden md:block"
      >
        <div style={{ position: 'absolute', top: '20%', left: '-3px', width: '7px', height: '7px', borderRadius: '50%', background: 'rgba(0, 240, 255, 0.6)', boxShadow: '0 0 8px rgba(0, 240, 255, 0.8)' }} />
        <div style={{ position: 'absolute', top: '60%', left: '-3px', width: '7px', height: '7px', borderRadius: '50%', background: 'rgba(0, 240, 255, 0.6)', boxShadow: '0 0 8px rgba(0, 240, 255, 0.8)' }} />
      </div>

      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 'max(24px, calc(50% - 38rem))',
          width: '1px',
          backgroundColor: 'rgba(255, 255, 255, 0.05)',
        }}
        className="hidden md:block"
      >
        <div style={{ position: 'absolute', top: '35%', right: '-3px', width: '7px', height: '7px', borderRadius: '50%', background: 'rgba(0, 240, 255, 0.6)', boxShadow: '0 0 8px rgba(0, 240, 255, 0.8)' }} />
        <div style={{ position: 'absolute', top: '75%', right: '-3px', width: '7px', height: '7px', borderRadius: '50%', background: 'rgba(0, 240, 255, 0.6)', boxShadow: '0 0 8px rgba(0, 240, 255, 0.8)' }} />
      </div>

      {/* Additional Inner Framing Lines */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 'max(24px, calc(50% - 20rem))',
          width: '1px',
          backgroundColor: 'rgba(255, 255, 255, 0.03)',
        }}
        className="hidden lg:block"
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 'max(24px, calc(50% - 20rem))',
          width: '1px',
          backgroundColor: 'rgba(255, 255, 255, 0.03)',
        }}
        className="hidden lg:block"
      />
    </div>
  );
}
