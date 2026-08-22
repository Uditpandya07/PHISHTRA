import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Download, CheckCircle, AlertCircle } from 'lucide-react';
import FadeIn from '../animations/FadeIn';

export default function CallToAction() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setStatus('loading');
    try {
      const res = await fetch('http://localhost:8081/api/leads/waitlist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email })
      });
      
      if (res.ok) {
        setStatus('success');
        setEmail('');
      } else {
        setStatus('error');
      }
    } catch (err) {
      setStatus('error');
    }
  };

  return (
    <section style={{ padding: '120px 24px', position: 'relative', zIndex: 10, marginBottom: '60px' }}>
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
            Join thousands of professionals who have upgraded to real-time, on-device phishing protection.
          </p>
          
          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '16px', justifyContent: 'center', flexWrap: 'wrap', maxWidth: '500px', margin: '0 auto 24px' }}>
            <input 
              type="email" 
              placeholder="Enter your email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={status === 'loading' || status === 'success'}
              style={{
                flex: 1,
                padding: '16px 24px',
                borderRadius: '30px',
                border: '1px solid var(--border-focus)',
                background: 'rgba(255, 255, 255, 0.05)',
                color: 'var(--text-primary)',
                fontSize: '16px',
                outline: 'none',
                minWidth: '250px'
              }}
            />
            <motion.button 
              type="submit"
              disabled={status === 'loading' || status === 'success'}
              whileHover={status === 'success' ? {} : { scale: 1.05, boxShadow: '0 10px 30px rgba(0, 240, 255, 0.3)' }}
              whileTap={status === 'success' ? {} : { scale: 0.95 }}
              style={{
                background: status === 'success' ? 'var(--success)' : 'var(--primary)',
                color: '#000',
                padding: '16px 32px',
                borderRadius: '30px',
                border: 'none',
                fontFamily: 'var(--font-mono)',
                fontWeight: 800,
                fontSize: '15px',
                cursor: status === 'success' ? 'default' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px'
              }}
            >
              {status === 'loading' ? 'JOINING...' : status === 'success' ? <><CheckCircle size={18} /> JOINED</> : <>JOIN WAITLIST <ArrowRight size={18} /></>}
            </motion.button>
          </form>

          {status === 'error' && (
            <p style={{ color: 'var(--error)', fontSize: '14px', marginTop: '-10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
              <AlertCircle size={14} /> Something went wrong. Please try again.
            </p>
          )}

          <div style={{ marginTop: '30px' }}>
            <motion.a 
              href="/download"
              whileHover={{ color: 'var(--primary)' }}
              style={{
                color: 'var(--text-secondary)',
                fontSize: '14px',
                textDecoration: 'underline',
                fontFamily: 'var(--font-mono)'
              }}
            >
              Or download the beta extension directly
            </motion.a>
          </div>
        </div>
      </FadeIn>
    </section>
  );
}
