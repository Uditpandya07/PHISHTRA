import { Shield, Lock, KeyRound, Server, FileCheck, Mail, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import SEO from '../components/SEO';

const PILLARS = [
  {
    icon: Shield,
    title: '100% On-Device Inspection',
    detail: 'URL lexical parsing, homoglyph checks, and Shannon entropy scoring execute locally inside your browser (WebAssembly) or native client. Visited URLs and page contents are not sent to remote servers.',
  },
  {
    icon: Lock,
    title: 'Encryption & Credential Hygiene',
    detail: 'Account passwords are hashed with salted PBKDF2-HMAC-SHA256 (260,000 iterations). API sessions use signed JWTs, and transport security enforces HTTPS/TLS 1.3 in production.',
  },
  {
    icon: KeyRound,
    title: 'Multi-Factor & Bot Protection',
    detail: 'Registration, password recovery, and sensitive account deletion actions are protected by self-hosted SVG CAPTCHA challenges and time-limited 6-digit email OTP verification.',
  },
  {
    icon: Server,
    title: 'Shared Responsibility Model',
    detail: 'Phishtra secures the licensing API, rule-pack distribution signatures, and account authentication controls. Customers control endpoint deployment, local policy whitelists, and device access.',
  },
];

export default function SecurityCenter() {
  return (
    <div style={{ minHeight: 'calc(100vh - 80px)', background: 'transparent', padding: '72px 24px 96px' }}>
      <SEO
        title="Trust & Security Center - Phishtra"
        description="Security architecture, encryption standards, shared responsibility model, and vulnerability disclosure for Phishtra."
      />

      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 36 }}>
        <div>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              borderRadius: '9999px',
              background: 'rgba(0, 240, 181, 0.1)',
              border: '1px solid rgba(0, 240, 181, 0.25)',
              color: '#00e1ff',
              fontSize: '12px',
              fontWeight: 500,
              marginBottom: 14,
            }}
          >
            Trust & Security Center
          </span>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(2rem, 4vw, 3rem)',
              fontWeight: 500,
              letterSpacing: '-0.03em',
              color: '#ffffff',
              margin: '0 0 12px 0',
              lineHeight: 1.08,
            }}
          >
            Security Architecture &amp; Controls
          </h1>
          <p style={{ color: '#c9c9cd', fontSize: '15px', maxWidth: 680, margin: 0, lineHeight: 1.6 }}>
            Verifiable technical controls, data-minimization guarantees, and responsible vulnerability disclosure practices.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
          {PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                style={{
                  background: 'rgba(25, 28, 31, 0.86)',
                  backdropFilter: 'blur(20px)',
                  WebkitBackdropFilter: 'blur(20px)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: '24px',
                  padding: '28px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: '12px',
                    background: 'rgba(0, 240, 181, 0.1)',
                    border: '1px solid rgba(0, 240, 181, 0.25)',
                    color: '#00e1ff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon size={20} />
                </div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 500, color: '#ffffff', margin: 0 }}>
                  {item.title}
                </h2>
                <p style={{ color: '#c9c9cd', fontSize: '14px', lineHeight: 1.6, margin: 0 }}>{item.detail}</p>
              </div>
            );
          })}
        </div>

        {/* Vulnerability Disclosure & Compliance */}
        <div
          style={{
            background: 'rgba(25, 28, 31, 0.86)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '24px',
            padding: '32px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 28,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#00e1ff' }}>
              <Mail size={18} />
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 500, color: '#ffffff', margin: 0 }}>
                Vulnerability Disclosure Policy
              </h2>
            </div>
            <p style={{ color: '#c9c9cd', fontSize: '14px', lineHeight: 1.6, margin: 0 }}>
              We welcome responsible security research. Report potential vulnerabilities via{' '}
              <Link to="/?contact=1" style={{ color: '#00e1ff', textDecoration: 'underline' }}>
                Contact Support
              </Link>{' '}
              or{' '}
              <a href="mailto:phishtra.security@gmail.com" style={{ color: '#00e1ff', textDecoration: 'underline' }}>
                phishtra.security@gmail.com
              </a>{' '}
              or inspect our RFC 9116 disclosure file at{' '}
              <a href="/.well-known/security.txt" target="_blank" rel="noreferrer" style={{ color: '#00e1ff', textDecoration: 'underline' }}>
                /.well-known/security.txt
              </a>.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#00e1ff' }}>
              <FileCheck size={18} />
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 500, color: '#ffffff', margin: 0 }}>
                Legal &amp; Governance Resources
              </h2>
            </div>
            <p style={{ color: '#c9c9cd', fontSize: '14px', lineHeight: 1.6, margin: 0 }}>
              Review our{' '}
              <Link to="/privacy" style={{ color: '#00e1ff' }}>Privacy Policy</Link>,{' '}
              <Link to="/dpa" style={{ color: '#00e1ff' }}>Data Processing Addendum (DPA)</Link>,{' '}
              <Link to="/terms" style={{ color: '#00e1ff' }}>Terms of Service</Link>, and{' '}
              <Link to="/status" style={{ color: '#00e1ff' }}>Live System Status</Link>.
            </p>
            <Link
              to="/status"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                color: '#000000',
                background: '#ffffff',
                padding: '10px 18px',
                borderRadius: '9999px',
                fontSize: '13px',
                fontWeight: 500,
                textDecoration: 'none',
                width: 'fit-content',
                marginTop: 4,
              }}
            >
              Check Live System Status <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
