import { ShieldCheck, Lock, Cpu, WifiOff } from 'lucide-react';

const GUARANTEES = [
  {
    icon: Lock,
    title: 'Zero Cloud URL Egress',
    subtitle: 'Strict On-Device Privacy',
    text: 'URL inspection, lexical checks, and homoglyph comparison run inside your browser or device memory. Visited links stay off remote servers.',
  },
  {
    icon: Cpu,
    title: 'Local WebAssembly Engine',
    subtitle: 'Client-Side Evaluation',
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
    text: 'Clear separation between local endpoint inspection and optional enterprise license management.',
  },
];

export default function Testimonials() {
  return (
    <section style={{ padding: '48px 24px 36px', background: 'transparent', position: 'relative', zIndex: 10 }}>
      <style>{`
        .guarantees-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          background: rgba(9, 13, 22, 0.88);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 12px;
          overflow: hidden;
        }
        .guarantee-cell {
          padding: 28px 32px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          border-right: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .guarantee-cell:nth-child(2n) {
          border-right: none;
        }
        .guarantee-cell:nth-last-child(-n+2) {
          border-bottom: none;
        }
        @media (max-width: 760px) {
          .guarantees-grid {
            grid-template-columns: 1fr;
          }
          .guarantee-cell {
            border-right: none;
          }
          .guarantee-cell:nth-last-child(-n+2) {
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          }
          .guarantee-cell:last-child {
            border-bottom: none;
          }
        }
      `}</style>

      <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
        <div style={{ marginBottom: '24px' }}>
          <h2 style={{ fontSize: 'clamp(28px, 3.6vw, 40px)', fontWeight: 800, fontFamily: 'var(--font-heading)', margin: '0 0 8px', color: 'var(--text-primary)' }}>
            Verifiable local architecture.
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '16px', maxWidth: '640px', margin: 0 }}>
            Inspect how links are checked on your device without opaque cloud proxies.
          </p>
        </div>

        <div className="guarantees-grid">
          {GUARANTEES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="guarantee-cell">
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '8px',
                      background: 'rgba(0, 225, 255, 0.1)',
                      border: '1px solid rgba(0, 225, 255, 0.25)',
                      color: '#00e1ff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '16.5px', lineHeight: 1.25 }}>
                      {item.title}
                    </div>
                    <div style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'rgba(0, 225, 255, 0.85)', marginTop: '2px' }}>
                      {item.subtitle}
                    </div>
                  </div>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.6, margin: 0 }}>
                  {item.text}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
