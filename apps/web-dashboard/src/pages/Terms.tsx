import SEO from '../components/SEO';

export default function Terms() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '100px', paddingBottom: '100px' }}>
      <SEO title="Terms of Service" description="Phishtra Terms of Service and End User License Agreement." />
      <div style={{ maxWidth: '800px', margin: '0 auto', padding: '0 24px', fontFamily: 'var(--font-sans)', color: 'var(--text-secondary)' }}>
        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '48px', color: 'var(--text-primary)', marginBottom: '16px' }}>Terms of Service</h1>
        <p style={{ marginBottom: '32px' }}><strong>Last Updated:</strong> {new Date().toLocaleDateString()}</p>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px', lineHeight: 1.8 }}>
          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>1. Acceptance of Terms</h2>
            <p>By accessing or using the Phishtra website, browser extensions, mobile applications, or APIs (collectively, the "Services"), you agree to be bound by these Terms of Service. If you do not agree to these terms, do not use the Services.</p>
          </section>

          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>2. License Grant</h2>
            <p>Subject to your compliance with these Terms and payment of applicable fees, Phishtra grants you a limited, non-exclusive, non-transferable license to use the software for its intended security purposes within your organization.</p>
          </section>

          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>3. Restrictions</h2>
            <p>You agree NOT to:</p>
            <ul style={{ paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <li>Reverse engineer, decompile, or disassemble the Phishtra WASM engine, ONNX models, or client applications.</li>
              <li>Resell, distribute, or sublicense the Services without written authorization.</li>
              <li>Attempt to circumvent the license management system or telemetry hash validation.</li>
              <li>Use the Services to develop a competing product.</li>
            </ul>
          </section>

          <section>
            <h2 style={{ color: 'var(--text-primary)', fontSize: '24px', marginBottom: '16px' }}>4. Limitation of Liability</h2>
            <p>While Phishtra utilizes state-of-the-art AI to detect phishing, no security solution is 100% foolproof. IN NO EVENT SHALL PHISHTRA INC. BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, OR CONSEQUENTIAL DAMAGES ARISING OUT OF YOUR USE OF THE SERVICES, INCLUDING BUT NOT LIMITED TO DATA LOSS OR BREACHES.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
