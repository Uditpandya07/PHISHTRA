import SEO from '../components/SEO';

export default function Accessibility() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '100px', paddingBottom: '100px', background: 'transparent' }}>
      <SEO
        title="Accessibility Statement - Phishtra"
        description="Phishtra commitment to WCAG 2.1 Level AA web accessibility and keyboard navigation."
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
          Accessibility Statement
        </h1>
        <p style={{ color: '#94a3b8', fontSize: '14px', marginBottom: '36px' }}>
          Target Standard: WCAG 2.1 Level AA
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
            gap: '22px',
            fontSize: '15px',
            color: '#cbd5e1',
          }}
        >
          <section>
            <h2 style={{ color: '#ffffff', fontSize: '19px', fontWeight: 500, marginBottom: '8px' }}>Commitment</h2>
            <p style={{ margin: 0 }}>
              Phishtra is committed to ensuring digital accessibility for people with disabilities. We target conformance with
              the Web Content Accessibility Guidelines (WCAG) 2.1 Level AA across our public site and account portals.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#ffffff', fontSize: '19px', fontWeight: 500, marginBottom: '8px' }}>Measures Implemented</h2>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <li>Keyboard-accessible navigation, forms, and skip-to-main-content landmark links.</li>
              <li>High-contrast typography on dark surfaces and explicit form labels for screen readers.</li>
              <li>Respect for browser <code>prefers-reduced-motion</code> preferences.</li>
            </ul>
          </section>

          <section>
            <h2 style={{ color: '#ffffff', fontSize: '19px', fontWeight: 500, marginBottom: '8px' }}>Feedback</h2>
            <p style={{ margin: 0 }}>
              If you encounter an accessibility barrier on any Phishtra page, please contact{' '}
              <a href="/?contact=1" style={{ color: '#00e1ff', textDecoration: 'underline' }}>Contact Support</a> or <a href="mailto:phishtra.security@gmail.com" style={{ color: '#00e1ff', textDecoration: 'underline' }}>phishtra.security@gmail.com</a>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
