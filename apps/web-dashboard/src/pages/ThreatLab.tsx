import SEO from '../components/SEO';
import Viewport2Demo from '../components/scenes/v3/Viewport2Demo';

export default function ThreatLab() {
  return (
    <div style={{ minHeight: 'calc(100vh - 80px)', background: 'transparent', paddingTop: '96px', paddingBottom: '80px', position: 'relative' }}>
      <SEO
        title="Threat Lab - Test Suspicious Links Safely | Phishtra"
        description="Try interactive phishing examples and see how Phishtra detects fake banking alerts, delivery SMS scams, and lookalike URLs locally on your device."
      />

      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 24px', textAlign: 'center', marginBottom: '12px' }}>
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
          Safe Interactive Sandbox
        </span>
        <h1
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(2rem, 4.5vw, 3.25rem)',
            fontWeight: 500,
            letterSpacing: '-0.03em',
            color: '#ffffff',
            margin: '0 0 12px 0',
            lineHeight: 1.08,
          }}
        >
          Interactive Threat Lab
        </h1>
        <p style={{ color: '#c9c9cd', fontSize: '16px', maxWidth: '640px', margin: '0 auto', lineHeight: 1.55 }}>
          Test realistic scam examples safely. See how Phishtra breaks down deceptive links and blocks fake login pages right inside your browser.
        </p>
      </div>

      <Viewport2Demo />
    </div>
  );
}
