import SEO from '../components/SEO';
import { ShieldCheck, Lock, EyeOff, Server, FileText } from 'lucide-react';

export default function PrivacyPolicy() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '100px', paddingBottom: '100px', background: 'transparent' }}>
      <SEO 
        title="Privacy Policy & Zero-Data Architecture" 
        description="Phishtra Zero-Trust Privacy Policy. Exhaustive Zero-Data Retention (ZDR), GDPR, CCPA/CPRA, and DPDP Act 2023 Compliance." 
      />
      
      <div style={{ maxWidth: '900px', margin: '0 auto', padding: '0 24px', fontFamily: 'var(--font-sans)', color: '#94a3b8' }}>
        {/* Header Badge */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 16px', borderRadius: '9999px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', color: '#34d399', fontSize: '13px', fontWeight: 600, marginBottom: '20px' }}>
          <ShieldCheck style={{ width: '16px', height: '16px' }} />
          Zero-Data Retention (ZDR) Guaranteed
        </div>

        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '42px', color: '#f8fafc', marginBottom: '12px', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
          Enterprise Privacy Policy & Data Protection Declaration
        </h1>
        <p style={{ fontSize: '14px', color: '#64748b', marginBottom: '40px' }}>
          <strong>Effective & Enacted Date:</strong> September 3, 2026 | <strong>Version:</strong> 2.4 (Enterprise Production) | <strong>Applicability:</strong> Global (GDPR, CCPA/CPRA, India DPDP Act 2023)
        </p>

        {/* Highlight Banner */}
        <div style={{ background: 'rgba(6, 182, 212, 0.05)', border: '1px solid rgba(6, 182, 212, 0.2)', borderRadius: '12px', padding: '24px', marginBottom: '40px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
            <Lock style={{ width: '28px', height: '28px', color: '#06b6d4', flexShrink: 0, marginTop: '4px' }} />
            <div>
              <h3 style={{ color: '#f8fafc', fontSize: '18px', fontWeight: 600, marginBottom: '6px' }}>
                Zero-Telemetry Anti-Phishing Guarantee
              </h3>
              <p style={{ fontSize: '14px', lineHeight: 1.6, color: '#94a3b8' }}>
                Phishtra executes <strong>100% of its heuristics, lexical parsing, homoglyph detection, and rule evaluation locally on the user's endpoint</strong> (via WebAssembly in browsers, JNI/raw sockets in Android, C-ABI in iOS, and Tauri Rust natively on Desktop). <strong>No URLs, domains, query parameters, network payloads, or browsing history are ever transmitted to any Phishtra server or third-party entity.</strong>
              </p>
            </div>
          </div>
        </div>

        <div className="liquid-glass" style={{ display: 'flex', flexDirection: 'column', gap: '36px', lineHeight: 1.8, fontSize: '15px', background: 'rgba(25, 28, 31, 0.86)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '20px', padding: '32px' }}>
          
          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <EyeOff style={{ width: '20px', height: '20px', color: '#06b6d4' }} />
              1. Non-Collection of Personal Browsing Data (ZDR Architecture)
            </h2>
            <p>
              In strict accordance with the principle of Data Minimization (EU GDPR Art. 5(1)(c)) and Privacy-by-Design (Art. 25), Phishtra explicitly establishes the following non-collection invariants across all ecosystem endpoints (Chrome/Edge/Firefox/Safari extensions, Windows Desktop, Android, iOS):
            </p>
            <ul style={{ paddingLeft: '24px', marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <li><strong>Zero URL/Browsing Ingestion:</strong> The URLs you visit, the links you click, and the QR codes you scan are parsed strictly inside in-memory local buffers. They are never logged to disk in plaintext, never cached externally, and never sent across the network.</li>
              <li><strong>Zero DOM / Screenshot Scraping:</strong> Phishtra never captures web page screenshots, form fields, keystrokes, clipboard credentials, or session cookies.</li>
              <li><strong>Zero User Profiling:</strong> We do not construct browsing habit profiles, behavioral interest matrices, or advertising identifiers.</li>
            </ul>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Server style={{ width: '20px', height: '20px', color: '#06b6d4' }} />
              2. Data We Strictly Process for Enterprise Licensing
            </h2>
            <p>
              To enforce enterprise cryptographic license bounds and activate legitimate corporate seats, the following limited operational data is handled:
            </p>
            <div style={{ background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.06)', borderRadius: '8px', padding: '16px', marginTop: '12px' }}>
              <ul style={{ paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <li><strong>Cryptographic Device Fingerprint:</strong> A one-way salted SHA-256 / Blake3 hash derived from hardware identifiers (e.g. CPU architecture and machine GUID) used solely to bind a license key to a maximum seat allowance. This hash cannot be reverse-engineered to identify the underlying physical machine.</li>
                <li><strong>Administrative Organization Account:</strong> Corporate administrator email, enterprise domain, and purchased seat tier.</li>
                <li><strong>License Verification Timestamps:</strong> Offline Ed25519 cryptographic tokens validated against public keys. Offline operation is supported for air-gapped secure networks.</li>
              </ul>
            </div>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <FileText style={{ width: '20px', height: '20px', color: '#06b6d4' }} />
              3. Global Regulatory Compliance
            </h2>
            
            <h3 style={{ color: '#e2e8f0', fontSize: '17px', fontWeight: 600, marginTop: '16px', marginBottom: '8px' }}>
              A. European Union General Data Protection Regulation (GDPR)
            </h3>
            <p>
              Under GDPR, Phishtra serves primarily as an independent software vendor offering client-side tools. For enterprise administrative account management, our legal basis is Contract Performance (Art. 6(1)(b)) and Legitimate Interest (Art. 6(1)(f)). Data subjects retain rights under Articles 15–22 (Access, Rectification, Erasure, and Portability).
            </p>

            <h3 style={{ color: '#e2e8f0', fontSize: '17px', fontWeight: 600, marginTop: '16px', marginBottom: '8px' }}>
              B. California Consumer Privacy Act (CCPA) / CPRA
            </h3>
            <p>
              We declare that Phishtra <strong>DOES NOT SELL AND HAS NEVER SOLD</strong> consumer personal information. We do not share personal information for cross-context behavioral advertising.
            </p>

            <h3 style={{ color: '#e2e8f0', fontSize: '17px', fontWeight: 600, marginTop: '16px', marginBottom: '8px' }}>
              C. India Digital Personal Data Protection (DPDP) Act 2023
            </h3>
            <p>
              In full compliance with India's DPDP Act 2023, data fiduciaries utilizing Phishtra benefit from zero cross-border transfer of employee browsing data. All processing occurs locally within Indian territorial borders on the end-user's device.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Lock size={20} color="#00e1ff" />
              4. Data Retention and Security Architecture
            </h2>
            <p>
              Administrative billing and licensing records are stored with AES-256 encryption at rest and TLS 1.3 in transit. Our microservices strictly enforce token-bucket rate limiting and automated session expiry. Cryptographic revocation lists are published via signed Ed25519 manifests.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <ShieldCheck size={20} color="#00e1ff" />
              5. Data Protection Officer (DPO) Contact
            </h2>
            <p>
              For legal inquiries, corporate audit requests, or data subject access requests under GDPR/CCPA/DPDP, contact our Global Data Protection Office:
            </p>
            <div style={{ marginTop: '12px', padding: '16px', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '8px' }}>
              <p style={{ color: '#f8fafc', fontWeight: 600 }}>Phishtra Legal & Compliance Directorate</p>
              <p>Reach us anytime via <a href="/?contact=1" style={{ color: '#00e1ff', textDecoration: 'underline' }}>Contact Support</a> or email <a href="mailto:phishtra.security@gmail.com" style={{ color: '#00e1ff', textDecoration: 'underline' }}>phishtra.security@gmail.com</a>.</p>
              <p>Response SLA: Within 48 business hours for enterprise security requests.</p>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
