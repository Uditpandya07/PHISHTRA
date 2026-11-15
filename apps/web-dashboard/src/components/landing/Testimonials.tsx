import { ShieldCheck, Lock, Cpu, WifiOff } from 'lucide-react';
import FadeIn from '../animations/FadeIn';

const GUARANTEES = [
  {
    icon: Lock,
    title: 'Zero Cloud URL Egress',
    subtitle: 'Strict On-Device Privacy',
    text: 'Every URL inspection, lexical check, and homoglyph comparison runs inside your browser or device memory. No browsing history or visited links are sent to remote servers.',
  },
  {
    icon: Cpu,
    title: 'Local WebAssembly Engine',
    subtitle: 'Sub-2ms Evaluation',
    text: 'Compiled heuristics execute locally without waiting for cloud round-trips, keeping page navigation responsive while inspecting links before navigation completes.',
  },
  {
    icon: WifiOff,
    title: 'Air-Gapped Reliability',
    subtitle: 'Offline Rule Packs',
    text: 'Signed local rule matrices continue protecting endpoints even on restricted networks or when external telemetry and cloud APIs are unreachable.',
  },
  {
    icon: ShieldCheck,
    title: 'Transparent Architecture',
    subtitle: 'Auditable Controls',
    text: 'Clear separation between local endpoint inspection and optional enterprise license management, with zero third-party ad or analytics trackers.',
  },
];

export default function Testimonials() {
  return (
    <section style={{ padding: '40px 24px 30px', background: 'transparent', position: 'relative', zIndex: 10 }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
        <FadeIn>
          <div style={{ textAlign: 'center', marginBottom: '28px' }}>
            <h2 style={{ fontSize: 'clamp(32px, 4vw, 48px)', fontWeight: 800, fontFamily: 'var(--font-heading)', margin: '0 0 16px', color: 'var(--text-primary)' }}>
              Built for verifiable security.
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '18px', maxWidth: '640px', margin: '0 auto' }}>
              Architectural guarantees you can inspect directly—no opaque cloud proxies and no unverified marketing claims.
            </p>
          </div>
        </FadeIn>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '24px',
          }}
        >
          {GUARANTEES.map((item, i) => {
            const Icon = item.icon;
            return (
              <FadeIn key={item.title} delay={i * 0.08}>
                <div
                  style={{
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(0, 240, 255, 0.12)',
                    boxShadow: '0 4px 30px rgba(0, 0, 0, 0.2)',
                    borderRadius: '16px',
                    padding: '28px',
                    height: '100%',
                    backdropFilter: 'blur(12px)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '12px',
                      background: 'rgba(0, 240, 181, 0.1)',
                      border: '1px solid rgba(0, 240, 181, 0.25)',
                      color: '#00f0b5',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={20} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '17px' }}>{item.title}</div>
                    <div style={{ fontSize: '12.5px', color: '#00f0b5', marginTop: 2 }}>{item.subtitle}</div>
                  </div>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.6, margin: 0, flex: 1 }}>
                    {item.text}
                  </p>
                </div>
              </FadeIn>
            );
          })}
        </div>
      </div>
    </section>
  );
}
