import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import FadeIn from '../animations/FadeIn';

export default function CallToAction() {
  return (
    <section style={{ padding: '40px 24px 30px', position: 'relative', zIndex: 10, marginBottom: '20px' }}>
      <FadeIn>
        <div style={{
          maxWidth: '1000px',
          margin: '0 auto',
          background: 'rgba(2, 4, 10, 0.4)',
          border: '1px solid rgba(0, 240, 255, 0.15)',
          borderRadius: '32px',
          padding: '80px 40px',
          textAlign: 'center',
          boxShadow: '0 0 80px rgba(0, 240, 255, 0.05)',
          position: 'relative',
          overflow: 'hidden',
          backdropFilter: 'blur(20px)'
        }}>
          
          <h2 style={{ fontSize: 'clamp(36px, 5vw, 56px)', fontWeight: 900, fontFamily: 'var(--font-heading)', margin: '0 0 24px', color: 'var(--text-primary)' }}>
            Ready to secure your browser?
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '20px', maxWidth: '600px', margin: '0 auto 40px' }}>
            Run phishing and lookalike link checks locally in your browser.
          </p>
          
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '16px', flexWrap: 'wrap', marginBottom: '20px' }}>
            <motion.div
              whileHover={{ scale: 1.05, boxShadow: '0 10px 30px rgba(0, 225, 255, 0.3)' }}
              whileTap={{ scale: 0.95 }}
              style={{ borderRadius: '30px' }}
            >
              <Link
                to="/login"
                style={{
                  background: 'var(--primary)',
                  color: '#000',
                  padding: '16px 34px',
                  borderRadius: '30px',
                  border: 'none',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 800,
                  fontSize: '15px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '10px',
                  textDecoration: 'none',
                }}
              >
                START 7-DAY FREE TRIAL <ArrowRight size={18} />
              </Link>
            </motion.div>
          </div>

          <div style={{ marginTop: '20px' }}>
            <Link
              to="/pricing"
              style={{
                color: 'var(--text-secondary)',
                fontSize: '14px',
                textDecoration: 'underline',
                fontFamily: 'var(--font-mono)'
              }}
            >
              View personal &amp; enterprise plans
            </Link>
          </div>
        </div>
      </FadeIn>
    </section>
  );
}
