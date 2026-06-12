import { useState } from 'react';
import { 
  Sparkles, Check, ArrowRight, ShieldCheck, 
  Mail, ChevronDown, ChevronUp,
  Globe, Smartphone, Cpu, Server, Lock, AlertTriangle, Database, Zap
} from 'lucide-react';

interface FAQItem {
  question: string;
  answer: string;
}

const FAQS: FAQItem[] = [
  {
    question: 'How does PhishGuard protect my browser and mobile device?',
    answer: 'PhishGuard executes local heuristic rules and lightweight machine learning models directly on your device. By evaluating host patterns, structural signatures, and whitelist mismatches, it identifies phishing domains in milliseconds before your browser executes scripts.'
  },
  {
    question: 'Does the licensing service track my browsing history?',
    answer: 'Absolutely not. The licensing service is privacy-invariant. It strictly handles license keys, device activation hashes, and billing tokens. Scanned URLs, page contents, and user messages are analyzed entirely on-device and never sent to our servers.'
  },
  {
    question: 'How do I transfer my license to a new device?',
    answer: 'You can do this easily through the User Portal. Log in with your license key, click "Release Device" to unbind your old hardware, and enter the key on your new device to bind it instantly.'
  },
  {
    question: 'Can I test PhishGuard for free?',
    answer: 'Yes! We offer a 30-day free trial on all platforms. No payment credentials or credit cards are required. Simply register your device fingerprint in the extension or mobile application to begin.'
  }
];

export default function Landing() {
  const [urlInput, setUrlInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<{status: 'safe' | 'phishing', score: number, confidence: string, age: string, anomalies: string} | null>(null);
  
  // Pricing toggle
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('yearly');

  // FAQ state
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [formSubmitted, setFormSubmitted] = useState(false);

  const handleSimulateCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput) return;
    setChecking(true);
    setCheckResult(null);

    setTimeout(() => {
      setChecking(false);
      const input = urlInput.toLowerCase();
      
      let anomalies = [];
      let isPhishing = false;
      let score = 12;

      if (input.includes('g00gle') || (input.includes('0') && input.includes('gle'))) {
        anomalies.push('Character Substitution (0 for o)');
        isPhishing = true;
        score = Math.max(score, 98);
      }
      if (input.includes('rn')) {
        anomalies.push('Visual Spoofing (rn for m)');
        isPhishing = true;
        score = Math.max(score, 92);
      }
      if (/(secure|bank|login|verify|auth|paypal|update|wallet|account|support)/.test(input)) {
        anomalies.push('Sensitive Brand/Action Keywords');
        isPhishing = true;
        score = Math.max(score, 88);
      }
      const parts = input.split('.');
      const hyphens = (input.match(/-/g) || []).length;
      if (hyphens >= 2) {
        anomalies.push('Excessive Hyphens');
        isPhishing = true;
        score = Math.max(score, 85);
      }
      if (parts.length > 3) {
        anomalies.push('Deep Subdomain Nesting');
        isPhishing = true;
        score = Math.max(score, 90);
      }
      if (/\.(xyz|top|pw|tk|ml|ga|cf|gq)$/.test(input)) {
        anomalies.push('High-Risk TLD');
        isPhishing = true;
        score = Math.max(score, 75);
      }

      if (isPhishing) {
        setCheckResult({
          status: 'phishing',
          score: score,
          confidence: (score + Math.random() * 1.5).toFixed(1) + '%',
          age: '< 24 Hours',
          anomalies: anomalies.join(', ') || 'Heuristic Pattern Match'
        });
      } else {
        setCheckResult({
          status: 'safe',
          score: Math.floor(Math.random() * 15) + 5,
          confidence: '99.' + Math.floor(Math.random() * 9) + '%',
          age: '> 5 Years',
          anomalies: 'None Detected'
        });
      }
    }, 1200);
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName || !contactEmail || !contactMsg) return;
    setFormSubmitted(true);
    setTimeout(() => {
      setContactName('');
      setContactEmail('');
      setContactMsg('');
      setFormSubmitted(false);
      alert('Support ticket created successfully. Our team will contact you shortly!');
    }, 1000);
  };

  return (
    <div style={{ background: 'var(--bg-base)', color: 'var(--text-primary)', width: '100%', margin: '0 auto' }}>
      
      {/* Hero Section */}
      <section style={{
        padding: '100px 32px 60px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: 24,
        background: 'radial-gradient(circle at top, var(--primary-glow) 0%, transparent 60%)'
      }}>
        <div className="badge-glowing success pulse-glow" style={{ fontSize: '13px' }}>
          <Sparkles size={14} /> Advanced On-Device Heuristic Analyzers
        </div>

        <h1 style={{
          fontFamily: 'var(--font-heading)',
          fontSize: '64px',
          fontWeight: 800,
          lineHeight: '1.1',
          maxWidth: '850px',
          letterSpacing: '-1.5px',
          margin: 0
        }}>
          Defend Against Phishing <br />
          <span style={{
            background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent'
          }}>Directly on Your Hardware</span>
        </h1>

        <p style={{
          fontSize: '18px',
          color: 'var(--text-secondary)',
          maxWidth: '600px',
          lineHeight: '1.6'
        }}>
          Keep your credentials, browsing files, and cookies safe from deceptive scams without compromising your browsing privacy.
        </p>

        <div style={{ display: 'flex', gap: 16, marginTop: 12 }}>
          <a href="#features" className="btn-gradient">
            Explore Features <ArrowRight size={18} />
          </a>
          <a href="#simulator" className="btn-secondary" style={{ background: 'rgba(56, 189, 248, 0.1)', color: 'var(--primary)', border: '1px solid var(--primary)' }}>
            Try AI Demo
          </a>
        </div>

        {/* Statistics Banner */}
        <div style={{ display: 'flex', gap: 40, marginTop: 60, flexWrap: 'wrap', justifyContent: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ fontSize: '36px', fontWeight: 800, color: 'var(--primary)', fontFamily: 'var(--font-heading)' }}>0ms</span>
            <span style={{ color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 500 }}>Network Latency</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ fontSize: '36px', fontWeight: 800, color: 'var(--success)', fontFamily: 'var(--font-heading)' }}>100%</span>
            <span style={{ color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 500 }}>Local Processing</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ fontSize: '36px', fontWeight: 800, color: 'var(--secondary)', fontFamily: 'var(--font-heading)' }}>2M+</span>
            <span style={{ color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 500 }}>Threats Blocked</span>
          </div>
        </div>
      </section>

      {/* How it Works / Architecture Flowchart */}
      <section style={{ padding: '80px 32px', background: 'rgba(0,0,0,0.2)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ textAlign: 'center', marginBottom: 60 }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800 }}>How PhishGuard Works</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: 8, maxWidth: '600px' }}>
            Unlike traditional antiviruses that send your browsing history to the cloud, our architecture guarantees your data never leaves your device.
          </p>
        </div>

        {/* CSS Flexbox Flowchart */}
        <div style={{
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          gap: 20, 
          flexWrap: 'wrap',
          maxWidth: '1000px',
          width: '100%'
        }}>
          {/* Step 1 */}
          <div className="card-glass" style={{ flex: '1 1 200px', minWidth: '220px', textAlign: 'center', padding: '24px', border: '1px solid var(--primary)' }}>
            <Globe size={40} style={{ color: 'var(--primary)', marginBottom: 16, margin: '0 auto' }} />
            <h4 style={{ fontSize: '16px', fontWeight: 700, marginBottom: 8 }}>1. User Browsing</h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>You click a link or visit a suspicious website.</p>
          </div>

          <div style={{ color: 'var(--text-muted)' }}><ArrowRight size={32} /></div>

          {/* Step 2 */}
          <div className="card-glass" style={{ flex: '1 1 200px', minWidth: '220px', textAlign: 'center', padding: '24px', border: '1px solid var(--secondary)' }}>
            <Cpu size={40} style={{ color: 'var(--secondary)', marginBottom: 16, margin: '0 auto' }} />
            <h4 style={{ fontSize: '16px', fontWeight: 700, marginBottom: 8 }}>2. Local AI Engine</h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>PhishGuard analyzes the page structure and hidden code instantly, 100% offline.</p>
          </div>

          <div style={{ color: 'var(--text-muted)' }}><ArrowRight size={32} /></div>

          {/* Step 3 */}
          <div className="card-glass" style={{ flex: '1 1 200px', minWidth: '220px', textAlign: 'center', padding: '24px', border: '1px solid var(--success)' }}>
            <Lock size={40} style={{ color: 'var(--success)', marginBottom: 16, margin: '0 auto' }} />
            <h4 style={{ fontSize: '16px', fontWeight: 700, marginBottom: 8 }}>3. Threat Blocked</h4>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>If malicious, the page is blocked before your credentials can be stolen.</p>
          </div>
        </div>

        {/* Offline vs Online Data Flow */}
        <div className="card-glass" style={{ marginTop: 60, maxWidth: '800px', width: '100%', padding: '32px' }}>
          <h3 style={{ fontSize: '20px', fontWeight: 700, marginBottom: 24, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <ShieldCheck size={24} style={{ color: 'var(--primary)' }} /> The Privacy Invariant
          </h3>
          <div className="grid-container grid-cols-2" style={{ gap: 24 }}>
            <div style={{ background: 'rgba(255, 50, 50, 0.05)', padding: '20px', borderRadius: '12px', border: '1px solid var(--error)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, color: 'var(--error)', fontWeight: 600 }}>
                <AlertTriangle size={18} /> What we NEVER send
              </div>
              <ul style={{ fontSize: '13px', color: 'var(--text-secondary)', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li>URLs or Domain Names you visit</li>
                <li>Your IP address or Geolocation</li>
                <li>Page contents or downloaded files</li>
                <li>Passwords, cookies, or form data</li>
              </ul>
            </div>
            <div style={{ background: 'rgba(50, 255, 100, 0.05)', padding: '20px', borderRadius: '12px', border: '1px solid var(--success)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, color: 'var(--success)', fontWeight: 600 }}>
                <Server size={18} /> What we DO send (Pings)
              </div>
              <ul style={{ fontSize: '13px', color: 'var(--text-secondary)', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li>Anonymous Device Fingerprint Hash (SHA-256)</li>
                <li>License Key or Free Trial token</li>
                <li>Requests for the latest security rule updates</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Simulator Console */}
      <section id="simulator" style={{ padding: '20px 32px', display: 'flex', justifyContent: 'center' }}>
        <div className="card-glass" style={{ width: '100%', maxWidth: '800px', padding: '40px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '28px', fontWeight: 800, marginBottom: '8px' }}>
            Interactive AI Threat Playground
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '15px', marginBottom: '32px' }}>
            Test our heuristic engine. Enter a domain to see how it assigns a generic safety score based on structure, age, and anomalies.
          </p>

          <form onSubmit={handleSimulateCheck} style={{ display: 'flex', gap: 16, marginBottom: '32px' }}>
            <input 
              type="text" 
              placeholder="Enter domain (e.g. secure-login-chase-update.com)"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="input-minimalist"
              style={{ padding: '16px 20px', fontSize: '16px', flex: 1 }}
              id="simulator-url-input"
            />
            <button type="submit" className="btn-gradient" style={{ whiteSpace: 'nowrap', padding: '0 32px', fontSize: '16px' }} disabled={checking}>
              {checking ? 'Analyzing...' : 'Run Analysis'}
            </button>
          </form>

          {checking && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, marginTop: 16 }}>
              <div className="skeleton" style={{ width: '150px', height: '22px' }} />
              <div className="skeleton" style={{ width: '220px', height: '14px' }} />
            </div>
          )}

          {!checking && checkResult && (
            <div style={{ textAlign: 'left', background: 'var(--bg-base)', padding: 24, borderRadius: 12, border: `1px solid ${checkResult.status === 'safe' ? 'var(--success)' : 'var(--error)'}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: checkResult.status === 'safe' ? 'var(--success)' : 'var(--error)', fontWeight: 700, fontSize: '18px' }}>
                  {checkResult.status === 'safe' ? <ShieldCheck size={24} /> : <AlertTriangle size={24} />}
                  {checkResult.status === 'safe' ? 'Domain appears SAFE' : 'CRITICAL THREAT DETECTED'}
                </div>
                <div style={{ background: checkResult.status === 'safe' ? 'rgba(50,255,100,0.1)' : 'rgba(255,50,50,0.1)', padding: '6px 12px', borderRadius: 20, fontSize: '14px', fontWeight: 600, color: checkResult.status === 'safe' ? 'var(--success)' : 'var(--error)' }}>
                  Confidence: {checkResult.confidence}
                </div>
              </div>
              
              <div className="grid-container grid-cols-3" style={{ gap: 16 }}>
                <div style={{ background: 'var(--bg-sidebar)', padding: 16, borderRadius: 8 }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: 6 }}>HEURISTIC SCORE</div>
                  <div style={{ fontWeight: 600 }}>{checkResult.score} / 100</div>
                </div>
                <div style={{ background: 'var(--bg-sidebar)', padding: 16, borderRadius: 8 }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: 6 }}>DOMAIN AGE</div>
                  <div style={{ fontWeight: 600 }}>{checkResult.age}</div>
                </div>
                <div style={{ background: 'var(--bg-sidebar)', padding: 16, borderRadius: 8 }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: 6 }}>STRUCTURAL ANOMALIES</div>
                  <div style={{ fontWeight: 600 }}>{checkResult.anomalies}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Feature Showcase Grid */}
      <section id="features" style={{ padding: '80px 32px 60px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 40 }}>
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800 }}>Engineered for Total Security</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: 8 }}>High-level features working in unison to keep you safe.</p>
        </div>

        <div className="grid-container grid-cols-3" style={{ width: '100%', maxWidth: '1000px' }}>
          <div className="card-glass" style={{ transition: 'transform 0.3s ease', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-10px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
            <Globe size={36} style={{ color: 'var(--primary)', marginBottom: 16 }} />
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 700, marginBottom: 12 }}>Browser Protection</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
              A lightweight extension that runs silently. Analyzes page layouts, anchor redirections, form targets, and hidden iFrames to block zero-day phishing sites in milliseconds.
            </p>
          </div>
          <div className="card-glass" style={{ transition: 'transform 0.3s ease', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-10px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
            <Smartphone size={36} style={{ color: 'var(--success)', marginBottom: 16 }} />
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 700, marginBottom: 12 }}>Mobile Protection</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
              Runs background sync checks to audit incoming SMS links (Smishing), WhatsApp messaging payloads, and rogue notification banners on Android and iOS devices.
            </p>
          </div>
          <div className="card-glass" style={{ transition: 'transform 0.3s ease', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-10px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
            <Cpu size={36} style={{ color: 'var(--secondary)', marginBottom: 16 }} />
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 700, marginBottom: 12 }}>Local ML Execution</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
              Powered by highly optimized ONNX models running directly on your CPU/NPU. Machine Learning classification happens entirely locally without API bottlenecks.
            </p>
          </div>
          <div className="card-glass" style={{ transition: 'transform 0.3s ease', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-10px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
            <Database size={36} style={{ color: '#E91E63', marginBottom: 16 }} />
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 700, marginBottom: 12 }}>Dynamic Rulepacks</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
              We push encrypted JSON rulepack updates daily. Your app downloads these silently so it's always armed against the latest deceptive domain patterns.
            </p>
          </div>
          <div className="card-glass" style={{ transition: 'transform 0.3s ease', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-10px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
            <Lock size={36} style={{ color: '#FF9800', marginBottom: 16 }} />
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 700, marginBottom: 12 }}>Zero-Knowledge Auth</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
              Device activation utilizes SHA-256 fingerprint hashing. Your physical device identifiers, name, and email are never collected or stored.
            </p>
          </div>
          <div className="card-glass" style={{ transition: 'transform 0.3s ease', cursor: 'pointer' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-10px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
            <Zap size={36} style={{ color: '#00BCD4', marginBottom: 16 }} />
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 700, marginBottom: 12 }}>Instant Revocation</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
              Enterprise admins can instantly revoke compromised license keys or unbind stolen hardware via our seamless Admin Dashboard, cutting off access worldwide.
            </p>
          </div>
        </div>
      </section>

      {/* Pricing / Plan Section */}
      <section id="pricing" style={{ padding: '80px 32px 60px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 32 }}>
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '36px', fontWeight: 800 }}>Flexible Plans for Everyone</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: 8 }}>
            Toggled billing cycles to fit your budget. Choose a plan that matches your devices layout.
          </p>
          
          {/* Toggle */}
          <div style={{ display: 'inline-flex', background: 'var(--bg-sidebar)', padding: '4px', borderRadius: '10px', marginTop: 20, border: '1px solid var(--border-color)' }}>
            <button 
              onClick={() => setBillingCycle('monthly')}
              style={{
                background: billingCycle === 'monthly' ? 'var(--primary)' : 'none',
                color: billingCycle === 'monthly' ? '#fff' : 'var(--text-secondary)',
                border: 'none', padding: '6px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px', fontWeight: 600
              }}
            >
              Monthly
            </button>
            <button 
              onClick={() => setBillingCycle('yearly')}
              style={{
                background: billingCycle === 'yearly' ? 'var(--primary)' : 'none',
                color: billingCycle === 'yearly' ? '#fff' : 'var(--text-secondary)',
                border: 'none', padding: '6px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px', fontWeight: 600
              }}
            >
              Yearly
            </button>
          </div>
        </div>

        <div className="grid-container grid-cols-2" style={{ width: '100%', maxWidth: '800px' }}>
          {/* Monthly plan details */}
          <div className="card-glass" style={{ display: 'flex', flexDirection: 'column', gap: 24, textAlign: 'left' }}>
            <div>
              <div style={{ color: 'var(--primary)', fontWeight: 600, fontSize: '14px', textTransform: 'uppercase' }}>Starter Tier</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, margin: '8px 0' }}>
                <span style={{ fontSize: '42px', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>
                  {billingCycle === 'monthly' ? '$4.99' : '$3.75'}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>/ month</span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Essential protection for your main browser window.</p>
            </div>
            
            <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)' }} />
            
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12, padding: 0 }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px' }}>
                <Check size={16} style={{ color: 'var(--success)' }} /> 3 Active Device Licenses
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px' }}>
                <Check size={16} style={{ color: 'var(--success)' }} /> Local Heuristics Analyzer
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px' }}>
                <Check size={16} style={{ color: 'var(--success)' }} /> Weekly Whitelist Updates
              </li>
            </ul>

            <button className="btn-secondary" style={{ marginTop: 'auto', justifyContent: 'center' }} id="buy-starter-btn">
              Subscribe Starter
            </button>
          </div>

          {/* Premium Yearly */}
          <div className="card-glass" style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            gap: 24, 
            textAlign: 'left',
            border: '2px solid var(--primary)',
            position: 'relative'
          }}>
            <div className="badge-glowing success" style={{ position: 'absolute', top: '-14px', right: '24px', fontSize: '11px' }}>
              Save 25%
            </div>
            
            <div>
              <div style={{ color: 'var(--primary)', fontWeight: 600, fontSize: '14px', textTransform: 'uppercase' }}>Professional Tier</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, margin: '8px 0' }}>
                <span style={{ fontSize: '42px', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>
                  {billingCycle === 'monthly' ? '$9.99' : '$7.49'}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>/ month</span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Full security coverage across all mobile devices and desktops.</p>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid var(--border-color)' }} />

            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12, padding: 0 }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px' }}>
                <Check size={16} style={{ color: 'var(--success)' }} /> 10 Active Device Licenses
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px' }}>
                <Check size={16} style={{ color: 'var(--success)' }} /> Full Heuristics & Local ML Support
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px' }}>
                <Check size={16} style={{ color: 'var(--success)' }} /> Real-time Whitelist Hotfixes
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '14px' }}>
                <Check size={16} style={{ color: 'var(--success)' }} /> Premium Priority Support
              </li>
            </ul>

            <button className="btn-gradient" style={{ marginTop: 'auto', justifyContent: 'center' }} id="buy-professional-btn">
              Subscribe Professional
            </button>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section style={{ padding: '60px 32px 40px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 32 }}>
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800 }}>Frequently Asked Questions</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: 8 }}>Find answers to common questions about on-device security.</p>
        </div>

        <div style={{ width: '100%', maxWidth: '750px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {FAQS.map((faq, index) => (
            <div 
              key={index} 
              className="card-glass" 
              style={{ 
                padding: '16px 24px', 
                textAlign: 'left', 
                cursor: 'pointer',
                border: openFaq === index ? '1px solid var(--primary)' : '1px solid var(--border-color)'
              }}
              onClick={() => setOpenFaq(openFaq === index ? null : index)}
              id={`faq-item-${index}`}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>{faq.question}</h3>
                {openFaq === index ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </div>
              
              {openFaq === index && (
                <p style={{ marginTop: 12, color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6' }}>
                  {faq.answer}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Public Inquiry / Support Form */}
      <section id="contact" style={{ padding: '60px 32px 100px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 32 }}>
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800 }}>Contact Support Center</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: 8 }}>Have questions? Create a ticket and link with our team.</p>
        </div>

        <div className="card-glass" style={{ width: '100%', maxWidth: '550px', padding: '32px' }}>
          <form onSubmit={handleContactSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="grid-container grid-cols-2">
              <div>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: 6 }}>Full Name</label>
                <input 
                  type="text" 
                  placeholder="John Doe"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="input-minimalist"
                  required
                  id="contact-name-input"
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: 6 }}>Email Address</label>
                <input 
                  type="email" 
                  placeholder="john@example.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="input-minimalist"
                  required
                  id="contact-email-input"
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, marginBottom: 6 }}>Inquiry Message</label>
              <textarea 
                placeholder="How can we help you today?"
                value={contactMsg}
                onChange={(e) => setContactMsg(e.target.value)}
                className="input-minimalist"
                style={{ minHeight: '120px', resize: 'vertical' }}
                required
                id="contact-message-input"
              />
            </div>

            <button type="submit" className="btn-gradient" style={{ justifyContent: 'center' }} disabled={formSubmitted}>
              <Mail size={16} /> {formSubmitted ? 'Submitting...' : 'Send Inquiry'}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
