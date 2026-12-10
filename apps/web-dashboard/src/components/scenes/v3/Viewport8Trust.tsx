import { MessageSquare, Clock, ShieldCheck, HelpCircle, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const pillars = [
  {
    quote: "All URL lexical parsing, homoglyph checks, and Shannon entropy scoring execute locally inside WebAssembly and native endpoint runtimes, without proxying through third-party inspection servers.",
    author: "Zero-Telemetry Guarantee",
    role: "Local-First Execution",
    rating: 5
  },
  {
    quote: "Signed local rule packs and deterministic heuristics keep browsers and mobile endpoints protected even on restricted or air-gapped networks without cloud round-trips.",
    author: "Offline-Capable Defense",
    role: "Signed Rule Packs",
    rating: 5
  },
  {
    quote: "Centralized license issuance, hardware key management, and policy configuration stay strictly separated from endpoint browsing activity for clean compliance audits.",
    author: "Enterprise Separation",
    role: "GDPR & Privacy-by-Design",
    rating: 5
  }
];

const faqs = [
  {
    q: "How does the zero-knowledge engine work?",
    a: "Detection heuristics run on your device via WebAssembly and native runtimes. Your browsing history, DOM content, and passwords stay off our servers."
  },
  {
    q: "Do I need to install a heavy client on my machine?",
    a: "No. Phishtra runs as a lightweight browser extension (Chrome, Firefox, Edge, Safari) or native desktop/mobile companion without heavy background proxies."
  },
  {
    q: "Can I manage multiple licenses for my enterprise?",
    a: "Yes, our Admin Console allows you to generate volume keys, manage device activations, and configure organization policies."
  },
  {
    q: "What support options are available for organizations?",
    a: "Enterprise plans include prioritized security incident support, dedicated onboarding assistance, and a standard Data Processing Addendum (DPA)."
  }
];

export default function Viewport8Trust() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const navigate = useNavigate();

  return (
    <div style={{ position: 'relative', minHeight: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', padding: '40px 24px 60px', zIndex: 10 }}>
      <div style={{ maxWidth: '1280px', width: '100%' }}>
        
        {/* Testimonials Section */}
        <div style={{ marginBottom: '40px' }}>
          <div style={{ textAlign: 'center', marginBottom: '60px' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(32px, 5vw, 48px)', fontWeight: 900, textTransform: 'uppercase', marginBottom: '16px', letterSpacing: '-1px' }}>
              Verified <span style={{ color: 'var(--primary)' }}>Trust Architecture</span>
            </h2>
            <p style={{ color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto', fontSize: '16px' }}>
              Designed around local execution and strict data minimization.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '28px' }}>
            {pillars.map((t, idx) => (
              <div
                key={idx}
                style={{
                  background: '#090d16',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderTop: '2px solid rgba(0, 225, 255, 0.4)',
                  padding: '28px',
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '16px' }}>{t.author}</div>
                  <div style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--primary)', marginTop: '2px' }}>{t.role}</div>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14.5px', lineHeight: 1.6, flex: 1, margin: 0 }}>
                  {t.quote}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Support & Promise Section */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '60px', alignItems: 'flex-start' }}>
          
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
              <div style={{ background: 'rgba(0,240,255,0.1)', padding: '12px', borderRadius: '50%', border: '1px solid rgba(0,240,255,0.3)' }}>
                <Clock size={24} color="var(--primary)" />
              </div>
              <h3 style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-heading)', textTransform: 'uppercase' }}>Enterprise Promise</h3>
            </div>
            
            <div style={{ background: 'var(--bg-sidebar)', border: '1px solid var(--border-color)', padding: '32px', borderRadius: '16px' }}>
              <h4 style={{ color: 'var(--text-primary)', fontSize: '18px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={20} color="var(--primary)" /> 30-Minute SLA Response
              </h4>
              <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '24px' }}>
                When you're under attack, every second counts. Our dedicated Security Operations Center guarantees a 30-minute response time for critical incidents for all Enterprise tier customers.
              </p>
              <div style={{ display: 'flex', gap: '16px' }}>
                <button
                  type="button"
                  onClick={() => navigate('/?contact=1')}
                  className="btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '8px', cursor: 'pointer' }}
                >
                  <MessageSquare size={16} /> Contact Support
                </button>
              </div>
            </div>
          </div>

          {/* FAQs */}
          <div>
            <h3 style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-heading)', textTransform: 'uppercase', marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <HelpCircle size={24} color="var(--primary)" /> Frequently Asked
            </h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {faqs.map((faq, idx) => (
                <div key={idx} style={{ background: 'rgba(5, 10, 20, 0.4)', border: '1px solid var(--border-color)', borderRadius: '12px', overflow: 'hidden' }}>
                  <button 
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    style={{ 
                      width: '100%', 
                      padding: '20px', 
                      display: 'flex', 
                      justifyContent: 'space-between', 
                      alignItems: 'center', 
                      background: 'transparent', 
                      border: 'none', 
                      color: 'var(--text-primary)', 
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <span>{faq.q}</span>
                    <ChevronDown size={18} style={{ transform: openFaq === idx ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.3s' }} />
                  </button>
                  {openFaq === idx && (
                    <div style={{ padding: '0 20px 20px', color: 'var(--text-secondary)', lineHeight: 1.6, fontSize: '14px' }}>
                      {faq.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
