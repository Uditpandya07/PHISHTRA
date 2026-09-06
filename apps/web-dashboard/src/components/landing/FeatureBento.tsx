import { Shield, Zap, Lock, Globe, Cpu, EyeOff } from 'lucide-react';
import FadeIn from '../animations/FadeIn';

export default function FeatureBento() {
  return (
    <section id="features" style={{ padding: '40px 24px 30px', position: 'relative', zIndex: 10 }}>
      <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
        
        <FadeIn>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <span
              style={{
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.12em',
                color: 'var(--primary)',
                background: 'var(--primary-glow)',
                padding: '5px 14px',
                borderRadius: '999px',
                border: '1px solid var(--primary)',
                display: 'inline-block',
                marginBottom: '16px',
              }}
            >
              ENGINEERING ARCHITECTURE
            </span>
            <h2 style={{ fontSize: 'clamp(32px, 4.5vw, 56px)', fontWeight: 800, fontFamily: 'var(--font-heading)', margin: '0 0 16px', color: '#ffffff', letterSpacing: '-0.02em' }}>
              Built for speed. <br /> Designed for total privacy.
            </h2>
            <p style={{ color: 'rgba(255, 255, 255, 0.65)', fontSize: '17px', maxWidth: '640px', margin: '0 auto', lineHeight: 1.6 }}>
              Everything you need to browse fearlessly, packed into an ultra-lightweight WebAssembly engine that runs locally on your machine.
            </p>
          </div>
        </FadeIn>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '24px',
          }}
        >
          {/* Main Feature 1: 100% On-Device Privacy (Large Hero Bento Card) */}
          <FadeIn style={{ gridColumn: '1 / -1' }}>
            <div
              className="liquid-glass"
              style={{
                borderRadius: '28px',
                padding: '48px 40px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '32px',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div style={{ flex: '1 1 480px', maxWidth: '620px' }}>
                <div
                  style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '16px',
                    background: 'rgba(0, 240, 255, 0.12)',
                    border: '1px solid rgba(0, 240, 255, 0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--primary)',
                    marginBottom: '24px',
                  }}
                >
                  <EyeOff size={28} />
                </div>
                <h3 style={{ fontSize: 'clamp(24px, 3vw, 36px)', fontWeight: 800, margin: '0 0 16px', color: '#ffffff', fontFamily: 'var(--font-heading)' }}>
                  100% On-Device Privacy &bull; Zero Cloud Relays
                </h3>
                <p style={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '16px', lineHeight: 1.65, margin: '0 0 24px' }}>
                  Traditional antivirus extensions route every URL you visit through centralized servers. Phishtra compiles its detection engine into local WebAssembly—your passwords, personal messages, and browsing history never leave your computer. Ever.
                </p>
                <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--success)', fontSize: '13px', fontFamily: 'var(--font-mono)' }}>
                    <Lock size={15} /> Zero Telemetry Logged
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontSize: '13px', fontFamily: 'var(--font-mono)' }}>
                    <Cpu size={15} /> 100% In-Memory Execution
                  </div>
                </div>
              </div>

              {/* Visual Decorative Telemetry Display */}
              <div
                style={{
                  flex: '1 1 320px',
                  maxWidth: '420px',
                  padding: '24px',
                  borderRadius: '20px',
                  background: 'rgba(3, 7, 18, 0.7)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '14px', fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                  <span>NETWORK EGRESS AUDIT</span>
                  <span style={{ color: 'var(--success)', fontWeight: 800 }}>PASS &bull; 0.00 KB</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.02)' }}>
                    <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>Cloud Payload Size</span>
                    <span style={{ color: '#ffffff', fontWeight: 700 }}>0 Bytes</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.02)' }}>
                    <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>Local Cache Footprint</span>
                    <span style={{ color: '#ffffff', fontWeight: 700 }}>4.2 MB</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.02)' }}>
                    <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>Offline Mode Status</span>
                    <span style={{ color: 'var(--success)', fontWeight: 700 }}>100% Functional</span>
                  </div>
                </div>
              </div>
            </div>
          </FadeIn>

          {/* Bento Card 2: Sub-2ms Latency */}
          <FadeIn>
            <div
              className="liquid-glass"
              style={{
                borderRadius: '24px',
                padding: '36px 28px',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div
                  style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '12px',
                    background: 'rgba(121, 40, 202, 0.15)',
                    border: '1px solid rgba(121, 40, 202, 0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--secondary)',
                    marginBottom: '20px',
                  }}
                >
                  <Zap size={22} />
                </div>
                <h3 style={{ fontSize: '22px', fontWeight: 700, margin: '0 0 12px', color: '#ffffff' }}>Sub-2ms Zero Latency</h3>
                <p style={{ color: 'rgba(255, 255, 255, 0.65)', lineHeight: 1.6, fontSize: '14px', margin: 0 }}>
                  Pre-click evaluation completes in local RAM before browser network threads open a TCP connection. Zero page lag, zero battery drain.
                </p>
              </div>
              <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--secondary)' }}>
                <span>AVERAGE BENCHMARK: 1.42ms</span>
              </div>
            </div>
          </FadeIn>

          {/* Bento Card 3: Zero-Day Scam Detection */}
          <FadeIn delay={0.1}>
            <div
              className="liquid-glass"
              style={{
                borderRadius: '24px',
                padding: '36px 28px',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div
                  style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '12px',
                    background: 'rgba(16, 185, 129, 0.15)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--success)',
                    marginBottom: '20px',
                  }}
                >
                  <Shield size={22} />
                </div>
                <h3 style={{ fontSize: '22px', fontWeight: 700, margin: '0 0 12px', color: '#ffffff' }}>Zero-Day Heuristics</h3>
                <p style={{ color: 'rgba(255, 255, 255, 0.65)', lineHeight: 1.6, fontSize: '14px', margin: 0 }}>
                  Traditional lists take hours to flag new scams. Phishtra analyzes lexical entropy, punycode IDNs, and token patterns to deflect newly deployed scams on day zero.
                </p>
              </div>
              <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>
                <span>142+ HEURISTIC MATRICES</span>
              </div>
            </div>
          </FadeIn>

          {/* Bento Card 4: Universal Multi-Device Coverage */}
          <FadeIn delay={0.2}>
            <div
              className="liquid-glass"
              style={{
                borderRadius: '24px',
                padding: '36px 28px',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div
                  style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '12px',
                    background: 'rgba(0, 240, 255, 0.15)',
                    border: '1px solid rgba(0, 240, 255, 0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--primary)',
                    marginBottom: '20px',
                  }}
                >
                  <Globe size={22} />
                </div>
                <h3 style={{ fontSize: '22px', fontWeight: 700, margin: '0 0 12px', color: '#ffffff' }}>Universal Protection</h3>
                <p style={{ color: 'rgba(255, 255, 255, 0.65)', lineHeight: 1.6, fontSize: '14px', margin: 0 }}>
                  One cohesive protection ecosystem across Chrome, Safari, Edge, Firefox, Android, and iOS. Seamless security wherever you browse.
                </p>
              </div>
              <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--primary)' }}>
                <span>CROSS-PLATFORM READY</span>
              </div>
            </div>
          </FadeIn>

          {/* NovaAI-Style Frosted 3-Item Capability Panel */}
          <FadeIn style={{ gridColumn: '1 / -1', marginTop: '12px' }}>
            <div
              className="liquid-glass"
              style={{
                borderRadius: '24px',
                padding: '12px 32px',
                background: 'rgba(5, 9, 20, 0.5)',
                border: '1px solid rgba(0, 240, 255, 0.18)',
                boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5), 0 0 40px rgba(0, 240, 255, 0.08)',
                backdropFilter: 'blur(24px)',
                WebkitBackdropFilter: 'blur(24px)',
              }}
            >
              {[
                {
                  idx: '01',
                  title: 'Real-Time Pre-Click Vision',
                  body: 'Parses incoming URLs at the event hook level and deflects typosquatted and homoglyph lookalikes before browser socket connection opens.',
                },
                {
                  idx: '02',
                  title: 'Layered Cryptographic Proof',
                  body: 'Employs Ed25519-signed local heuristic matrices and SHA-256 fingerprint verification with zero external remote queries.',
                },
                {
                  idx: '03',
                  title: 'Zero-Battery Adaptive Speed',
                  body: 'Pre-compiled WebAssembly memory footprint consumes under 5MB of RAM with less than 0.01% CPU utilization during active browsing.',
                },
              ].map((cap, cIdx) => (
                <div
                  key={cIdx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '24px',
                    padding: '24px 0',
                    borderBottom: cIdx < 2 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--primary)', fontWeight: 800 }}>
                      {cap.idx}
                    </span>
                    <h4 style={{ fontSize: '18px', fontWeight: 700, color: '#ffffff', margin: 0, fontFamily: 'var(--font-heading)' }}>
                      {cap.title}
                    </h4>
                  </div>
                  <p style={{ margin: 0, fontSize: '14px', color: 'rgba(255, 255, 255, 0.65)', maxWidth: '580px', lineHeight: 1.55 }}>
                    {cap.body}
                  </p>
                </div>
              ))}
            </div>
          </FadeIn>

        </div>
      </div>
    </section>
  );
}
