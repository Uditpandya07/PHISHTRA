import SEO from '../components/SEO';

export default function Dpa() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '100px', paddingBottom: '100px', background: 'transparent' }}>
      <SEO
        title="Data Processing Addendum (DPA) - Phishtra"
        description="Standard GDPR & CCPA Data Processing Addendum for Phishtra enterprise customers."
      />

      <div style={{ maxWidth: '860px', margin: '0 auto', padding: '0 24px', color: '#e2e8f0', lineHeight: 1.8 }}>
        <h1
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(28px, 4vw, 42px)',
            fontWeight: 500,
            color: '#ffffff',
            letterSpacing: '-0.03em',
            marginBottom: '16px',
          }}
        >
          Data Processing Addendum (DPA)
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '14px', marginBottom: '36px' }}>
          Effective Date: November 2026 &bull; Applies to Enterprise &amp; Business Licensing Accounts
        </p>

        <div
          style={{
            background: 'rgba(25, 28, 31, 0.86)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '24px',
            padding: '32px',
            display: 'flex',
            flexDirection: 'column',
            gap: '24px',
            fontSize: '15px',
            color: '#cbd5e1',
          }}
        >
          <section>
            <h2 style={{ color: '#ffffff', fontSize: '19px', fontWeight: 500, marginBottom: '8px' }}>1. Scope &amp; Roles</h2>
            <p style={{ margin: 0 }}>
              This Data Processing Addendum supplements the Phishtra Terms of Service where Phishtra processes account and
              license-administration personal data on behalf of a business Customer in accordance with EU GDPR and applicable data protection laws.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#ffffff', fontSize: '19px', fontWeight: 500, marginBottom: '8px' }}>2. Exclusion of Browsing Telemetry</h2>
            <p style={{ margin: 0 }}>
              Phishtra&rsquo;s phishing-detection engine executes locally on Customer endpoints. Visited URLs, page DOM contents,
              form inputs, and browsing history are not transmitted to or processed by Phishtra servers.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#ffffff', fontSize: '19px', fontWeight: 500, marginBottom: '8px' }}>3. Categories of Account Data Processed</h2>
            <p style={{ margin: 0 }}>
              Limited strictly to administrator account registration fields (name, business email, organization name, country,
              hashed credentials, and license activation identifiers) needed to provision and support active subscriptions.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#ffffff', fontSize: '19px', fontWeight: 500, marginBottom: '8px' }}>4. Data Subject Rights &amp; Deletion</h2>
            <p style={{ margin: 0 }}>
              Authenticated users may update profile fields or permanently delete their account and associated records directly
              from the User Portal, or submit data subject requests to{' '}
              <a href="/?contact=1" style={{ color: '#00e1ff', textDecoration: 'underline' }}>Contact Support</a> or <a href="mailto:phishtra.security@gmail.com" style={{ color: '#00e1ff', textDecoration: 'underline' }}>phishtra.security@gmail.com</a>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
