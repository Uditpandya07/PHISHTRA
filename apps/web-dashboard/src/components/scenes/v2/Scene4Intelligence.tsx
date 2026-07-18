import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { GitCommit, Network } from 'lucide-react';

export default function Scene4Intelligence() {
  const containerRef = useRef<HTMLDivElement>(null);
  
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "end end"]
  });

  // Neural network activation sequence
  const layer1Active = useTransform(scrollYProgress, [0.2, 0.3], [0, 1]);
  const layer2Active = useTransform(scrollYProgress, [0.4, 0.5], [0, 1]);
  const layer3Active = useTransform(scrollYProgress, [0.6, 0.7], [0, 1]);
  const scoreValue = useTransform(scrollYProgress, [0.7, 0.9], [0, 99]);

  // Node styles
  const getNodeStyle = () => ({
    width: 60, height: 60, 
    border: '2px solid',
    borderColor: '#333',
    background: '#111',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    borderRadius: '4px',
    color: '#333',
    fontFamily: 'var(--font-mono)', fontSize: '10px',
    transition: 'all 0.1s',
  });

  return (
    <div ref={containerRef} style={{ height: '400vh', background: '#050505', position: 'relative' }}>
      
      <div style={{ position: 'sticky', top: 0, height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        
        <div style={{ position: 'absolute', top: 80, left: 80 }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', margin: 0 }}>ONNX INFERENCE ENGINE</h2>
          <p style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary)' }}>LOCAL_NEURAL_REASONING</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 100, position: 'relative' }}>
          
          {/* Input Features */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#666', marginBottom: 10 }}>[ FEATURE_EXTRACTION ]</div>
            {['URL_ENTROPY', 'DOM_MUTATION', 'TLS_MISMATCH'].map((feat, i) => (
              <motion.div key={i} style={{ padding: '12px 24px', background: '#111', border: '1px solid #333', fontFamily: 'var(--font-mono)', fontSize: '14px',
                borderColor: useTransform(layer1Active, v => v > 0.5 ? 'var(--primary)' : '#333'),
                color: useTransform(layer1Active, v => v > 0.5 ? 'var(--primary)' : '#fff')
              }}>
                {feat}
              </motion.div>
            ))}
          </div>

          <GitCommit size={32} color="#333" />

          {/* Hidden Layers (Tensor Graph) */}
          <div style={{ display: 'flex', gap: 40 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {[1, 2, 3, 4].map(i => (
                <motion.div key={`l1-${i}`} style={{ ...getNodeStyle(layer2Active), 
                  borderColor: useTransform(layer2Active, v => v > 0.5 ? 'var(--secondary)' : '#333'),
                  color: useTransform(layer2Active, v => v > 0.5 ? 'var(--secondary)' : '#333'),
                  boxShadow: useTransform(layer2Active, v => v > 0.5 ? '0 0 20px rgba(0, 255, 204, 0.2)' : 'none')
                }}>H1_{i}</motion.div>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 40 }}>
              {[1, 2, 3].map(i => (
                <motion.div key={`l2-${i}`} style={{ ...getNodeStyle(layer3Active),
                  borderColor: useTransform(layer3Active, v => v > 0.5 ? 'var(--error)' : '#333'),
                  color: useTransform(layer3Active, v => v > 0.5 ? 'var(--error)' : '#333'),
                  boxShadow: useTransform(layer3Active, v => v > 0.5 ? '0 0 20px rgba(255, 0, 60, 0.2)' : 'none')
                }}>H2_{i}</motion.div>
              ))}
            </div>
          </div>

          <Network size={32} color="#333" />

          {/* Output Score */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#666', marginBottom: 20 }}>[ THREAT_CONFIDENCE ]</div>
            <div style={{ position: 'relative', width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <motion.svg width="200" height="200" viewBox="0 0 200 200" style={{ position: 'absolute', inset: 0, rotate: -90 }}>
                <circle cx="100" cy="100" r="90" fill="none" stroke="#111" strokeWidth="4" />
                <motion.circle 
                  cx="100" cy="100" r="90" fill="none" stroke="var(--error)" strokeWidth="4" 
                  strokeDasharray="565"
                  strokeDashoffset={useTransform(scoreValue, v => 565 - (565 * v) / 100)}
                />
              </motion.svg>
              <div style={{ display: 'flex', alignItems: 'baseline' }}>
                <motion.span style={{ fontFamily: 'var(--font-heading)', fontSize: '72px', fontWeight: 900, color: 'var(--error)' }}>
                  {useTransform(scoreValue, v => Math.floor(v))}
                </motion.span>
                <span style={{ fontSize: '24px', color: 'var(--error)', fontWeight: 800 }}>%</span>
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
