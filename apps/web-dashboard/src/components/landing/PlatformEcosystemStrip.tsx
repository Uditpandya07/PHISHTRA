import { motion } from 'framer-motion';

const PLATFORMS = [
  {
    name: 'Google Chrome',
    status: 'READY',
    desc: 'Manifest V3 + WASM',
    active: true,
    icon: (
      <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
        <circle cx="24" cy="24" r="21" fill="#F4B400" />
        <path d="M24 3A21 21 0 0 1 42.19 13.5H24V24L13.5 5.81A20.9 20.9 0 0 1 24 3Z" fill="#DB4437" />
        <path d="M5.81 13.5A21 21 0 0 0 24 45L34.5 26.81L24 24L13.5 5.81A21 21 0 0 0 5.81 13.5Z" fill="#0F9D58" />
        <circle cx="24" cy="24" r="9.5" fill="#FFFFFF" />
        <circle cx="24" cy="24" r="7.5" fill="#4285F4" />
      </svg>
    ),
  },
  {
    name: 'Microsoft Edge',
    status: 'READY',
    desc: 'Chromium Native',
    active: true,
    icon: (
      <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
        <path
          d="M42.5 25.5C42.5 14.7 33.8 6 23 6C12.2 6 3.5 14.7 3.5 25.5C3.5 34.4 9.5 41.9 17.7 44.2C14.1 40.8 13.2 35.1 15.8 30.8C17.8 27.5 21.8 26 25.6 26.8C29.4 27.6 32.5 30.8 32.5 34.8C32.5 37.9 30.5 40.6 27.7 41.6C36.2 40.1 42.5 33.5 42.5 25.5Z"
          fill="#0078D4"
        />
        <path
          d="M15.8 30.8C13.2 35.1 14.1 40.8 17.7 44.2C20.1 44.9 22.7 45.1 25.3 44.8C29.8 44.3 33.9 42.2 36.9 39C31.8 41.1 25.5 39.2 22.8 34.3C21.2 31.5 21.5 28.2 23.4 25.8C20.5 26.2 17.6 27.8 15.8 30.8Z"
          fill="#00D2FF"
        />
      </svg>
    ),
  },
  {
    name: 'Brave Browser',
    status: 'READY',
    desc: 'Zero-Telemetry Fit',
    active: true,
    icon: (
      <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
        <path d="M24 4L40 10.5L36.5 32.5L24 44L11.5 32.5L8 10.5L24 4Z" fill="#FB542B" />
        <path d="M24 12L33 16L30.5 29L24 35L17.5 29L15 16L24 12Z" fill="#FFFFFF" />
        <path d="M18.5 20L24 23.5L29.5 20L27.5 27.5L24 31L20.5 27.5L18.5 20Z" fill="#FB542B" />
      </svg>
    ),
  },
  {
    name: 'Opera',
    status: 'READY',
    desc: 'Chromium Extension',
    active: true,
    icon: (
      <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
        <ellipse cx="24" cy="24" rx="18" ry="20" fill="#FF1B2D" />
        <ellipse cx="24" cy="24" rx="8" ry="12" fill="#090E18" />
      </svg>
    ),
  },
  {
    name: 'Android App',
    status: 'COMING SOON',
    desc: 'SMS & Link Guard',
    active: false,
    icon: (
      <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
        <path d="M11 29C11 21.8 16.8 16 24 16C31.2 16 37 21.8 37 29H11Z" fill="#3DDC84" />
        <path d="M17.5 17.5L14 11.5M30.5 17.5L34 11.5" stroke="#3DDC84" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="19" cy="23.5" r="1.8" fill="#090E18" />
        <circle cx="29" cy="23.5" r="1.8" fill="#090E18" />
      </svg>
    ),
  },
  {
    name: 'iOS App',
    status: 'COMING SOON',
    desc: 'Safari & iMessage Shield',
    active: false,
    icon: (
      <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
        <path
          d="M32.4 25.2C32.4 21.1 35.8 19 36 18.9C34 16 31 15.6 29.9 15.5C27.3 15.2 24.8 17 23.5 17C22.2 17 20.1 15.5 18 15.6C15.2 15.6 12.6 17.2 11.2 19.7C8.2 24.8 10.4 32.4 13.3 36.6C14.7 38.7 16.4 41 18.6 40.9C20.8 40.8 21.6 39.5 24.2 39.5C26.8 39.5 27.5 40.9 29.8 40.8C32.1 40.8 33.6 38.7 35 36.6C36.6 34.2 37.3 31.9 37.3 31.8C37.2 31.7 32.4 29.9 32.4 25.2Z"
          fill="#E2E8F0"
        />
        <path d="M28.1 12.7C29.3 11.3 30.1 9.3 29.9 7.3C28.2 7.4 26.1 8.4 24.9 9.8C23.8 11.1 22.9 13.1 23.1 15.1C25 15.2 26.9 14.1 28.1 12.7Z" fill="#E2E8F0" />
      </svg>
    ),
  },
  {
    name: 'Desktop App',
    status: 'COMING SOON',
    desc: 'Windows & macOS',
    active: false,
    icon: (
      <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
        <rect x="6" y="9" width="36" height="24" rx="3" stroke="#94A3B8" strokeWidth="2.5" fill="rgba(148,163,184,0.12)" />
        <path d="M18 39H30M24 33V39" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    ),
  },
];

export default function PlatformEcosystemStrip() {
  return (
    <section style={{ padding: '36px 24px', position: 'relative', zIndex: 10 }}>
      <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.45 }}
          style={{ textAlign: 'center', marginBottom: '26px' }}
        >
          <span
            style={{
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.12em',
              color: '#00e1ff',
              textTransform: 'uppercase',
            }}
          >
            CROSS-BROWSER &amp; ENDPOINT ECOSYSTEM
          </span>
          <h3
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(22px, 3vw, 30px)',
              fontWeight: 700,
              color: '#ffffff',
              margin: '8px 0 0',
            }}
          >
            Runs Natively Everywhere You Browse
          </h3>
        </motion.div>

        {/* Row 1: 4 Active Browsers (symmetric 4-col grid) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '16px',
            marginBottom: '16px',
          }}
        >
          {PLATFORMS.filter((p) => p.active).map((p, idx) => (
            <motion.div
              key={p.name}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.4, delay: idx * 0.06 }}
              whileHover={{ y: -4, borderColor: 'rgba(0, 225, 255, 0.55)' }}
              className="liquid-glass"
              style={{
                padding: '20px',
                borderRadius: '18px',
                border: '1px solid rgba(0, 225, 255, 0.25)',
                background: 'linear-gradient(160deg, rgba(0, 225, 255, 0.06) 0%, rgba(9, 14, 24, 0.8) 60%)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '14px',
                  background: 'rgba(0, 225, 255, 0.08)',
                  border: '1px solid rgba(0, 225, 255, 0.22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {p.icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: '15px', color: '#ffffff' }}>
                    {p.name}
                  </div>
                  <span
                    style={{
                      fontSize: '9.5px',
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '9999px',
                      background: 'rgba(0, 225, 255, 0.14)',
                      color: '#00e1ff',
                      border: '1px solid rgba(0, 225, 255, 0.3)',
                    }}
                  >
                    {p.status}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.58)', marginTop: '4px' }}>
                  {p.desc}
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Row 2: 3 Upcoming Native Apps (symmetric 3-col grid, no orphan card) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '16px',
          }}
        >
          {PLATFORMS.filter((p) => !p.active).map((p, idx) => (
            <motion.div
              key={p.name}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.4, delay: 0.2 + idx * 0.06 }}
              whileHover={{ y: -3, borderColor: 'rgba(255, 255, 255, 0.28)' }}
              className="liquid-glass"
              style={{
                padding: '18px 20px',
                borderRadius: '18px',
                border: '1px dashed rgba(255, 255, 255, 0.16)',
                background: 'rgba(9, 14, 24, 0.55)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {p.icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: '14.5px', color: '#ffffff' }}>
                    {p.name}
                  </div>
                  <span
                    style={{
                      fontSize: '9.5px',
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '9999px',
                      background: 'rgba(255, 255, 255, 0.07)',
                      color: 'rgba(255, 255, 255, 0.65)',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                    }}
                  >
                    {p.status}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.5)', marginTop: '4px' }}>
                  {p.desc}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
