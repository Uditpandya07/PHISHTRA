import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Fingerprint, LockOpen, ArrowRight } from 'lucide-react';

export default function Scene8Clearance() {
  const [authenticating, setAuthenticating] = useState(false);
  const [cleared, setCleared] = useState(false);

  const handleScan = () => {
    if (cleared) return;
    setAuthenticating(true);
    setTimeout(() => {
      setAuthenticating(false);
      setCleared(true);
    }, 1500);
  };

  return (
    <div style={{ minHeight: '100vh', background: 'transparent', position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      
      <AnimatePresence mode="wait">
        {!cleared ? (
          <motion.div 
            key="locked"
            exit={{ opacity: 0, scale: 1.1, filter: 'blur(10px)' }}
            transition={{ duration: 0.5 }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 40 }}
          >
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', letterSpacing: '4px', margin: '0 0 8px 0', color: 'var(--error)' }}>RESTRICTED_PROTOCOL</h2>
              <p style={{ fontFamily: 'var(--font-mono)', color: '#666', fontSize: '14px' }}>ENTERPRISE_DEPLOYMENT_ACCESS_LOCKED</p>
            </div>

            <div 
              onMouseDown={handleScan}
              style={{
                width: 120, height: 120,
                borderRadius: '50%',
                border: `2px solid ${authenticating ? 'var(--primary)' : '#333'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer',
                position: 'relative',
                background: authenticating ? 'rgba(0, 255, 204, 0.1)' : 'transparent',
                transition: 'all 0.3s'
              }}
            >
              <Fingerprint size={48} color={authenticating ? 'var(--primary)' : '#666'} />
              
              {authenticating && (
                <motion.div
                  initial={{ top: 0 }}
                  animate={{ top: 120 }}
                  transition={{ duration: 1.5, ease: "linear" }}
                  style={{ position: 'absolute', width: '100%', height: 2, background: 'var(--primary)', boxShadow: '0 0 10px var(--primary)' }}
                />
              )}
            </div>

            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: authenticating ? 'var(--primary)' : '#333' }}>
              {authenticating ? 'VERIFYING_BIOMETRICS...' : 'CLICK_AND_HOLD_TO_DECRYPT'}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="unlocked"
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
            style={{ width: '100%', maxWidth: '1000px', padding: '40px' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 40, color: 'var(--primary)' }}>
              <LockOpen size={24} />
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', margin: 0 }}>DEPLOYMENT_PROTOCOLS_DECRYPTED</h2>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
              
              <div style={{ background: '#0a0a0a', border: '1px solid #222', padding: 40, display: 'flex', flexDirection: 'column', gap: 24 }}>
                <h3 style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', fontSize: '20px' }}>STANDARD_ISSUE</h3>
                <p style={{ color: '#666', lineHeight: 1.6 }}>Cloud-assisted ONNX intelligence with standard telemetry reporting. Suitable for typical corporate perimeters.</p>
                <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 12, color: 'var(--primary)', fontWeight: 800, cursor: 'pointer' }}>
                  INITIALIZE_PROTOCOL <ArrowRight size={16} />
                </div>
              </div>

              <div style={{ background: '#111', border: '1px solid var(--primary)', padding: 40, display: 'flex', flexDirection: 'column', gap: 24, position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', top: 0, right: 0, background: 'var(--primary)', color: 'var(--text-inverse)', fontFamily: 'var(--font-mono)', fontSize: '10px', padding: '4px 12px', fontWeight: 800 }}>AIR_GAPPED</div>
                <h3 style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', fontSize: '20px' }}>ZERO_EGRESS (CLASSIFIED)</h3>
                <p style={{ color: '#666', lineHeight: 1.6 }}>Strict 100% local execution. Mathematical guarantee of zero data exfiltration. Custom ONNX weights deployed via secure channel.</p>
                <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 12, color: 'var(--primary)', fontWeight: 800, cursor: 'pointer' }}>
                  REQUEST_CLEARANCE <ArrowRight size={16} />
                </div>
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
