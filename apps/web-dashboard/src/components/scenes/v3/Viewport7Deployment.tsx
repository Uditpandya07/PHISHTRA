import { useState } from 'react';
import { motion } from 'framer-motion';
import { Shield, ArrowRight, Zap, Download, Key } from 'lucide-react';
import { api } from '../../../api';

export default function Viewport7Deployment() {
  const [email, setEmail] = useState('');
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const generateTrialKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setSubmitting(true);

    try {
      const data = await api.generateLicense({ product_tier: 'browser', notes: `Generated for ${email}` });
      setGeneratedKey(data.license_key);
    } catch (err) {
      console.error("Failed to generate key", err);
      alert("Failed to generate license key. Please check backend connection.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div 
      id="deployment"
      style={{ 
        minHeight: 'auto', 
        width: '100%',
        position: 'relative', 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'flex-start', 
        padding: '40px 24px 50px',
        overflow: 'hidden'
      }}
    >
      {/* Background Accent Glow */}
      <div style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '600px',
        height: '600px',
        background: 'radial-gradient(circle, var(--primary-glow) 0%, transparent 70%)',
        zIndex: 0,
        pointerEvents: 'none'
      }} />

      <div style={{ width: '100%', maxWidth: '1000px', textAlign: 'center', marginBottom: '48px', zIndex: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>
          <Shield size={14} /> INSTANT ZERO-TRUST DEPLOYMENT
        </div>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(32px, 5vw, 64px)', fontWeight: 900, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase', letterSpacing: '-2px', lineHeight: 1 }}>
          Secure your digital footprint today.
        </h2>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: '16px', color: 'var(--text-secondary)', marginTop: '16px', maxWidth: '600px', margin: '16px auto 0', lineHeight: 1.6 }}>
          Get immediate 30-day full feature protection. Install the extension or generate a trial license key in seconds.
        </p>
      </div>

      {/* Action Cards Grid */}
      <div style={{ width: '100%', maxWidth: '1000px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '28px', zIndex: 10 }}>
        
        {/* Card 1: One-Click Extension Launcher */}
        <div style={{ 
          background: 'var(--bg-surface)', 
          border: '1px solid var(--border-color)', 
          borderRadius: '16px', 
          padding: '32px', 
          display: 'flex', 
          flexDirection: 'column', 
          justifyContent: 'space-between',
          gap: '24px',
          boxShadow: '0 12px 40px rgba(0,0,0,0.1)'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--primary)', marginBottom: '16px' }}>
              <Download size={24} />
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                Browser Extension
              </h3>
            </div>
            <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
              Instantly add Phishtra to Chrome, Edge, Brave, or Safari. Runs 100% locally with zero setup required.
            </p>
          </div>

          <motion.a
            href="https://chrome.google.com"
            target="_blank"
            rel="noopener noreferrer"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            style={{
              padding: '14px 28px',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, var(--primary) 0%, hsl(180, 100%, 35%) 100%)',
              color: 'var(--text-inverse)',
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              fontWeight: 800,
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}
          >
            ADD_TO_BROWSER <ArrowRight size={16} />
          </motion.a>
        </div>

        {/* Card 2: 30-Day Trial License Generator */}
        <div style={{ 
          background: 'var(--bg-surface)', 
          border: '1px solid var(--border-color)', 
          borderRadius: '16px', 
          padding: '32px', 
          display: 'flex', 
          flexDirection: 'column', 
          justifyContent: 'space-between',
          gap: '24px',
          boxShadow: '0 12px 40px rgba(0,0,0,0.1)'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--primary)', marginBottom: '16px' }}>
              <Key size={24} />
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                30-Day Trial License
              </h3>
            </div>
            <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
              Generate an evaluation key for mobile, desktop, or enterprise gateway environments.
            </p>
          </div>

          {generatedKey ? (
            <div style={{ background: 'transparent', border: '1px dashed var(--primary)', borderRadius: '8px', padding: '16px', textAlign: 'center' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>YOUR TRIAL KEY</span>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 800, color: 'var(--primary)', margin: '6px 0' }}>
                {generatedKey}
              </div>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--success)' }}>Active for 30 days</span>
            </div>
          ) : (
            <form onSubmit={generateTrialKey} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input 
                type="email" 
                placeholder="Enter work email..."
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{
                  height: '42px',
                  borderRadius: '6px',
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  padding: '0 14px',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              />
              <button 
                type="submit"
                disabled={submitting}
                style={{
                  height: '42px',
                  borderRadius: '6px',
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                {submitting ? 'GENERATING...' : 'GENERATE_KEY'} <Zap size={14} style={{ color: 'var(--primary)' }} />
              </button>
            </form>
          )}
        </div>

      </div>
    </div>
  );
}
