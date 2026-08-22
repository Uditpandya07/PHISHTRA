import { motion } from 'framer-motion';
import { Shield, Zap, Lock, Smartphone, Globe, Cpu } from 'lucide-react';
import FadeIn from '../animations/FadeIn';

export default function FeatureBento() {
  return (
    <section id="features" style={{ padding: '120px 24px', position: 'relative', zIndex: 10 }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
        
        <FadeIn>
          <div style={{ textAlign: 'center', marginBottom: '60px' }}>
            <h2 style={{ fontSize: 'clamp(32px, 4vw, 48px)', fontWeight: 800, fontFamily: 'var(--font-heading)', margin: '0 0 16px', color: 'var(--text-primary)' }}>
              Built for speed. <br/> Designed for privacy.
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '18px', maxWidth: '600px', margin: '0 auto' }}>
              Everything you need to browse the web fearlessly, packed into an incredibly lightweight engine.
            </p>
          </div>
        </FadeIn>

        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', 
          gap: '24px',
          gridAutoRows: '280px'
        }}>
          
          {/* Main Feature - Large */}
          <FadeIn style={{ gridColumn: '1 / -1', gridRow: 'span 2' }}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(0, 240, 255, 0.15)',
              boxShadow: '0 4px 30px rgba(0, 240, 255, 0.05)',
              borderRadius: '24px',
              padding: '48px',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              backdropFilter: 'blur(12px)',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ position: 'absolute', top: '-50%', right: '-10%', width: '600px', height: '600px', background: 'radial-gradient(circle, var(--primary-glow) 0%, transparent 70%)', pointerEvents: 'none' }} />
              <Shield size={48} style={{ color: 'var(--primary)', marginBottom: '24px' }} />
              <h3 style={{ fontSize: '32px', fontWeight: 700, margin: '0 0 16px', color: 'var(--text-primary)' }}>100% On-Device Privacy</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '18px', maxWidth: '500px', lineHeight: 1.6 }}>
                Unlike traditional security extensions that send your browsing history to the cloud, Phishtra runs a powerful machine learning model directly inside your browser. Your data never leaves your device.
              </p>
            </div>
          </FadeIn>

          {/* Small Feature 1 */}
          <FadeIn>
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(0, 240, 255, 0.1)',
              boxShadow: '0 4px 30px rgba(0, 0, 0, 0.2)',
              borderRadius: '24px',
              padding: '32px',
              height: '100%',
              backdropFilter: 'blur(12px)',
            }}>
              <Zap size={32} style={{ color: 'var(--secondary)', marginBottom: '16px' }} />
              <h3 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 12px', color: 'var(--text-primary)' }}>Zero Latency</h3>
              <p style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Sub-millisecond analysis powered by WebAssembly means your browsing speed is never impacted.
              </p>
            </div>
          </FadeIn>

          {/* Small Feature 2 */}
          <FadeIn delay={0.1}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(0, 240, 255, 0.1)',
              boxShadow: '0 4px 30px rgba(0, 0, 0, 0.2)',
              borderRadius: '24px',
              padding: '32px',
              height: '100%',
              backdropFilter: 'blur(12px)',
            }}>
              <Lock size={32} style={{ color: 'var(--success)', marginBottom: '16px' }} />
              <h3 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 12px', color: 'var(--text-primary)' }}>Offline Protection</h3>
              <p style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                No internet? No problem. The heuristic engine works perfectly even when you're completely offline.
              </p>
            </div>
          </FadeIn>

          {/* Small Feature 3 */}
          <FadeIn delay={0.2}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(0, 240, 255, 0.1)',
              boxShadow: '0 4px 30px rgba(0, 0, 0, 0.2)',
              borderRadius: '24px',
              padding: '32px',
              height: '100%',
              backdropFilter: 'blur(12px)',
            }}>
              <Globe size={32} style={{ color: 'var(--warning)', marginBottom: '16px' }} />
              <h3 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 12px', color: 'var(--text-primary)' }}>Universal Support</h3>
              <p style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Available for Chrome, Edge, Safari, Firefox, Android, and iOS. One license protects them all.
              </p>
            </div>
          </FadeIn>

        </div>
      </div>
    </section>
  );
}
