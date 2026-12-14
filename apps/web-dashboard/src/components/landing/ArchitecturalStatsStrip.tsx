interface SpecItem {
  value: string;
  label: string;
  sublabel: string;
}

const SPECS: SpecItem[] = [
  {
    value: 'Local WASM',
    label: 'Execution Runtime',
    sublabel: 'URL parsing and rule matching run inside browser memory',
  },
  {
    value: 'None',
    label: 'URL Telemetry',
    sublabel: 'Visited links and form inputs stay off external servers',
  },
  {
    value: '5 Stages',
    label: 'Inspection Pipeline',
    sublabel: 'Normalization, homoglyphs, rules, policy, and DOM flags',
  },
  {
    value: '1.14% / 0.00%',
    label: 'Measured Recall / FPR',
    sublabel: 'Block-level on 7,880 PhishTank & 1,289 real-web links (4.12% / 1.40% at Warn+)',
  },
];

export default function ArchitecturalStatsStrip() {
  return (
    <section
      style={{
        position: 'relative',
        zIndex: 15,
        padding: '0 24px',
        marginTop: '20px',
        marginBottom: '30px',
      }}
    >
      <div
        style={{
          maxWidth: '1240px',
          margin: '0 auto',
          borderRadius: '10px',
          padding: '28px 24px',
          background: '#090d16',
          border: '1px solid rgba(255, 255, 255, 0.1)',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '0',
            alignItems: 'stretch',
          }}
          className="stats-strip-grid"
        >
          <style>{`
            @media (max-width: 960px) {
              .stats-strip-grid {
                grid-template-columns: repeat(2, 1fr) !important;
                row-gap: 28px !important;
              }
              .stats-cell {
                border-left: none !important;
              }
            }
            @media (max-width: 540px) {
              .stats-strip-grid {
                grid-template-columns: 1fr !important;
              }
            }
          `}</style>

          {SPECS.map((spec, idx) => (
            <div
              key={spec.label}
              className="stats-cell"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                textAlign: 'left',
                padding: '4px 24px',
                borderLeft: idx > 0 ? '1px solid rgba(255, 255, 255, 0.08)' : 'none',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'rgba(255, 255, 255, 0.55)',
                  marginBottom: '8px',
                }}
              >
                {spec.label}
              </span>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: spec.value.startsWith('[') ? '15px' : '24px',
                  fontWeight: 700,
                  color: spec.value.startsWith('[') ? '#94a3b8' : '#ffffff',
                  marginBottom: '6px',
                  lineHeight: 1.2,
                }}
              >
                {spec.value}
              </div>
              <p
                style={{
                  fontFamily: 'var(--font-sans)',
                  fontSize: '13px',
                  color: 'rgba(255, 255, 255, 0.62)',
                  lineHeight: 1.5,
                  margin: 0,
                }}
              >
                {spec.sublabel}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
