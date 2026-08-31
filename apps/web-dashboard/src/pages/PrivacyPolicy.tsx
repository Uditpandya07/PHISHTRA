import SEO from '../components/SEO';

export default function PrivacyPolicy() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '100px', paddingBottom: '100px' }}>
      <SEO title="Privacy Policy" description="Phishtra Privacy Policy. We do not collect your browsing data." />
      <div style={{ maxWidth: '800px', margin: '0 auto', padding: '0 24px', fontFamily: 'var(--font-sans)', color: 'var(--text-secondary)' }}>
        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', color: 'var(--text-primary)', marginBottom: '16px' }}>Privacy Policy</h1>
        <p style={{ marginBottom: '32px' }}><strong>Effective Date:</strong> {new Date().toLocaleDateString()}</p>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px', lineHeight: 1.8 }}>
          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>1. Introduction</h2>
            <p>At Phishtra Inc., your privacy is our top priority. We built our zero-knowledge architecture specifically because we believe enterprise security should not come at the cost of employee privacy.</p>
          </section>

          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>2. What We DO NOT Collect</h2>
            <p>Unlike legacy cloud-based anti-phishing solutions, Phishtra executes 100% on-device. Therefore, we <strong>DO NOT</strong> collect, transmit, or store:</p>
            <ul style={{ paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <li>Your browsing history or URLs visited</li>
              <li>Page contents, screenshots, or DOM elements</li>
              <li>Passwords, keystrokes, or form submissions</li>
              <li>Local network topology</li>
            </ul>
          </section>

          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>3. What We DO Collect</h2>
            <p>We only collect the absolute minimum required to provide our service:</p>
            <ul style={{ paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <li><strong>Account Data:</strong> Name and email address when you register.</li>
              <li><strong>Billing Data:</strong> Processed securely via our payment providers (e.g., Stripe). We do not store full credit card numbers.</li>
              <li><strong>Telemetry:</strong> An anonymous, hashed hardware ID used strictly to enforce license limits.</li>
            </ul>
          </section>

          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>4. Data Security</h2>
            <p>Any telemetry data transmitted to our servers is encrypted in transit using TLS 1.3 and at rest using AES-256. We conduct regular third-party penetration testing to ensure our infrastructure remains secure.</p>
          </section>

          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>5. Contact Us</h2>
            <p>If you have any questions about this Privacy Policy, please contact our Data Protection Officer at <a href="mailto:privacy@phishtra.com" style={{ color: 'var(--primary)' }}>privacy@phishtra.com</a>.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
