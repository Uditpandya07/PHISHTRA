import { motion } from 'framer-motion';
import { Check, Shield, Server, Globe } from 'lucide-react';
import { Link } from 'react-router-dom';

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.15, delayChildren: 0.1 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 50, scale: 0.95 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 200, damping: 20 } }
};

const tiers = [
  {
    name: 'Individual',
    price: 'Free',
    description: 'Basic local protection for personal browsing.',
    icon: <Shield size={24} color="var(--primary)" />,
    features: [
      'Local ONNX Inference Engine',
      'Real-time DOM Mutation Analysis',
      'Browser Extension Access',
      'Community Support'
    ],
    buttonText: 'Get Started',
    buttonVariant: 'secondary'
  },
  {
    name: 'Pro',
    price: '$12',
    period: '/mo',
    description: 'Advanced telemetry and reporting for power users.',
    icon: <Server size={24} color="var(--primary)" />,
    popular: true,
    features: [
      'Everything in Individual',
      'Advanced Telemetry Dashboard',
      'Historical Threat Analysis',
      'Custom Alerting',
      'Priority Email Support'
    ],
    buttonText: 'Start Free Trial',
    buttonVariant: 'primary'
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    description: 'Global SOC and fleet management for large organizations.',
    icon: <Globe size={24} color="var(--primary)" />,
    features: [
      'Everything in Pro',
      'Global SOC Wall',
      'Seamless MDM Integration',
      'Custom Model Fine-tuning',
      'Dedicated Account Manager',
      '24/7 Phone Support'
    ],
    buttonText: 'Contact Sales',
    buttonVariant: 'secondary'
  }
];

export default function Pricing() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '120px', paddingBottom: '80px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ maxWidth: '1200px', width: '100%', padding: '0 24px' }}>
        
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          style={{ textAlign: 'center', marginBottom: '80px' }}
        >
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '56px', fontWeight: 900, color: 'var(--text-primary)', textTransform: 'uppercase', margin: '0 0 24px 0', letterSpacing: '-1px' }}>
            Simple, Transparent <br/>
            <span style={{ color: 'var(--primary)' }}>Pricing</span>
          </h1>
          <p style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto', lineHeight: 1.6 }}>
            Whether you're securing a single browser or a global workforce, Phishtra scales perfectly to meet your needs.
          </p>
        </motion.div>

        {/* Pricing Grid */}
        <motion.div 
          variants={containerVariants}
          initial="hidden"
          animate="show"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '32px', alignItems: 'center' }}
        >
          {tiers.map((tier, idx) => (
            <motion.div 
              key={idx}
              variants={itemVariants}
              whileHover={{ y: -8, scale: 1.02, transition: { type: 'spring', stiffness: 400 } }}
              style={{ 
                background: 'var(--bg-surface)', 
                border: tier.popular ? '2px solid var(--primary)' : '1px solid var(--border-color)', 
                borderRadius: '16px', 
                padding: '40px',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                boxShadow: tier.popular ? '0 20px 40px var(--primary-glow)' : '0 20px 40px rgba(0,0,0,0.05)',
                transform: tier.popular ? 'scale(1.05)' : 'scale(1)',
                zIndex: tier.popular ? 10 : 1
              }}
            >
              {tier.popular && (
                <div style={{ position: 'absolute', top: '-16px', left: '50%', transform: 'translateX(-50%)', background: 'var(--primary)', color: '#000', padding: '4px 16px', borderRadius: '20px', fontFamily: 'var(--font-heading)', fontSize: '12px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px' }}>
                  Most Popular
                </div>
              )}
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '24px' }}>
                <div style={{ background: 'var(--bg-base)', width: '48px', height: '48px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border-color)' }}>
                  {tier.icon}
                </div>
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                  {tier.name}
                </h3>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <span style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', fontWeight: 900, color: 'var(--text-primary)' }}>{tier.price}</span>
                {tier.period && <span style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--text-muted)' }}>{tier.period}</span>}
              </div>

              <p style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '32px', minHeight: '44px' }}>
                {tier.description}
              </p>

              <Link 
                to="/login"
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  padding: '16px', 
                  borderRadius: '8px', 
                  background: tier.buttonVariant === 'primary' ? 'var(--primary)' : 'transparent',
                  color: tier.buttonVariant === 'primary' ? '#000' : 'var(--text-primary)',
                  border: tier.buttonVariant === 'primary' ? 'none' : '1px solid var(--border-color)',
                  fontFamily: 'var(--font-heading)', 
                  fontSize: '14px', 
                  fontWeight: 800, 
                  textTransform: 'uppercase', 
                  textDecoration: 'none',
                  letterSpacing: '1px',
                  marginBottom: '40px',
                  transition: 'all 0.2s ease'
                }}
                onMouseEnter={(e) => {
                  if (tier.buttonVariant !== 'primary') {
                    e.currentTarget.style.borderColor = 'var(--primary)';
                    e.currentTarget.style.color = 'var(--primary)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (tier.buttonVariant !== 'primary') {
                    e.currentTarget.style.borderColor = 'var(--border-color)';
                    e.currentTarget.style.color = 'var(--text-primary)';
                  }
                }}
              >
                {tier.buttonText}
              </Link>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {tier.features.map((feat, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                    <Check size={18} color="var(--primary)" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>{feat}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          ))}
        </motion.div>

      </div>
    </div>
  );
}
