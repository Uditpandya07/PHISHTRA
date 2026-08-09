import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { Layers, Cookie, FileCode, ShieldAlert } from 'lucide-react';

export default function Scene3Explosion() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end end"]
  });

  // Camera shift into isometric 3D
  const rotateX = useTransform(scrollYProgress, [0, 0.3], [0, 60]);
  const rotateZ = useTransform(scrollYProgress, [0, 0.3], [0, -30]);
  const scale = useTransform(scrollYProgress, [0, 0.3], [1, 0.7]);

  // Layer separation
  const layer1Z = useTransform(scrollYProgress, [0.3, 0.6], [0, 200]);
  const layer2Z = useTransform(scrollYProgress, [0.3, 0.6], [0, 0]);
  const layer3Z = useTransform(scrollYProgress, [0.3, 0.6], [0, -200]);
  const layer4Z = useTransform(scrollYProgress, [0.3, 0.6], [0, -400]);

  // Opacity for layer labels
  const labelOpacity = useTransform(scrollYProgress, [0.5, 0.7], [0, 1]);

  return (
    <div ref={containerRef} style={{ height: '400vh', background: '#050505', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', perspective: '1200px', overflow: 'hidden' }}>
        
        {/* Title */}
        <motion.div style={{ position: 'absolute', top: 80, left: 80, opacity: labelOpacity }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', margin: 0 }}>FORENSIC DECONSTRUCTION</h2>
          <p style={{ fontFamily: 'var(--font-mono)', color: 'var(--secondary)' }}>INSPECTING_PAYLOAD_LAYERS</p>
        </motion.div>

        <motion.div
          style={{
            position: 'relative',
            width: '800px',
            height: '500px',
            transformStyle: 'preserve-3d',
            rotateX,
            rotateZ,
            scale
          }}
        >
          {/* Layer 1: Visual DOM (Top) */}
          <motion.div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(17, 17, 17, 0.8)',
              border: '2px solid rgba(255,255,255,0.1)',
              borderRadius: '12px',
              z: layer1Z,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backdropFilter: 'blur(8px)',
              transformStyle: 'preserve-3d'
            }}
          >
            <div style={{ opacity: 0.2 }}>[ RENDERED_VIEWPORT ]</div>
            <motion.div style={{ position: 'absolute', right: -200, opacity: labelOpacity, display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
              <FileCode size={20} /> RENDER_LAYER
            </motion.div>
          </motion.div>

          {/* Layer 2: Hidden DOM (Malicious iframes) */}
          <motion.div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(255, 0, 60, 0.1)',
              border: '2px solid var(--error)',
              borderRadius: '12px',
              z: layer2Z,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backdropFilter: 'blur(4px)',
              transformStyle: 'preserve-3d'
            }}
          >
            <div style={{ color: 'var(--error)', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>[ INJECTED_KEYLOGGER_SCRIPT ]</div>
            <motion.div style={{ position: 'absolute', right: -250, opacity: labelOpacity, display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', color: 'var(--error)' }}>
              <Layers size={20} /> MUTATED_DOM
            </motion.div>
          </motion.div>

          {/* Layer 3: Cookies & Storage */}
          <motion.div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(0, 255, 204, 0.05)',
              border: '2px dashed var(--secondary)',
              borderRadius: '12px',
              z: layer3Z,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transformStyle: 'preserve-3d'
            }}
          >
            <div style={{ color: 'var(--secondary)', fontFamily: 'var(--font-mono)' }}>[ SESSION_TOKENS_EXPOSED ]</div>
            <motion.div style={{ position: 'absolute', right: -220, opacity: labelOpacity, display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', color: 'var(--secondary)' }}>
              <Cookie size={20} /> LOCAL_STORAGE
            </motion.div>
          </motion.div>

          {/* Layer 4: TLS/SSL Certificate Chain */}
          <motion.div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(255, 189, 46, 0.05)',
              border: '2px solid #ffbd2e',
              borderRadius: '12px',
              z: layer4Z,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transformStyle: 'preserve-3d'
            }}
          >
            <div style={{ color: '#ffbd2e', fontFamily: 'var(--font-mono)' }}>[ CERTIFICATE_MISMATCH_DETECTED ]</div>
            <motion.div style={{ position: 'absolute', right: -280, opacity: labelOpacity, display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'var(--font-mono)', color: '#ffbd2e' }}>
              <ShieldAlert size={20} /> TLS_HANDSHAKE
            </motion.div>
          </motion.div>

        </motion.div>
      </div>
    </div>
  );
}
