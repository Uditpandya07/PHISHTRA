import { useState } from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import SEO from '../components/SEO';
import Magnetic from '../components/animations/Magnetic';

export default function Pricing() {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';

  const tiers = [
    {
      name: 'Developer 7-Day Trial',
      price: '$0',
      period: '/ 7 days',
      description: 'Limited-time offer for developers to test and evaluate the extension. Registration & fair-use consent required (1 per IP).',
      badge: 'LIMITED OFFER',
      features: [
        'Local WASM Threat Scanner',
        'On-Device URL & Lookalike Checks',
        '7-Day Single-Device Evaluation (1 Device)',
        'Fair-Use & Anti-Reverse-Engineering License',
        'One Trial Per Device / IP Address',
      ],
      ctaText: isLoggedIn ? 'Claim 7-Day Trial & Install' : 'Register & Claim 7-Day Trial',
      ctaAction: isLoggedIn ? 'install-modal' : undefined,
      ctaLink: isLoggedIn ? '#' : '/login',
      highlight: false,
    },
    {
      name: 'Pro Shield',
      price: billingCycle === 'annual' ? '$4.99' : '$6.99',
      period: '/mo',
      description: 'Multi-device licensing and personal domain controls for individuals and families.',
      badge: 'MOST POPULAR',
      features: [
        'Everything in Developer Trial',
        'Multi-Device License Binding (Up to 5 Devices)',
        'License Key That Renews With Your Subscription',
        'Custom Domain Allowlist & Blocklist Sync',
        'Self-Service Device Unbind & Key Recovery',
        'Direct Email Support via Portal',
      ],
      ctaText: isLoggedIn ? 'Manage / Upgrade in Portal' : 'Sign In to Upgrade',
      ctaLink: isLoggedIn ? '/portal' : '/login',
      highlight: true,
    },
    {
      name: 'Enterprise Fleet',
      price: billingCycle === 'annual' ? '$12' : '$15',
      period: '/user/mo',
      description: 'High-seat licensing and dedicated administrative key management for teams.',
      badge: 'TEAMS & ORG',
      features: [
        'Everything in Pro Shield',
        'High-Capacity Seat Licensing (50+ Devices / Key)',
        'Dedicated Admin Console Key & Device Lifecycle',
        'Pause, Extend, & Revoke Fleet Keys Centrally',
        'Audit Logging & Custom Support Handling',
        'Priority Onboarding via Security Team',
      ],
      ctaText: 'Talk to Security Team',
      ctaAction: 'contact-enterprise',
      ctaLink: '#',
      highlight: false,
    },
  ];

  return (
    <section
      style={{
        position: 'relative',
        padding: '40px 24px 50px',
        overflow: 'hidden',
        background: 'transparent',
        minHeight: 'auto',
      }}
    >
      <SEO
        title="Pricing - Phishtra Zero-Trust Defense"
        description="Transparent, fair pricing. Free forever for individuals. Scalable zero-trust protection for enterprise fleets."
      />

      {/* Giant Background Watermark Typography (from Aura #4) */}
      <div
        style={{
          position: 'absolute',
          top: '8%',
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: 'clamp(4.5rem, 11vw, 10rem)',
          fontWeight: 900,
          color: 'rgba(255, 255, 255, 0.025)',
          letterSpacing: '-0.05em',
          lineHeight: 0.9,
          pointerEvents: 'none',
          userSelect: 'none',
          whiteSpace: 'nowrap',
          zIndex: 0,
        }}
      >
        ZERO TRUST. ZERO CLOUD.
      </div>

      <div style={{ maxWidth: '1200px', margin: '0 auto', position: 'relative', zIndex: 5 }}>
        
        {/* Header Block */}
        <div style={{ textAlign: 'center', marginBottom: '48px' }}>
          <span
            style={{
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: 'var(--primary)',
              background: 'var(--primary-glow)',
              padding: '5px 14px',
              borderRadius: '999px',
              border: '1px solid var(--primary)',
              display: 'inline-block',
              marginBottom: '16px',
            }}
          >
            TRANSPARENT PRICING
          </span>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(32px, 4.5vw, 56px)',
              fontWeight: 800,
              color: '#ffffff',
              margin: '0 0 16px',
              letterSpacing: '-0.02em',
            }}
          >
            Simple, honest protection for everyone.
          </h2>
          <p style={{ color: 'rgba(255, 255, 255, 0.65)', fontSize: '17px', maxWidth: '580px', margin: '0 auto' }}>
            100% free forever for personal use. Upgrade for cross-device sync or enterprise fleet governance.
          </p>

          {/* Billing Toggle (Apogee / Aura style) */}
          <div
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '999px',
              padding: '4px',
              marginTop: '32px',
              maxWidth: '100%',
            }}
          >
            <button
              onClick={() => setBillingCycle('monthly')}
              style={{
                padding: '8px 16px',
                borderRadius: '999px',
                background: billingCycle === 'monthly' ? '#ffffff' : 'transparent',
                color: billingCycle === 'monthly' ? '#000000' : 'rgba(255, 255, 255, 0.7)',
                fontFamily: 'var(--font-sans)',
                fontSize: '13px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.2s ease',
              }}
            >
              Monthly Billing
            </button>
            <button
              onClick={() => setBillingCycle('annual')}
              style={{
                padding: '8px 16px',
                borderRadius: '999px',
                background: billingCycle === 'annual' ? '#ffffff' : 'transparent',
                color: billingCycle === 'annual' ? '#000000' : 'rgba(255, 255, 255, 0.7)',
                fontFamily: 'var(--font-sans)',
                fontSize: '13px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
                transition: 'all 0.2s ease',
              }}
            >
              <span>Annual Billing</span>
              <span style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '999px', background: 'rgba(0, 240, 255, 0.2)', color: 'var(--primary)', fontWeight: 800, whiteSpace: 'nowrap' }}>
                SAVE 20%
              </span>
            </button>
          </div>
        </div>

        {/* 3-Column Pricing Grid (Aura 44px border-radius) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))',
            gap: '24px',
            alignItems: 'stretch',
          }}
        >
          {tiers.map((tier, idx) => (
            <div
              key={idx}
              className="liquid-glass"
              style={{
                borderRadius: '36px',
                padding: '44px 32px 36px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                border: tier.highlight ? '2px solid var(--primary)' : '1px solid rgba(255, 255, 255, 0.1)',
                boxShadow: tier.highlight ? '0 20px 60px rgba(0, 240, 255, 0.18)' : '0 10px 40px rgba(0, 0, 0, 0.3)',
                background: tier.highlight ? 'rgba(7, 16, 32, 0.85)' : 'rgba(7, 12, 20, 0.75)',
                position: 'relative',
                overflow: 'visible',
              }}
            >
              {tier.highlight && (
                <div
                  style={{
                    position: 'absolute',
                    top: '-12px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    background: 'var(--primary)',
                    color: '#000000',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '4px 16px',
                    borderRadius: '999px',
                    boxShadow: '0 0 15px var(--primary)',
                  }}
                >
                  RECOMMENDED
                </div>
              )}

              <div>
                <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: tier.highlight ? 'var(--primary)' : 'rgba(255, 255, 255, 0.5)', letterSpacing: '0.08em' }}>
                  {tier.badge}
                </span>

                <h3 style={{ fontSize: '26px', fontWeight: 800, color: '#ffffff', margin: '8px 0 6px', fontFamily: 'var(--font-heading)' }}>
                  {tier.name}
                </h3>

                <p style={{ color: 'rgba(255, 255, 255, 0.6)', fontSize: '14px', lineHeight: 1.5, margin: '0 0 24px', minHeight: '42px' }}>
                  {tier.description}
                </p>

                {/* Price Display */}
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginBottom: '28px' }}>
                  <span style={{ fontSize: '46px', fontWeight: 800, color: '#ffffff', fontFamily: 'var(--font-mono)' }}>
                    {tier.price}
                  </span>
                  <span style={{ fontSize: '15px', color: 'rgba(255, 255, 255, 0.5)', fontFamily: 'var(--font-mono)' }}>
                    {tier.period}
                  </span>
                </div>

                {/* Features List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '36px' }}>
                  {tier.features.map((feat, fIdx) => (
                    <div key={fIdx} style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '13.5px', color: 'rgba(255, 255, 255, 0.85)' }}>
                      <div
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          background: tier.highlight ? 'var(--primary-glow)' : 'rgba(255, 255, 255, 0.08)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: tier.highlight ? 'var(--primary)' : '#ffffff',
                          flexShrink: 0,
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </div>
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Button */}
              <Magnetic strength={0.3} style={{ width: '100%' }}>
                {tier.ctaAction === 'install-modal' ? (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('open-install-modal'))}
                    style={{
                      width: '100%',
                      height: '48px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.06)',
                      color: '#ffffff',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      fontFamily: 'var(--font-sans)',
                      fontSize: '14px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <span>{tier.ctaText}</span>
                    <ArrowRight size={15} />
                  </button>
                ) : tier.ctaAction === 'contact-enterprise' ? (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('open-contact-modal', {
                      detail: { category: 'billing', subject: 'Enterprise Fleet Licensing Inquiry' }
                    }))}
                    style={{
                      width: '100%',
                      height: '48px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.06)',
                      color: '#ffffff',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      fontFamily: 'var(--font-sans)',
                      fontSize: '14px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <span>{tier.ctaText}</span>
                    <ArrowRight size={15} />
                  </button>
                ) : (
                  <Link
                    to={tier.ctaLink}
                    style={{
                      height: '48px',
                      borderRadius: '12px',
                      background: tier.highlight ? 'var(--primary)' : 'rgba(255, 255, 255, 0.06)',
                      color: tier.highlight ? '#000000' : '#ffffff',
                      border: tier.highlight ? 'none' : '1px solid rgba(255, 255, 255, 0.2)',
                      fontFamily: 'var(--font-sans)',
                      fontSize: '14px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      textDecoration: 'none',
                      transition: 'all 0.2s ease',
                      boxShadow: tier.highlight ? '0 0 25px var(--primary-glow)' : 'none',
                    }}
                  >
                    <span>{tier.ctaText}</span>
                    <ArrowRight size={15} />
                  </Link>
                )}
              </Magnetic>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
