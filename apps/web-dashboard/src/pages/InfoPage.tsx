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
          description: 'Build custom security workflows with the Phishtra REST API.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20, fontSize: '13px', fontFamily: 'var(--font-mono)' }}>
              <p style={{ color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                The API allows enterprise admins to programmatically generate licenses, revoke hardware bindings, and fetch threat analytics. API Keys are required to authenticate request signatures.
              </p>
              
              <div style={{ background: '#050507', border: '1px solid var(--border-color)', padding: 16 }}>
                <div style={{ color: 'var(--primary)', fontSize: '11px', marginBottom: 8 }}>GET /api/v1/licenses</div>
                <code style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                  curl -H "X-API-Key: your_key_here" http://localhost:8081/licenses
                </code>
              </div>
            </div>
          ),
        };
      case '/blog':
        return {
          title: 'Security Blog',
          subtitle: 'NEWS.THREAT_INTEL',
          icon: <FileText size={24} color="var(--primary)" />,
          description: 'Insights from our cybersecurity researchers and threat analysts.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: '13px', fontFamily: 'var(--font-mono)' }}>
              <div style={{ border: '1px dashed var(--border-color)', padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                NO RECENT POSTS. WE ARE BUSY ANALYZING THE LATEST ZERO-DAY PHISHING FRAMEWORKS. STAY TUNED FOR OUR UPCOMING DEEP-DIVE INTO AI-GENERATED PHISHING SITES.
              </div>
            </div>
          ),
        };
      case '/threat-reports':
        return {
          title: 'Threat Reports',
          subtitle: 'NEWS.LANDSCAPE_ANALYSIS',
          icon: <ShieldAlert size={24} color="var(--primary)" />,
          description: 'Quarterly analysis of the global phishing landscape.',
          content: (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
              <p>Download our latest Q2 Threat Landscape Report to understand how deceptive domain tactics evolved over the last 90 days.</p>
              <button className="btn-cyber" style={{ alignSelf: 'flex-start', fontSize: '12px' }}>
                DOWNLOAD_REPORT.PDF
              </button>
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
            <p style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              Phishtra was founded by a team of security engineers who believed that sending private browsing data to the cloud for analysis was a flawed paradigm. We brought the defense directly to the device, creating a powerful enterprise anti-phishing solution.
            </p>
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
                Send your resume or cryptographic signature to: <span style={{ color: 'var(--primary)' }}>careers@phishtra.com</span>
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
          title: 'Browser Extension',
          subtitle: 'DOWNLOADS.MV3_CLIENT',
          icon: <Download size={24} color="var(--primary)" />,
          description: 'Phishtra for Chrome, Firefox, and Edge.',
          content: (
            <p style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              Install the lightweight extension to get real-time, on-device protection against deceptive domains. No cloud processing required.
            </p>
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
