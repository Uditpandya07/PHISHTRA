import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Shield, Zap, Server, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import SEO from '../components/SEO';

export default function Pricing() {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');

  const tiers = [
    {
      name: 'FREE CONSUMER',
      price: '$0',
      period: '/forever',
      description: 'Zero-cost local protection for personal web browsing.',
      badge: 'FREE_TIER',
      features: [
        'Local WASM Threat Scanner (< 2ms)',
        'Zero Data Leakage (100% On-Device)',
        'Browser Extension (Chrome, Firefox, Edge)',
        'Standard Ed25519 Signed Rulepacks'
      ],
      ctaText: 'GET_FREE_SHIELD',
      ctaLink: '/user-portal',
      highlight: false
    },
    {
      name: 'PRO PROTECTION',
      price: billingCycle === 'annual' ? '$7.20' : '$9',
      period: '/mo',
      description: 'Advanced heuristic analysis for power users & small teams.',
      badge: 'MOST_POPULAR',
      features: [
        'Everything in Free Consumer',
        'SMS & QR Code Scam Interceptor',
        'Cross-Device License Sync (5 Nodes)',
        'Priority Heuristic Rulepack Updates',
        'Advanced Telemetry Export'
      ],
      ctaText: 'START_PRO_TRIAL',
      ctaLink: '/user-portal',
      highlight: true
    },
    {
      name: 'ENTERPRISE SOC',
      price: billingCycle === 'annual' ? '$39' : '$49',
      period: '/node/yr',
      description: 'Centralized fleet management & custom policy enforcement.',
      badge: 'ENTERPRISE_SOC',
      features: [
        'Everything in Pro Protection',
        'Centralized SOC Gateway Sentinel',
        'Custom Corporate Regex Policy Deployment',
        'Role-Based Fleet Administration',
        'SIEM Integration & API Access'
      ],
      ctaText: 'CONTACT_SALES',
      ctaLink: '/user-portal',
      highlight: false
    }
  ];

  return (
    <div style={{ minHeight: '100vh', background: 'transparent', paddingTop: '100px', paddingBottom: '100px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <SEO title="Pricing" description="Phishtra enterprise pricing plans." />
      <div style={{ maxWidth: '1280px', width: '100%', padding: '0 24px' }}>
        
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          style={{ textAlign: 'center', marginBottom: '48px' }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, marginBottom: '16px', background: 'rgba(0, 240, 255, 0.05)', border: '1px solid rgba(0, 240, 255, 0.2)', padding: '6px 16px', borderRadius: '4px' }}>
            <Shield size={14} /> [ FLEXIBLE SECURITY TIERS ]
          </div>
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(36px, 5vw, 64px)', fontWeight: 900, color: 'var(--text-primary)', textTransform: 'uppercase', margin: '0 0 20px 0', letterSpacing: '-1.5px', lineHeight: 1.05 }}>
            Security for <span style={{ color: 'var(--primary)', textShadow: '0 0 25px rgba(0, 240, 255, 0.3)' }}>Everyone</span>
          </h1>
          <p style={{ fontFamily: 'var(--font-sans)', fontSize: '16px', color: 'var(--text-secondary)', maxWidth: '640px', margin: '0 auto 32px', lineHeight: 1.6 }}>
            Transparent, zero-nonsense pricing for individual users, power professionals, and global corporate SOC fleets. Choose the best anti-phishing software plan for your cybersecurity needs and protect against malware and phishing attacks.
          </p>

          {/* Billing Cycle Toggle Switch */}
          <div style={{ display: 'inline-flex', background: '#070c14', border: '1px solid #121c2c', padding: '4px', borderRadius: '30px' }}>
            <button
              onClick={() => setBillingCycle('monthly')}
              style={{
                padding: '8px 24px',
                borderRadius: '20px',
                border: 'none',
                background: billingCycle === 'monthly' ? 'var(--primary)' : 'transparent',
                color: billingCycle === 'monthly' ? '#000000' : 'var(--text-secondary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              Monthly
            </button>
            <button
              onClick={() => setBillingCycle('annual')}
              style={{
                padding: '8px 24px',
                borderRadius: '20px',
                border: 'none',
                background: billingCycle === 'annual' ? 'var(--primary)' : 'transparent',
                color: billingCycle === 'annual' ? '#000000' : 'var(--text-secondary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              Annual <span style={{ fontSize: '10px', background: 'rgba(16, 185, 129, 0.2)', color: '#10b981', padding: '2px 6px', borderRadius: '10px' }}>SAVE 20%</span>
            </button>
          </div>
        </motion.div>

        {/* Pricing Cards Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '32px', alignItems: 'stretch' }}>
          {tiers.map((tier, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: idx * 0.15 }}
              whileHover={{ y: -8 }}
              className={tier.highlight ? 'cyan-glow' : 'edge-glow'}
              style={{
                background: '#070c14',
                border: tier.highlight ? '1px solid var(--primary)' : '1px solid #121c2c',
                borderRadius: '20px',
                padding: '40px',
                display: 'flex',
                flexDirection: 'column',
                justify: 'space-between',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              {tier.highlight && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: 'var(--primary)' }} />
              )}

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 900, color: 'var(--text-primary)', letterSpacing: '0.5px', margin: 0 }}>
                    {tier.name}
                  </h3>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: tier.highlight ? 'var(--primary)' : 'var(--text-muted)', fontWeight: 700, letterSpacing: '1px' }}>
                    {tier.badge}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginBottom: '16px' }}>
                  <span style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', fontWeight: 900, color: tier.highlight ? 'var(--primary)' : '#ffffff' }}>
                    {tier.price}
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text-muted)' }}>
                    {tier.period}
                  </span>
                </div>

                <p style={{ fontFamily: 'var(--font-sans)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '32px' }}>
                  {tier.description}
                </p>

                <div style={{ width: '100%', height: '1px', background: '#121c2c', marginBottom: '28px' }} />

                <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 36px 0', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {tier.features.map((feat, fIdx) => (
                    <li key={fIdx} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontFamily: 'var(--font-sans)', fontSize: '14px', color: tier.highlight ? '#ffffff' : 'var(--text-secondary)' }}>
                      <Check size={16} style={{ color: '#10b981', flexShrink: 0 }} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to={tier.ctaLink}
                style={{
                  width: '100%',
                  padding: '16px',
                  borderRadius: '10px',
                  border: tier.highlight ? 'none' : '1px solid #121c2c',
                  background: tier.highlight ? 'var(--primary)' : 'transparent',
                  color: tier.highlight ? '#000000' : '#ffffff',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '13px',
                  fontWeight: 800,
                  letterSpacing: '1px',
                  textAlign: 'center',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  transition: 'all 0.2s ease'
                }}
              >
                {tier.ctaText} <ArrowRight size={14} />
              </Link>
            </motion.div>
          ))}
        </div>

      </div>
    </div>
  );
}
