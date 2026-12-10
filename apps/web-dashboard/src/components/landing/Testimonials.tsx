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
      <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
        <div style={{ marginBottom: '28px', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '20px' }}>
          <h2 style={{ fontSize: 'clamp(28px, 3.6vw, 42px)', fontWeight: 800, fontFamily: 'var(--font-heading)', margin: '0 0 10px', color: 'var(--text-primary)' }}>
            Verifiable local architecture.
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '16px', maxWidth: '640px', margin: 0 }}>
            Inspect how links are checked on your device without opaque cloud proxies.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '24px 40px',
          }}
        >
          {GUARANTEES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                style={{
                  borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                  paddingTop: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#00e1ff' }}>
                  <Icon size={18} aria-hidden="true" />
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '17px' }}>{item.title}</span>
                  <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'rgba(255, 255, 255, 0.5)', marginLeft: 'auto' }}>
                    {item.subtitle}
                  </span>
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
