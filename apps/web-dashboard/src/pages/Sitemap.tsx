import { Link } from 'react-router-dom';
import { ArrowUpRight, Shield, Layers, BookOpen, UserCheck, Building2, FileCode } from 'lucide-react';
import SEO from '../components/SEO';

interface SitemapSection {
  title: string;
  description: string;
  icon: React.ReactNode;
  links: Array<{ label: string; to: string; note: string }>;
}

const SECTIONS: SitemapSection[] = [
  {
    title: 'Core Platform',
    description: 'Overview, on-device heuristic capabilities, and transparent licensing plans.',
    icon: <Shield size={18} />,
    links: [
      { label: 'Home & Overview', to: '/', note: 'On-device phishing & scam protection overview' },
      { label: 'Threat Lab', to: '/threat-lab', note: 'Test suspicious links safely in your browser' },
      { label: 'Architecture & Features', to: '/features', note: 'How Phishtra protects your devices privately' },
      { label: 'Pricing', to: '/pricing', note: 'Free personal protection & enterprise fleets' },
    ],
  },
  {
    title: 'Products & Downloads',
    description: 'Client protection across desktop browsers and mobile devices.',
    icon: <Layers size={18} />,
    links: [
      { label: 'Browser Extension', to: '/extension', note: 'Chromium & Safari pre-click link shield' },
      { label: 'Mobile App', to: '/mobile', note: 'Android Accessibility SMS & browser shield' },
      { label: 'Demo Reel', to: '/demo-reel', note: 'Product walkthroughs & live interception demos' },
    ],
  },
  {
    title: 'Resources & Documentation',
    description: 'Technical guides, API specs, and zero-day threat research.',
    icon: <BookOpen size={18} />,
    links: [
      { label: 'Documentation', to: '/docs', note: 'Deployment, policy packs & offline rules' },
      { label: 'API Reference', to: '/api-reference', note: 'Licensing, telemetry & rule pack endpoints' },
      { label: 'Threat Reports', to: '/threat-reports', note: 'Observed phishing campaigns & advisories' },
      { label: 'Security Blog', to: '/blog', note: 'Engineering deep dives & research notes' },
    ],
  },
  {
    title: 'Account & Access',
    description: 'User registration, license management, and administrative consoles.',
    icon: <UserCheck size={18} />,
    links: [
      { label: 'Sign In & Register', to: '/login', note: 'Account login, CAPTCHA/OTP registration & reset' },
      { label: 'User Portal', to: '/portal', note: 'License keys, profile & account security' },
      { label: 'Admin Console Login', to: '/admin-login', note: 'Enterprise fleet & diagnostics sign in' },
    ],
  },
  {
    title: 'Company & Legal',
    description: 'Organization background, open roles, and zero-telemetry commitments.',
    icon: <Building2 size={18} />,
    links: [
      { label: 'About Us', to: '/about', note: 'Mission, architecture & privacy principles' },
      { label: 'Careers', to: '/careers', note: 'Join the on-device security engineering team' },
      { label: 'Privacy Policy', to: '/privacy', note: 'Zero-telemetry on-device data commitment' },
      { label: 'Terms of Service', to: '/terms', note: 'Usage terms & enterprise licensing' },
      { label: 'Data Processing Addendum (DPA)', to: '/dpa', note: 'GDPR & CCPA enterprise processing terms' },
      { label: 'Trust & Security Center', to: '/security', note: 'Encryption, shared responsibility & security.txt' },
      { label: 'System Status', to: '/status', note: 'Live health probe for API & local engine' },
      { label: 'Accessibility Statement', to: '/accessibility', note: 'WCAG 2.1 Level AA commitment' },
      { label: 'Cookie Policy', to: '/cookies', note: 'Minimal session & preference storage' },
    ],
  },
];

export default function Sitemap() {
  return (
    <div style={{ minHeight: 'calc(100vh - 80px)', background: 'transparent', padding: '72px 24px 96px', position: 'relative' }}>
      <SEO
        title="Sitemap - Phishtra"
        description="Complete directory of Phishtra platform pages, documentation, account portals, and legal resources."
      />

      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 36 }}>
        {/* Header */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20 }}>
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
                color: '#00f0b5',
                fontSize: '12px',
                fontWeight: 500,
                marginBottom: 14,
              }}
            >
              Site Directory
            </span>
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 3rem)',
                fontWeight: 500,
                letterSpacing: '-0.03em',
                color: '#ffffff',
                margin: '0 0 10px 0',
                lineHeight: 1.05,
              }}
            >
              Phishtra Sitemap
            </h1>
            <p style={{ color: '#c9c9cd', fontSize: '15px', margin: 0, maxWidth: 620, lineHeight: 1.5 }}>
              Structured index of all public product pages, documentation, security portals, and legal policies.
            </p>
          </div>

          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              borderRadius: '9999px',
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 500,
              textDecoration: 'none',
            }}
          >
            <FileCode size={15} /> View XML Sitemap
          </a>
        </div>

        {/* Category Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 20,
          }}
        >
          {SECTIONS.map((section) => (
            <section
              key={section.title}
              style={{
                background: 'rgba(25, 28, 31, 0.86)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '24px',
                padding: '28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 18,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: '12px',
                    background: 'rgba(0, 240, 181, 0.1)',
                    border: '1px solid rgba(0, 240, 181, 0.25)',
                    color: '#00f0b5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {section.icon}
                </div>
                <div>
                  <h2
                    style={{
                      fontFamily: 'var(--font-heading)',
                      fontSize: '18px',
                      fontWeight: 500,
                      color: '#ffffff',
                      margin: 0,
                      letterSpacing: '-0.02em',
                    }}
                  >
                    {section.title}
                  </h2>
                  <p style={{ color: '#9ca3af', fontSize: '12.5px', margin: '2px 0 0 0' }}>
                    {section.description}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {section.links.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '12px 14px',
                      borderRadius: '14px',
                      background: 'rgba(13, 14, 16, 0.85)',
                      border: '1px solid rgba(255, 255, 255, 0.07)',
                      textDecoration: 'none',
                      transition: 'border-color 0.2s cubic-bezier(0.15, 0.5, 0.5, 1)',
                    }}
                  >
                    <div>
                      <div style={{ color: '#ffffff', fontSize: '14px', fontWeight: 500 }}>{item.label}</div>
                      <div style={{ color: '#8f96a3', fontSize: '12px', marginTop: 2 }}>{item.note}</div>
                    </div>
                    <ArrowUpRight size={15} color="#00f0b5" style={{ flexShrink: 0 }} />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
