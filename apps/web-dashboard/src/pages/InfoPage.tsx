import { useLocation, Link } from 'react-router-dom';
import { 
  Book, Code, ShieldAlert, FileText, Users, Briefcase, FileSignature, 
  Shield, Cookie, Download, Smartphone
} from 'lucide-react';
import BentoCard from '../components/BentoCard';
import { motion } from 'framer-motion';
import StaggerContainer from '../components/animations/StaggerContainer';
import FadeIn from '../components/animations/FadeIn';
import SEO from '../components/SEO';

export default function InfoPage() {
  const location = useLocation();

  const getPageContent = () => {
    switch (location.pathname) {
      case '/docs':
        return {
          title: 'Documentation',
          subtitle: 'KNOWLEDGE_BASE.INTEGRATION_GUIDES',
          icon: <Book size={24} color="var(--primary)" />,
          description: 'Comprehensive guides to integrate and deploy Phishtra across your organization.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24, fontSize: '13px', lineHeight: '1.6', fontFamily: 'var(--font-mono)' }}>
              <section style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '16px' }}>
                <h4 style={{ margin: '0 0 8px', color: 'var(--primary)', fontWeight: 700 }}>01. GETTING STARTED</h4>
                <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Welcome to Phishtra. This guide covers the installation, configuration, and deployment of our on-device phishing defense system across your enterprise environment. Phishtra requires no cloud connectivity for its core scanning engine, ensuring total privacy.</p>
              </section>

              <section style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '16px' }}>
                <h4 style={{ margin: '0 0 8px', color: 'var(--primary)', fontWeight: 700 }}>02. INSTALLATION GUIDES</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <h5 style={{ margin: '0 0 4px', color: 'var(--text-primary)', fontSize: '12px' }}>Browser Extension (Chrome, Firefox, Edge)</h5>
                    <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Install the extension directly from the respective web stores or deploy it enterprise-wide via Group Policy (GPO). The extension requires the <code>activeTab</code> and <code>storage</code> permissions to function locally.</p>
                  </div>
                  <div>
                    <h5 style={{ margin: '0 0 4px', color: 'var(--text-primary)', fontSize: '12px' }}>Mobile Applications (iOS & Android)</h5>
                    <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Available via MDM (Mobile Device Management) distribution. Phishtra Mobile utilizes a local VPN profile to intercept and analyze DNS requests and SMS links locally on the device.</p>
                  </div>
                </div>
              </section>

              <section style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '16px' }}>
                <h4 style={{ margin: '0 0 8px', color: 'var(--primary)', fontWeight: 700 }}>03. LICENSE MANAGEMENT</h4>
                <p style={{ margin: '0 0 10px', color: 'var(--text-secondary)' }}>To activate Phishtra endpoints, you must generate License Keys via the Admin Console. Each key can be configured with an expiration date and a maximum device limit. When a device activates, its unique hardware hash is bound to the license.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'transparent', padding: '12px', border: '1px solid var(--border-color)' }}>
                  <div><strong style={{ color: 'var(--primary)' }}>Standard Keys:</strong> Tied to a single device hash.</div>
                  <div><strong style={{ color: 'var(--primary)' }}>Volume Keys:</strong> Multi-seat licenses for enterprise deployments (requires an active API connection for seat verification).</div>
                </div>
              </section>

              <section>
                <h4 style={{ margin: '0 0 8px', color: 'var(--primary)', fontWeight: 700 }}>04. HEURISTIC TUNING</h4>
                <p style={{ margin: '0 0 10px', color: 'var(--text-secondary)' }}>System Administrators can configure custom whitelist and blacklist rules via the User Portal. Phishtra's ML heuristic engine can also be tuned:</p>
                <ul style={{ paddingLeft: '16px', margin: 0, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <li><strong>Strict Mode:</strong> Maximum protection. May block some legitimate newly registered domains.</li>
                  <li><strong>Balanced Mode:</strong> The default. Optimal mix of safety and usability based on our ONNX models.</li>
                  <li><strong>Permissive Mode:</strong> Only blocks domains explicitly listed on known threat intelligence feeds.</li>
                </ul>
              </section>
            </div>
          ),
        };
      case '/api-reference':
        return {
          title: 'API Reference',
          subtitle: 'KNOWLEDGE_BASE.REST_INTEGRATIONS',
          icon: <Code size={24} color="var(--primary)" />,
          description: 'Integrate Phishtra licensing, validation, and health checks into your workflow.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: '13px' }}>
              <p style={{ color: 'var(--text-secondary)', lineHeight: '1.6', margin: 0 }}>
                All endpoints are served over HTTPS at <code style={{ color: '#00e1ff' }}>https://16.178.181.11.sslip.io</code>. No user browsing URLs or history are ever accepted by the cloud API.
              </p>

              <div style={{ background: '#050507', border: '1px solid var(--border-color)', borderRadius: 12, padding: 16, fontFamily: 'var(--font-mono)' }}>
                <div style={{ color: '#00e1ff', fontSize: '11px', marginBottom: 6 }}>POST /api/v1/licenses/validate</div>
                <code style={{ fontSize: '11.5px', color: 'var(--text-secondary)', display: 'block', whiteSpace: 'pre-wrap' }}>
                  {`curl -X POST https://16.178.181.11.sslip.io/api/v1/licenses/validate \\\n  -H "Content-Type: application/json" \\\n  -d '{"license_key":"YOUR_KEY","device_fingerprint":"DEVICE_HASH"}'`}
                </code>
              </div>

              <div style={{ background: '#050507', border: '1px solid var(--border-color)', borderRadius: 12, padding: 16, fontFamily: 'var(--font-mono)' }}>
                <div style={{ color: '#00e1ff', fontSize: '11px', marginBottom: 6 }}>GET /health</div>
                <code style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                  curl https://16.178.181.11.sslip.io/health
                </code>
              </div>

              <a
                href="https://16.178.181.11.sslip.io/docs"
                target="_blank"
                rel="noreferrer"
                className="btn-cyber"
                style={{ alignSelf: 'flex-start', fontSize: '12px', textDecoration: 'none' }}
              >
                OPEN INTERACTIVE SWAGGER DOCS &rarr;
              </a>
            </div>
          ),
        };
      case '/blog':
        return {
          title: 'Security Blog',
          subtitle: 'NEWS.THREAT_INTEL',
          icon: <FileText size={24} color="var(--primary)" />,
          description: 'Research notes from Phishtra Threat Labs on zero-day phishing and on-device ML.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[
                {
                  tag: 'HOMOGLYPHS',
                  title: 'Defeating Cyrillic & Unicode Lookalike Domains in <2ms',
                  summary: 'How Phishtra normalizes mixed-script IDN Punycode (xn--) skeletons locally in Rust/WASM before a single network packet leaves your browser.',
                },
                {
                  tag: 'ANTI-EVILGINX',
                  title: 'Catching Reverse-Proxy 2FA Phishing Kits Without Cloud Lookups',
                  summary: 'Why static domain blocklists miss live Evilginx2/Modlishka proxies, and how structural URL scoring + DOM credential inspection stops them.',
                },
                {
                  tag: 'PRIVACY',
                  title: 'Why Security Extensions Should Never Upload Your Browsing History',
                  summary: 'Designing a Zero-Telemetry architecture where 100% of URL parsing, entropy math, and ML inference runs inside client memory.',
                },
              ].map((post) => (
                <div key={post.title} style={{ background: 'var(--bg-sidebar)', border: '1px solid var(--border-color)', borderRadius: 14, padding: 18 }}>
                  <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#00e1ff', fontWeight: 700 }}>{post.tag}</span>
                  <h4 style={{ margin: '6px 0 6px', fontSize: '15px', color: '#ffffff', fontFamily: 'var(--font-heading)' }}>{post.title}</h4>
                  <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>{post.summary}</p>
                </div>
              ))}
            </div>
          ),
        };
      case '/threat-reports':
        return {
          title: 'Threat Reports',
          subtitle: 'NEWS.LANDSCAPE_ANALYSIS',
          icon: <ShieldAlert size={24} color="var(--primary)" />,
          description: 'Quarterly analysis of the global phishing and credential-harvesting landscape.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[
                {
                  quarter: '2026 Q2 REPORT',
                  title: 'Rise of Disposable Brand-Impersonation Subdomains',
                  metric: '+64% YoY in multi-brand cloud-hosted phishing lures (banking, e-commerce, and SSO portals).',
                },
                {
                  quarter: '2026 Q1 REPORT',
                  title: 'SMS Delivery & OTP Interception Campaigns',
                  metric: 'Shortened URLs and lookalike postal/banking domains remain the top mobile credential-theft vector.',
                },
              ].map((rep) => (
                <div key={rep.quarter} style={{ background: 'var(--bg-sidebar)', border: '1px solid rgba(0, 225, 255, 0.2)', borderRadius: 14, padding: 18 }}>
                  <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: '#00e1ff', fontWeight: 700 }}>{rep.quarter}</span>
                  <h4 style={{ margin: '6px 0 6px', fontSize: '15px', color: '#ffffff', fontFamily: 'var(--font-heading)' }}>{rep.title}</h4>
                  <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>{rep.metric}</p>
                </div>
              ))}
            </div>
          ),
        };
          case '/about':
        return {
          title: 'About Us',
          subtitle: 'COMPANY.MISSION_STATEMENT',
          icon: <Users size={24} color="var(--primary)" />,
          description: 'We are on a mission to end phishing without sacrificing privacy, offering top-tier cyber threat intelligence and AI-powered security.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.7', margin: 0 }}>
                Phishtra was built on a simple principle: sending private browsing data to the cloud for inspection is a flawed paradigm. We brought the defense directly to the device using Rust, WebAssembly, and local ML inference.
              </p>

              <div style={{ background: 'var(--bg-sidebar)', border: '1px solid rgba(0, 225, 255, 0.25)', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: '17px', fontWeight: 700, color: '#ffffff', fontFamily: 'var(--font-heading)' }}>
                      Udit Pandya
                    </div>
                    <div style={{ fontSize: '12px', color: '#00e1ff', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                      FOUNDER &amp; LEAD SECURITY ARCHITECT
                    </div>
                  </div>
                  <a
                    href="https://uditpandya.vercel.app"
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      padding: '6px 14px',
                      borderRadius: '9999px',
                      background: 'rgba(0, 225, 255, 0.14)',
                      border: '1px solid rgba(0, 225, 255, 0.35)',
                      color: '#00e1ff',
                      fontSize: '12px',
                      fontWeight: 600,
                      textDecoration: 'none',
                    }}
                  >
                    Portfolio &rarr;
                  </a>
                </div>
                <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                  B.Tech CSE at KIIT University, Bhubaneswar. Focused on AI Engineering, Cybersecurity, and offline-first threat intelligence systems (Rust, WASM, ML inference, and full-stack cloud architecture).
                </p>
              </div>

              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#ffffff', fontFamily: 'var(--font-heading)', margin: '0 0 12px' }}>
                  Our Products
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  <a
                    href="https://phishx-app.vercel.app/"
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      background: 'var(--bg-sidebar)',
                      border: '1px solid rgba(0, 225, 255, 0.25)',
                      borderRadius: 14,
                      padding: 16,
                      textDecoration: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                        <path d="M12 2L20 5.5V11.5C20 16.8 16.6 21.3 12 22.8C7.4 21.3 4 16.8 4 11.5V5.5L12 2Z" stroke="#00e1ff" strokeWidth="1.8" fill="rgba(0,225,255,0.1)" />
                        <path d="M9 9L15 15M15 9L9 15" stroke="#00e1ff" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#00e1ff', fontFamily: 'var(--font-heading)' }}>
                        PHISHX &rarr;
                      </div>
                    </div>
                    <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Zero-day threat intelligence SaaS with real-time ML URL scanning.
                    </div>
                  </a>

                  <div
                    style={{
                      background: 'var(--bg-sidebar)',
                      border: '1px dashed rgba(255, 255, 255, 0.16)',
                      borderRadius: 14,
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                          <path d="M12 2C8.13 2 5 5.13 5 9C5 14.25 12 22 12 22C12 22 19 14.25 19 9C19 5.13 15.87 2 12 2Z" stroke="#a78bfa" strokeWidth="1.8" fill="rgba(167,139,250,0.1)" />
                          <circle cx="12" cy="9" r="2.5" stroke="#a78bfa" strokeWidth="1.8" />
                        </svg>
                        <div style={{ fontSize: '15px', fontWeight: 700, color: '#ffffff', fontFamily: 'var(--font-heading)' }}>
                          Phyloc
                        </div>
                      </div>
                      <span style={{ fontSize: '9.5px', fontFamily: 'var(--font-mono)', padding: '2px 7px', borderRadius: '9999px', background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.65)' }}>
                        COMING SOON
                      </span>
                    </div>
                    <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Next-gen security &amp; location intelligence platform.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ),
        };
      case '/careers':
        return {
          title: 'Careers',
          subtitle: 'COMPANY.JOB_OPENINGS',
          icon: <Briefcase size={24} color="var(--primary)" />,
          description: 'Join the fight against cybercrime.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
              <p>We are always looking for talented Rust engineers, ML researchers, and frontend developers.</p>
              <div style={{ background: 'var(--bg-sidebar)', padding: '16px', border: '1px solid var(--border-color)' }}>
                Reach out to our team via <a href="/?contact=1" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>Contact Support</a> or <a href="mailto:phishtra.security@gmail.com" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>phishtra.security@gmail.com</a>.
              </div>
            </div>
          ),
        };
      case '/privacy':
        return {
          title: 'Privacy Policy',
          subtitle: 'LEGAL.PRIVACY_COMPLIANCE',
          icon: <Shield size={24} color="var(--primary)" />,
          description: 'Effective Date: ' + new Date().toLocaleDateString(),
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              <p>At Phishtra Inc. ("we," "our," or "us"), we respect your privacy and are committed to protecting it through our compliance with this policy. This Privacy Policy describes the types of information we may collect from you or that you may provide when you visit the website Phishtra.com or use our products.</p>
              <h4 style={{ margin: '16px 0 4px', color: 'var(--text-primary)' }}>1. INFORMATION WE COLLECT</h4>
              <p>We do not collect any browsing history, URLs, web page contents, passwords, or personal communication data. Our on-device architecture ensures all heuristic analysis remains on your hardware.</p>
              <p>We only collect:</p>
              <ul style={{ paddingLeft: '16px', margin: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <li><strong>Account Information:</strong> Name, email address, and payment details when you purchase a subscription.</li>
                <li><strong>Telemetry Data:</strong> Anonymous device hash (SHA-256), operating system version, and Phishtra application version for licensing and updates.</li>
                <li><strong>Threat Metrics:</strong> Aggregated, non-identifiable statistics on blocked threat categories (e.g., "100 phishing attempts blocked").</li>
              </ul>
            </div>
          ),
        };
      case '/terms':
        return {
          title: 'Terms of Service',
          subtitle: 'LEGAL.USER_AGREEMENT',
          icon: <FileSignature size={24} color="var(--primary)" />,
          description: 'Last Updated: ' + new Date().toLocaleDateString(),
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              <p>These Terms of Service ("Terms") govern your use of the Phishtra Inc. website, products, and services (collectively, the "Services"). By accessing or using our Services, you agree to be bound by these Terms.</p>
              <h4 style={{ margin: '16px 0 4px', color: 'var(--text-primary)' }}>1. LICENSE AND ACCESS</h4>
              <p>Subject to your compliance with these Terms and your payment of any applicable fees, Phishtra Inc. grants you a limited, non-exclusive, non-transferable, non-assignable license to access and make personal use of the Services.</p>
              <h4 style={{ margin: '16px 0 4px', color: 'var(--text-primary)' }}>2. RESTRICTIONS</h4>
              <p>You may not: reverse engineer, decompile, disassemble, or circumvent any security measures within the Phishtra software or ONNX ML models.</p>
            </div>
          ),
        };
      case '/cookies':
        return {
          title: 'Cookie Policy',
          subtitle: 'LEGAL.COOKIE_DEEPLINK',
          icon: <Cookie size={24} color="var(--primary)" />,
          description: 'Effective Date: ' + new Date().toLocaleDateString(),
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              <p>This Cookie Policy explains how Phishtra Inc. uses cookies and similar technologies to recognize you when you visit our website. It explains what these technologies are and why we use them, as well as your rights to control our use of them.</p>
              <h4 style={{ margin: '16px 0 4px', color: 'var(--text-primary)' }}>1. WHAT ARE COOKIES?</h4>
              <p>Cookies are small data files that are placed on your computer or mobile device when you visit a website. Cookies are widely used by website owners in order to make their websites work, or to work more efficiently, as well as to provide reporting information.</p>
              <h4 style={{ margin: '16px 0 4px', color: 'var(--text-primary)' }}>2. ESSENTIAL COOKIES</h4>
              <p>We only use Strictly Necessary/Essential Cookies. These cookies are strictly necessary to provide you with services available through our Website and to use some of its features, such as access to secure areas (the User Portal and Admin Console).</p>
            </div>
          ),
        };
      case '/extension':
        return {
          title: 'Browser Extension Installation Hub',
          subtitle: 'DOWNLOADS.MV3_CLIENT.OFFLINE_PACKAGES',
          icon: <Download size={24} color="var(--primary)" />,
          description: 'Deploy Phishtra across Chrome, Edge, Brave, and Firefox in under 60 seconds.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24, fontSize: '13.5px', fontFamily: 'var(--font-sans)', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              <div style={{
                background: 'rgba(0, 240, 181, 0.08)',
                border: '1px solid rgba(0, 240, 181, 0.25)',
                borderRadius: '16px',
                padding: '20px',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 16
              }}>
                <div>
                  <h4 style={{ margin: '0 0 6px', color: '#00e1ff', fontSize: '16px', fontWeight: 700 }}>
                    Limited-Time Developer Evaluation (Free 7 Days)
                  </h4>
                  <p style={{ margin: 0, fontSize: '13px', color: '#c9c9cd' }}>
                    Developers and testers can evaluate the full offline WASM engine for 7 days. Registration &amp; fair-use consent required.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-install-modal'))}
                  style={{
                    padding: '10px 20px',
                    borderRadius: '9999px',
                    background: '#00e1ff',
                    color: '#000000',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Download size={14} /> Claim Trial &amp; Install
                </button>
              </div>

              {/* Verified Package Download */}
              <div>
                <h4 style={{ margin: '0 0 12px', color: '#ffffff', fontSize: '15px', fontWeight: 700 }}>
                  Authenticated Extension Package
                </h4>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-install-modal'))}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '18px 20px',
                    borderRadius: '14px',
                    background: '#0d0e10',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    color: '#ffffff',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '14.5px' }}>Phishtra for Chromium (Chrome, Edge, Brave, Arc)</div>
                    <div style={{ fontSize: '12.5px', color: '#8e8e93', marginTop: '2px' }}>
                      Manifest V3 (WASM Core) &bull; Requires registration &amp; 7-day trial consent
                    </div>
                  </div>
                  <Download size={18} color="#00e1ff" />
                </button>
              </div>

              {/* Step-by-Step Installation Instructions */}
              <div style={{
                background: '#0d0e10',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '16px',
                padding: '24px',
              }}>
                <h4 style={{ margin: '0 0 16px', color: '#ffffff', fontSize: '15px', fontWeight: 700 }}>
                  How to Install Unpacked Extension in Chrome &amp; Edge
                </h4>
                <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <li>
                    <strong>Download &amp; Extract:</strong> Download the package above (e.g. <code>phishtra-chrome.zip</code>) and unzip it into a folder on your computer.
                  </li>
                  <li>
                    <strong>Open Extensions Page:</strong> In Chrome, navigate to <code>chrome://extensions</code> (or <code>edge://extensions</code> in Microsoft Edge).
                  </li>
                  <li>
                    <strong>Enable Developer Mode:</strong> Toggle the <strong>Developer mode</strong> switch located in the top-right corner of the Extensions page.
                  </li>
                  <li>
                    <strong>Load Unpacked:</strong> Click the <strong>Load unpacked</strong> button and select the extracted extension folder.
                  </li>
                  <li>
                    <strong>Activate License:</strong> Pin the Phishtra shield icon to your toolbar, click it to open the popup, and enter your 7-day trial or pro license key.
                  </li>
                </ol>
              </div>
            </div>
          ),
        };
      case '/mobile':
        return {
          title: 'Mobile App',
          subtitle: 'DOWNLOADS.ANDROID_VPN',
          icon: <Smartphone size={24} color="var(--primary)" />,
          description: 'Phishtra for iOS and Android.',
          content: (
            <p style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              Protect your mobile device from SMS phishing (Smishing) and rogue application links with our background sync engine.
            </p>
          ),
        };
      default:
        return {
          title: 'Page Not Found',
          subtitle: 'SYS.ALERTS.NOT_FOUND',
          icon: <ShieldAlert size={24} color="var(--error)" />,
          description: 'The page you are looking for does not exist.',
          content: (
            <p style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
              Please navigate back to the home page.
            </p>
          ),
        };
    }
  };

  const { title, subtitle, icon, description, content } = getPageContent();

  const renderSidebar = () => (
    <div style={{ width: '250px', display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
      <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginBottom: 8, paddingLeft: 12 }}>RESOURCES</div>
      {[
        { path: '/docs', label: 'Documentation' },
        { path: '/api-reference', label: 'API Reference' },
        { path: '/blog', label: 'Security Blog' },
        { path: '/threat-reports', label: 'Threat Reports' }
      ].map(item => (
        <Link 
          key={item.path}
          to={item.path}
          style={{
            display: 'block',
            padding: '10px 16px',
            fontSize: '11px',
            fontFamily: 'var(--font-heading)',
            textTransform: 'uppercase',
            color: location.pathname === item.path ? 'var(--primary)' : 'var(--text-secondary)',
            background: location.pathname === item.path ? 'rgba(0, 255, 255, 0.05)' : 'transparent',
            border: location.pathname === item.path ? '1px solid var(--primary)' : '1px solid transparent',
            fontWeight: 700,
            textDecoration: 'none',
            letterSpacing: '0.5px'
          }}
        >
          {item.label}
        </Link>
      ))}

      <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 24, marginBottom: 8, paddingLeft: 12 }}>COMPANY</div>
      {[
        { path: '/about', label: 'About Us' },
        { path: '/careers', label: 'Careers' }
      ].map(item => (
        <Link 
          key={item.path}
          to={item.path}
          style={{
            display: 'block',
            padding: '10px 16px',
            fontSize: '11px',
            fontFamily: 'var(--font-heading)',
            textTransform: 'uppercase',
            color: location.pathname === item.path ? 'var(--primary)' : 'var(--text-secondary)',
            background: location.pathname === item.path ? 'rgba(0, 255, 255, 0.05)' : 'transparent',
            border: location.pathname === item.path ? '1px solid var(--primary)' : '1px solid transparent',
            fontWeight: 700,
            textDecoration: 'none',
            letterSpacing: '0.5px'
          }}
        >
          {item.label}
        </Link>
      ))}

      <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 24, marginBottom: 8, paddingLeft: 12 }}>LEGAL</div>
      {[
        { path: '/privacy', label: 'Privacy Policy' },
        { path: '/terms', label: 'Terms of Service' },
        { path: '/cookies', label: 'Cookie Policy' }
      ].map(item => (
        <Link 
          key={item.path}
          to={item.path}
          style={{
            display: 'block',
            padding: '10px 16px',
            fontSize: '11px',
            fontFamily: 'var(--font-heading)',
            textTransform: 'uppercase',
            color: location.pathname === item.path ? 'var(--primary)' : 'var(--text-secondary)',
            background: location.pathname === item.path ? 'rgba(0, 255, 255, 0.05)' : 'transparent',
            border: location.pathname === item.path ? '1px solid var(--primary)' : '1px solid transparent',
            fontWeight: 700,
            textDecoration: 'none',
            letterSpacing: '0.5px'
          }}
        >
          {item.label}
        </Link>
      ))}
    </div>
  );

  return (
    <div style={{ minHeight: 'calc(100vh - 80px)', background: 'transparent', paddingTop: '40px', paddingBottom: '80px' }}>
      <SEO title={title} description={typeof description === 'string' ? description.substring(0, 150) : undefined} />
      <StaggerContainer style={{ display: 'flex', gap: 32, padding: '0 32px', maxWidth: '1280px', margin: '0 auto', width: '100%', alignItems: 'flex-start' }}>
        <FadeIn style={{ width: '250px', flexShrink: 0 }}>
          {renderSidebar()}
        </FadeIn>
        
        <FadeIn style={{ flex: 1, display: 'flex' }}>
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          style={{ flex: 1, display: 'flex' }}
        >
          <BentoCard title={title.toUpperCase()} subtitle={subtitle} style={{ flex: 1 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ border: '1px solid var(--primary)', padding: '8px', display: 'flex', background: 'var(--primary-glow)' }}>
                  {icon}
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '13px', fontFamily: 'var(--font-mono)', margin: 0, lineHeight: 1.5 }}>
                  {description}
                </p>
              </div>
              
              <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)', margin: '10px 0' }} />
              
              <div>
                {content}
              </div>
            </div>
          </BentoCard>
        </motion.div>
        </FadeIn>
      </StaggerContainer>
    </div>
  );
}
