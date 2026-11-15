import { useEffect, useState, useRef } from 'react';
import { motion, useInView } from 'framer-motion';
import { Zap, ShieldCheck, Cpu, Lock } from 'lucide-react';

interface MetricItem {
  prefix?: string;
  value: number;
  decimals: number;
  suffix: string;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties }>;
}

const METRICS: MetricItem[] = [
  {
    prefix: '< ',
    value: 2.0,
    decimals: 1,
    suffix: ' ms',
    label: 'Instant Link Check',
    sublabel: 'Checked on your device before the page opens',
    icon: Zap,
  },
  {
    prefix: '',
    value: 0.0,
    decimals: 2,
    suffix: ' %',
    label: 'Browsing Data Shared',
    sublabel: 'We never see or store the websites you visit',
    icon: Lock,
  },
  {
    prefix: '',
    value: 5,
    decimals: 0,
    suffix: ' Layers',
    label: 'Scam Detection Checks',
    sublabel: 'Checks spelling, lookalike letters, links, forms & rules',
    icon: Cpu,
  },
  {
    prefix: '',
    value: 100,
    decimals: 0,
    suffix: ' %',
    label: 'Works Offline',
    sublabel: 'Protects you even without an internet connection',
    icon: ShieldCheck,
  },
];

function CountUp({ end, decimals, duration = 1.6 }: { end: number; decimals: number; duration?: number }) {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-50px' });

  useEffect(() => {
    if (!inView) return;
    let startTime: number | null = null;
    let frame: number;

    const animate = (time: number) => {
      if (!startTime) startTime = time;
      const progress = Math.min((time - startTime) / (duration * 1000), 1);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(eased * end);
      if (progress < 1) {
        frame = requestAnimationFrame(animate);
      }
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [inView, end, duration]);

  return <span ref={ref}>{count.toFixed(decimals)}</span>;
}

export default function ArchitecturalStatsStrip() {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInView(containerRef, { once: true, margin: '-60px' });

  return (
    <section
      ref={containerRef}
      style={{
        position: 'relative',
        zIndex: 15,
        padding: '0 24px',
        marginTop: '20px',
        marginBottom: '30px',
      }}
    >
      <div
        className="liquid-glass"
        style={{
          maxWidth: '1240px',
          margin: '0 auto',
          borderRadius: '24px',
          padding: '36px 28px',
          background: 'rgba(5, 9, 20, 0.55)',
          border: '1px solid rgba(0, 240, 255, 0.2)',
          boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5), 0 0 40px rgba(0, 240, 255, 0.1)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '0',
            alignItems: 'center',
          }}
          className="stats-strip-grid"
        >
          <style>{`
            @media (max-width: 960px) {
              .stats-strip-grid {
                grid-template-columns: repeat(2, 1fr) !important;
                row-gap: 32px !important;
              }
              .stats-divider {
                display: none !important;
              }
            }
            @media (max-width: 540px) {
              .stats-strip-grid {
                grid-template-columns: 1fr !important;
              }
            }
          `}</style>

          {METRICS.map((metric, idx) => {
            const Icon = metric.icon;
            return (
              <div
                key={idx}
                style={{
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  padding: '0 20px',
                }}
              >
                {/* Hairline ScaleY Vertical Divider (from Security #5) */}
                {idx > 0 && (
                  <motion.div
                    initial={{ scaleY: 0 }}
                    animate={inView ? { scaleY: 1 } : { scaleY: 0 }}
                    transition={{ duration: 0.8, delay: 0.2 + idx * 0.1, ease: [0.16, 1, 0.3, 1] }}
                    className="stats-divider"
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: '10%',
                      bottom: '10%',
                      width: '1px',
                      background: 'linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(0,240,255,0.4) 50%, rgba(255,255,255,0.04) 100%)',
                      transformOrigin: 'center',
                    }}
                  />
                )}

                {/* Micro Icon */}
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    background: 'rgba(0, 240, 255, 0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--primary)',
                    marginBottom: '10px',
                  }}
                >
                  <Icon size={16} />
                </div>

                {/* Animated Metric Number */}
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 'clamp(28px, 3.2vw, 42px)',
                    fontWeight: 800,
                    color: '#ffffff',
                    lineHeight: 1.1,
                    marginBottom: '6px',
                    letterSpacing: '-0.02em',
                  }}
                >
                  <span style={{ color: 'var(--primary)', fontSize: '0.85em' }}>{metric.prefix}</span>
                  <CountUp end={metric.value} decimals={metric.decimals} />
                  <span style={{ color: 'rgba(255, 255, 255, 0.4)', fontSize: '0.8em' }}>{metric.suffix}</span>
                </div>

                {/* Title */}
                <h4
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '14px',
                    fontWeight: 700,
                    color: '#ffffff',
                    margin: '0 0 4px',
                  }}
                >
                  {metric.label}
                </h4>

                {/* Description */}
                <p
                  style={{
                    fontFamily: 'var(--font-sans)',
                    fontSize: '12px',
                    color: 'rgba(255, 255, 255, 0.55)',
                    lineHeight: 1.4,
                    margin: 0,
                    maxWidth: '220px',
                  }}
                >
                  {metric.sublabel}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
