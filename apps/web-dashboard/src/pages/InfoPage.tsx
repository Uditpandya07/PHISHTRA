import { useLocation } from 'react-router-dom';
import { Book, Code, ShieldAlert, FileText, Users, Briefcase, FileSignature, Shield, Cookie, Download, Smartphone } from 'lucide-react';

export default function InfoPage() {
  const location = useLocation();

  const getPageContent = () => {
    switch (location.pathname) {
      case '/docs':
        return {
          title: 'Documentation',
          icon: <Book size={48} color="var(--primary)" />,
          description: 'Comprehensive guides to integrate and deploy PhishGuard across your organization.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <section>
                <h3 style={{ margin: '0 0 12px', color: 'var(--text-primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>1. Getting Started</h3>
                <p>Welcome to PhishGuard. This guide covers the installation, configuration, and deployment of our on-device phishing defense system across your enterprise environment. PhishGuard requires no cloud connectivity for its core scanning engine, ensuring total privacy.</p>
              </section>

              <section>
                <h3 style={{ margin: '0 0 12px', color: 'var(--text-primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>2. Installation Guides</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <h4 style={{ margin: '0 0 4px', color: 'var(--text-primary)' }}>Browser Extension (Chrome, Firefox, Edge)</h4>
                    <p style={{ margin: 0 }}>Install the extension directly from the respective web stores or deploy it enterprise-wide via Group Policy (GPO). The extension requires the <code>activeTab</code> and <code>storage</code> permissions to function locally.</p>
                  </div>
                  <div>
                    <h4 style={{ margin: '0 0 4px', color: 'var(--text-primary)' }}>Mobile Applications (iOS & Android)</h4>
                    <p style={{ margin: 0 }}>Available via MDM (Mobile Device Management) distribution. PhishGuard Mobile utilizes a local VPN profile to intercept and analyze DNS requests and SMS links locally on the device.</p>
                  </div>
                </div>
              </section>

              <section>
                <h3 style={{ margin: '0 0 12px', color: 'var(--text-primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>3. License Management</h3>
                <p>To activate PhishGuard endpoints, you must generate License Keys via the Admin Console. Each key can be configured with an expiration date and a maximum device limit. When a device activates, its unique hardware hash is bound to the license.</p>
                <ul style={{ marginTop: '8px' }}>
                  <li><strong>Standard Keys:</strong> Tied to a single device hash.</li>
                  <li><strong>Volume Keys:</strong> Multi-seat licenses for enterprise deployments (requires an active API connection for seat verification).</li>
                </ul>
              </section>

              <section>
                <h3 style={{ margin: '0 0 12px', color: 'var(--text-primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>4. Advanced Configuration</h3>
                <p>System Administrators can configure custom whitelist and blacklist rules via the User Portal. PhishGuard's ML heuristic engine can also be tuned:</p>
                <ul style={{ marginTop: '8px' }}>
                  <li><strong>Strict Mode:</strong> Maximum protection. May block some legitimate newly registered domains.</li>
                  <li><strong>Balanced Mode:</strong> The default. Optimal mix of safety and usability based on our ONNX models.</li>
                  <li><strong>Permissive Mode:</strong> Only blocks domains explicitly listed on known threat intelligence feeds.</li>
                </ul>
              </section>

              <section>
                <h3 style={{ margin: '0 0 12px', color: 'var(--text-primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>5. Troubleshooting</h3>
                <p>If you encounter false positives, please ensure your local threat database is synced. You can manually force a sync by clicking "Update Definitions" in the extension popup. For license binding errors, check the Diagnostics Hub in the Admin Console.</p>
              </section>
            </div>
          ),
        };
      case '/api-reference':
        return {
          title: 'API Reference',
          icon: <Code size={48} color="var(--primary)" />,
          description: 'Build custom security workflows with the PhishGuard REST API.',
          content: 'The API allows enterprise admins to programmatically generate licenses, revoke hardware bindings, and fetch threat analytics. API Keys are required.',
        };
      case '/blog':
        return {
          title: 'Security Blog',
          icon: <FileText size={48} color="var(--primary)" />,
          description: 'Insights from our cybersecurity researchers and threat analysts.',
          content: 'No recent posts. We are busy analyzing the latest zero-day phishing frameworks. Stay tuned for our upcoming deep-dive into AI-generated phishing sites.',
        };
      case '/threat-reports':
        return {
          title: 'Threat Reports',
          icon: <ShieldAlert size={48} color="var(--primary)" />,
          description: 'Quarterly analysis of the global phishing landscape.',
          content: 'Download our latest Q2 Threat Landscape Report to understand how deceptive domain tactics evolved over the last 90 days.',
        };
      case '/about':
        return {
          title: 'About Us',
          icon: <Users size={48} color="var(--primary)" />,
          description: 'We are on a mission to end phishing without sacrificing privacy.',
          content: 'PhishGuard was founded by a team of security engineers who believed that sending private browsing data to the cloud for analysis was a flawed paradigm. We brought the defense to the device.',
        };
      case '/careers':
        return {
          title: 'Careers',
          icon: <Briefcase size={48} color="var(--primary)" />,
          description: 'Join the fight against cybercrime.',
          content: 'We are always looking for talented Rust engineers, ML researchers, and frontend developers. Send your resume to careers@phishguard.com.',
        };
      case '/privacy':
        return {
          title: 'Privacy Policy',
          icon: <Shield size={48} color="var(--primary)" />,
          description: 'Effective Date: ' + new Date().toLocaleDateString(),
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <p>At PhishGuard AI Inc. ("we," "our," or "us"), we respect your privacy and are committed to protecting it through our compliance with this policy. This Privacy Policy describes the types of information we may collect from you or that you may provide when you visit the website PhishGuard.com or use our products.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>1. Information We Collect</h3>
              <p>We do not collect any browsing history, URLs, web page contents, passwords, or personal communication data. Our on-device architecture ensures all heuristic analysis remains on your hardware.</p>
              <p>We only collect:</p>
              <ul>
                <li><strong>Account Information:</strong> Name, email address, and payment details when you purchase a subscription.</li>
                <li><strong>Telemetry Data:</strong> Anonymous device hash (SHA-256), operating system version, and PhishGuard application version for licensing and updates.</li>
                <li><strong>Threat Metrics:</strong> Aggregated, non-identifiable statistics on blocked threat categories (e.g., "100 phishing attempts blocked").</li>
              </ul>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>2. How We Use Your Information</h3>
              <p>We use the information we collect to present our Website and its contents to you, to provide you with notices about your account/subscription, and to carry out our obligations and enforce our rights arising from any contracts entered into between you and us, including for billing and collection.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>3. Disclosure of Your Information</h3>
              <p>We do not sell, trade, or rent Users' personal identification information to others. We may share generic aggregated demographic information not linked to any personal identification information regarding visitors and users with our business partners, trusted affiliates, and advertisers.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>4. Data Security</h3>
              <p>We have implemented measures designed to secure your personal information from accidental loss and from unauthorized access, use, alteration, and disclosure. All information you provide to us is stored on our secure servers behind firewalls.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>5. Contact Information</h3>
              <p>To ask questions or comment about this privacy policy and our privacy practices, contact us at: legal@phishguard.com.</p>
            </div>
          ),
        };
      case '/terms':
        return {
          title: 'Terms of Service',
          icon: <FileSignature size={48} color="var(--primary)" />,
          description: 'Last Updated: ' + new Date().toLocaleDateString(),
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <p>These Terms of Service ("Terms") govern your use of the PhishGuard AI Inc. website, products, and services (collectively, the "Services"). By accessing or using our Services, you agree to be bound by these Terms.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>1. License and Access</h3>
              <p>Subject to your compliance with these Terms and your payment of any applicable fees, PhishGuard AI Inc. grants you a limited, non-exclusive, non-transferable, non-sublicensable license to access and make personal and commercial use of the Services.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>2. Restrictions</h3>
              <p>You may not:</p>
              <ul>
                <li>Reverse engineer, decompile, disassemble, or circumvent any security measures within the PhishGuard software or ONNX ML models.</li>
                <li>Distribute, sell, or rent our proprietary heuristic rulepacks to third parties.</li>
                <li>Use the Services for any illegal or unauthorized purpose, including to develop a competing cybersecurity product.</li>
              </ul>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>3. Disclaimer of Warranties</h3>
              <p>THE SERVICES ARE PROVIDED "AS IS" AND "AS AVAILABLE." WE DISCLAIM ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE SERVICES WILL BE UNINTERRUPTED, ERROR-FREE, OR 100% SUCCESSFUL IN PREVENTING ALL CYBER THREATS.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>4. Limitation of Liability</h3>
              <p>IN NO EVENT SHALL PHISHGUARD AI INC. BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, INCLUDING WITHOUT LIMITATION, LOSS OF PROFITS, DATA, USE, GOODWILL, OR OTHER INTANGIBLE LOSSES, RESULTING FROM YOUR ACCESS TO OR USE OF OR INABILITY TO ACCESS OR USE THE SERVICES.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>5. Governing Law</h3>
              <p>These Terms shall be governed and construed in accordance with the laws of Delaware, United States, without regard to its conflict of law provisions.</p>
            </div>
          ),
        };
      case '/cookies':
        return {
          title: 'Cookie Policy',
          icon: <Cookie size={48} color="var(--primary)" />,
          description: 'Effective Date: ' + new Date().toLocaleDateString(),
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <p>This Cookie Policy explains how PhishGuard AI Inc. uses cookies and similar technologies to recognize you when you visit our website. It explains what these technologies are and why we use them, as well as your rights to control our use of them.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>1. What are cookies?</h3>
              <p>Cookies are small data files that are placed on your computer or mobile device when you visit a website. Cookies are widely used by website owners in order to make their websites work, or to work more efficiently, as well as to provide reporting information.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>2. Essential Cookies</h3>
              <p>We only use Strictly Necessary/Essential Cookies. These cookies are strictly necessary to provide you with services available through our Website and to use some of its features, such as access to secure areas (the User Portal and Admin Console).</p>
              <p>Specifically, we use cookies/local storage for:</p>
              <ul>
                <li><strong>Authentication:</strong> Storing JWT tokens (`token`) to verify your identity.</li>
                <li><strong>Session State:</strong> Remembering if you are logged in (`isLoggedIn`, `userEmail`).</li>
                <li><strong>UI Preferences:</strong> Storing your dark/light mode toggle (`theme`).</li>
              </ul>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>3. Non-Essential Cookies</h3>
              <p>As a privacy-focused company, we <strong>do not</strong> use Analytics, Advertising, or Tracking cookies. We do not use Facebook Pixels, Google Analytics trackers, or cross-site tracking beacons.</p>
              <h3 style={{ margin: '16px 0 8px', color: 'var(--text-primary)' }}>4. How can I control cookies?</h3>
              <p>You have the right to decide whether to accept or reject cookies. You can exercise your cookie rights by setting your preferences in your web browser. However, if you choose to reject cookies, you may not be able to log in to our secure portals.</p>
            </div>
          ),
        };
      case '/extension':
        return {
          title: 'Browser Extension',
          icon: <Download size={48} color="var(--primary)" />,
          description: 'PhishGuard for Chrome, Firefox, and Edge.',
          content: 'Install the lightweight extension to get real-time, on-device protection against deceptive domains. No cloud processing required.',
        };
      case '/mobile':
        return {
          title: 'Mobile App',
          icon: <Smartphone size={48} color="var(--primary)" />,
          description: 'PhishGuard for iOS and Android.',
          content: 'Protect your mobile device from SMS phishing (Smishing) and rogue application links with our background sync engine.',
        };
      default:
        return {
          title: 'Page Not Found',
          icon: <ShieldAlert size={48} color="var(--error)" />,
          description: 'The page you are looking for does not exist.',
          content: 'Please navigate back to the home page.',
        };
    }
  };

  const { title, icon, description, content } = getPageContent();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '100px 32px', flex: 1, background: 'var(--bg-base)' }}>
      <div className="card-glass" style={{ width: '100%', maxWidth: '800px', padding: '60px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24 }}>
        <div style={{ background: 'var(--primary-glow)', padding: '24px', borderRadius: '50%' }}>
          {icon}
        </div>
        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '42px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
          {title}
        </h1>
        <p style={{ fontSize: '18px', color: 'var(--text-secondary)', maxWidth: '600px', margin: 0, lineHeight: '1.6' }}>
          {description}
        </p>
        <hr style={{ width: '100%', border: 'none', borderTop: '1px solid var(--border-color)', margin: '20px 0' }} />
        <div style={{ color: 'var(--text-secondary)', fontSize: '16px', lineHeight: '1.8', textAlign: 'left', width: '100%' }}>
          {content}
        </div>
      </div>
    </div>
  );
}
