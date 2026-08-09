import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef, useState } from 'react';
import { AlertTriangle, Lock } from 'lucide-react';

export default function Scene2Deconstruction() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end start"]
  });

  const rotateX = useTransform(scrollYProgress, [0, 0.5, 1], [60, 45, 30]);
  const rotateZ = useTransform(scrollYProgress, [0, 0.5, 1], [-20, -30, -40]);
  const explodeZ = useTransform(scrollYProgress, [0, 0.5, 1], [0, 100, 200]);

  const [hoveredLayer, setHoveredLayer] = useState<number | null>(null);

  const layers = [
    { id: 0, name: 'PRESENTATION_LAYER (CSS)', content: 'SPOOFED_BANK_LOGO.SVG', threat: null },
    { id: 1, name: 'INPUT_FIELDS (DOM)', content: '<input type="password" />', threat: null },
    { id: 2, name: 'HIDDEN_IFRAME (EXECUTION)', content: 'POST /capture.php?uid=...', threat: 'CREDENTIAL_HARVESTER' }
  ];

  return (
    <div ref={containerRef} style={{ minHeight: '150vh', background: '#0a0a0c', position: 'relative' }}>
      
      {/* Narrative Overlay */}
      <div style={{ position: 'absolute', top: '10%', left: '10%', zIndex: 10, maxWidth: '400px' }}>
        <motion.h2 
          initial={{ opacity: 0, x: -20 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          style={{ fontFamily: 'var(--font-heading)', fontSize: '64px', fontWeight: 900, lineHeight: 1, marginBottom: 24 }}
        >
          EXPLODE<br/>THE ILLUSION
        </motion.h2>
        <motion.p 
          initial={{ opacity: 0, x: -20 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.2 }}
          style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--text-secondary)', lineHeight: 1.6 }}
        >
          Hover over the reconstructed DOM vectors. Phishtra doesn't just look at the domain; it peels back the presentation layer to identify weaponized execution chains hiding in plain sight.
        </motion.p>
      </div>

      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', perspective: '1200px' }}>
        
        <motion.div style={{
          position: 'relative',
          width: '500px',
          height: '400px',
          transformStyle: 'preserve-3d',
          rotateX,
          rotateZ
        }}>
          
          {layers.map((layer, index) => {
            const isHovered = hoveredLayer === layer.id;
            const translateZ = (index * 80) + (isHovered ? 40 : 0);
            
            return (
              <motion.div
                key={layer.id}
                onMouseEnter={() => setHoveredLayer(layer.id)}
                onMouseLeave={() => setHoveredLayer(null)}
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: layer.threat ? 'rgba(255, 0, 0, 0.1)' : 'rgba(0, 255, 255, 0.05)',
                  border: layer.threat ? '2px solid var(--error)' : '1px solid rgba(0, 255, 255, 0.3)',
                  backdropFilter: 'blur(10px)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transformStyle: 'preserve-3d',
                  z: explodeZ, // Failsafe if motion.div z doesn't work directly, we use translateZ below
                  transform: `translateZ(${translateZ}px)`,
                  transition: 'transform 0.4s ease, border 0.3s ease, box-shadow 0.3s ease',
                  cursor: 'crosshair',
                  boxShadow: isHovered 
                    ? (layer.threat ? '0 0 40px rgba(255,0,0,0.3)' : '0 0 40px rgba(0,255,255,0.2)') 
                    : 'none'
                }}
              >
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: layer.threat ? 'var(--error)' : 'var(--primary)', marginBottom: 12 }}>
                  {layer.name}
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '18px', fontWeight: 800 }}>
                  {layer.content}
                </div>

                {isHovered && layer.threat && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={{ position: 'absolute', right: -200, top: '50%', background: 'var(--error)', color: 'var(--text-inverse)', padding: '16px', fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 12 }}
                  >
                    <AlertTriangle size={24} />
                    {layer.threat}
                  </motion.div>
                )}
                
                {isHovered && !layer.threat && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={{ position: 'absolute', right: -160, top: '50%', background: 'rgba(0,255,255,0.1)', border: '1px solid var(--primary)', color: 'var(--primary)', padding: '16px', fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 12 }}
                  >
                    <Lock size={20} />
                    SAFE_ELEMENT
                  </motion.div>
                )}

              </motion.div>
            );
          })}

        </motion.div>

      </div>
    </div>
  );
}
