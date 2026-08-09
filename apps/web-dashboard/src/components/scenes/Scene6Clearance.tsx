import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Fingerprint } from 'lucide-react';
import { Link } from 'react-router-dom';
import ScrambleText from '../animations/ScrambleText';
import MagneticWrapper from '../animations/MagneticWrapper';

export default function Scene6Clearance() {
  const [cleared, setCleared] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);

  const handleAuth = () => {
    setAuthenticating(true);
    setTimeout(() => {
      setAuthenticating(false);
      setCleared(true);
    }, 1500);
  };

  return (
    <div style={{ minHeight: '100vh', background: '#050505', padding: '120px 40px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
      
      <AnimatePresence mode="wait">
        {!cleared ? (
          <motion.div 
            key="lock"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1, filter: 'blur(20px)' }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}
          >
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 900, textTransform: 'uppercase', marginBottom: 40, letterSpacing: '4px' }}>
              RESTRICTED_ACCESS
            </div>
            
            <MagneticWrapper intensity={0.5}>
              <button 
                onClick={handleAuth}
                disabled={authenticating}
                style={{
                  width: 160,
                  height: 160,
                  borderRadius: '50%',
                  background: 'transparent',
                  border: '1px solid var(--primary)',
                  color: 'var(--primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                {authenticating ? (
                  <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} style={{ position: 'absolute', inset: -10, border: '4px dashed var(--primary)', borderRadius: '50%' }} />
                ) : (
                  <Fingerprint size={48} />
                )}
              </button>
            </MagneticWrapper>
            
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', marginTop: 40, letterSpacing: '2px' }}>
              {authenticating ? <ScrambleText triggerOnMount>VERIFYING_CREDENTIALS...</ScrambleText> : 'INITIATE_HANDSHAKE'}
            </div>
          </motion.div>
        ) : (
          <motion.div 
            key="matrix"
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            style={{ width: '100%', maxWidth: '1400px' }}
          >
            <div style={{ borderBottom: '2px solid rgba(255,255,255,0.1)', paddingBottom: 40, marginBottom: 80, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '64px', fontWeight: 900, lineHeight: 1, margin: 0 }}>
                <ScrambleText triggerOnMount>DEPLOYMENT_PROTOCOLS</ScrambleText>
              </h2>
              <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary)' }}>CLEARANCE_GRANTED</div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: 40 }}>
              
              {/* Standard Tier */}
              <div style={{ border: '1px solid rgba(255,255,255,0.1)', padding: '60px 40px', position: 'relative' }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)', marginBottom: 24, letterSpacing: '2px' }}>LEVEL_01 :: STANDARD</div>
                <div style={{ fontFamily: 'var(--font-heading)', fontSize: '80px', fontWeight: 900, lineHeight: 1, marginBottom: 60 }}>
                  $0.00 <span style={{ fontSize: '20px', color: 'var(--text-muted)' }}>/mo</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-secondary)', marginBottom: 80 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>ACTIVE_NODES</span> <span style={{ color: 'var(--text-primary)' }}>01</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>HEURISTICS</span> <span style={{ color: 'var(--text-primary)' }}>STANDARD</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>SYNC_MODE</span> <span style={{ color: 'var(--text-primary)' }}>MANUAL</span></div>
                </div>

                <Link to="/login" style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '24px',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: 'var(--text-primary)',
                  textDecoration: 'none',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 800,
                  transition: 'all 0.3s'
                }} className="hover-glow">
                  PROVISION_TRIAL <ArrowRight size={20} />
                </Link>
              </div>

              {/* Pro Tier */}
              <div style={{ border: '1px solid var(--primary)', padding: '60px 40px', position: 'relative', background: 'rgba(0,255,255,0.02)' }}>
                <div style={{ position: 'absolute', top: 0, right: 40, background: 'var(--primary)', color: 'var(--text-inverse)', padding: '8px 16px', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 800 }}>ENTERPRISE_READY</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--primary)', marginBottom: 24, letterSpacing: '2px' }}>LEVEL_MAX :: PRO</div>
                <div style={{ fontFamily: 'var(--font-heading)', fontSize: '80px', fontWeight: 900, lineHeight: 1, marginBottom: 60, color: 'var(--primary)' }}>
                  $7.49 <span style={{ fontSize: '20px', color: 'var(--text-muted)' }}>/mo</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-primary)', marginBottom: 80 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>ACTIVE_NODES</span> <span style={{ color: 'var(--primary)' }}>10</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>HEURISTICS</span> <span style={{ color: 'var(--primary)' }}>FULL_ONNX</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>SYNC_MODE</span> <span style={{ color: 'var(--primary)' }}>AUTO</span></div>
                </div>

                <Link to="/login" style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '24px',
                  background: 'var(--primary)',
                  color: 'var(--text-inverse)',
                  textDecoration: 'none',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 800,
                  transition: 'all 0.3s'
                }}>
                  SECURE_ORDER <ArrowRight size={20} />
                </Link>
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
