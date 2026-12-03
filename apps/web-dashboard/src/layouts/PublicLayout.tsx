import { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { initGA, trackPageView } from '../utils/analytics';
import { LogOut, Menu, X, Download, Shield } from 'lucide-react';
import Chatbot from '../components/Chatbot';
import { AnimatePresence } from 'framer-motion';
import AnimatedPage from '../components/animations/AnimatedPage';
import Breadcrumbs from '../components/Breadcrumbs';
import BrowserInstallModal from '../components/BrowserInstallModal';
import BackgroundAtmosphere from '../components/landing/BackgroundAtmosphere';
import CookieConsent from '../components/CookieConsent';
import ContactModal from '../components/ContactModal';

export default function PublicLayout() {
  const [isLoggedIn, setIsLoggedIn] = useState(localStorage.getItem('isLoggedIn') === 'true');
  const [userEmail, setUserEmail] = useState(localStorage.getItem('userEmail') || '');
  const [menuOpen, setMenuOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [contactDefaults, setContactDefaults] = useState<{ category?: string; subject?: string }>({});

  useEffect(() => {
    const onOpenContact = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      setContactDefaults({ category: detail.category || 'general', subject: detail.subject || '' });
      setIsContactOpen(true);
    };
    const onOpenInstall = () => setIsInstallModalOpen(true);
    window.addEventListener('open-contact-modal', onOpenContact);
    window.addEventListener('open-install-modal', onOpenInstall);
    return () => {
      window.removeEventListener('open-contact-modal', onOpenContact);
      window.removeEventListener('open-install-modal', onOpenInstall);
    };
  }, []);

  useEffect(() => {
    const handleAuthChange = () => {
      setIsLoggedIn(localStorage.getItem('isLoggedIn') === 'true');
      setUserEmail(localStorage.getItem('userEmail') || '');
    };
    window.addEventListener('auth-change', handleAuthChange);
    return () => window.removeEventListener('auth-change', handleAuthChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('dark');
    localStorage.setItem('theme', 'dark');
  }, []);

  const location = useLocation();

  useEffect(() => {
    initGA();
    trackPageView(location.pathname + location.search);
  }, [location.pathname, location.search]);
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('contact') === '1') {
      setContactDefaults({
        category: params.get('category') || 'license_revoked',
        subject: params.get('subject') || 'License Revoked / Support Request',
      });
      setIsContactOpen(true);
    }
  }, [location.search]);

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      const element = document.getElementById(id);
      if (element) {
        setTimeout(() => {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 150);
      }
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  const handleLogout = () => {
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('token');
    setIsLoggedIn(false);
    setUserEmail('');
    window.dispatchEvent(new Event('auth-change'));
    navigate('/login');
  };

  const isAdmin = isLoggedIn && userEmail.toLowerCase() === 'admin@phishtra.com';

  return (
    <div className="public-layout" style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', overflowX: 'hidden' }}>
      <a
        href="#main-content"
        style={{
          position: 'absolute',
          left: '-9999px',
          top: 'auto',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
        }}
        onFocus={(e) => {
          e.currentTarget.style.left = '16px';
          e.currentTarget.style.top = '16px';
          e.currentTarget.style.width = 'auto';
          e.currentTarget.style.height = 'auto';
          e.currentTarget.style.padding = '10px 16px';
          e.currentTarget.style.borderRadius = '9999px';
          e.currentTarget.style.background = '#ffffff';
          e.currentTarget.style.color = '#000000';
          e.currentTarget.style.zIndex = '10000';
          e.currentTarget.style.fontWeight = '600';
          e.currentTarget.style.fontSize = '13px';
        }}
        onBlur={(e) => {
          e.currentTarget.style.left = '-9999px';
          e.currentTarget.style.width = '1px';
          e.currentTarget.style.height = '1px';
        }}
      >
        Skip to main content
      </a>
      {/* Master Cinematic Background Stage Across All Header Pages */}
      <BackgroundAtmosphere />

      {/* Header (Apogee Floating Island Standard) */}
      <header style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: 'rgba(8, 10, 25, 0.75)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        padding: '14px 28px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
      }}>
        {/* Logo */}
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: '#ffffff' }}>
          <img src="/phishtra-android-icon.png" alt="Phishtra Icon" width={32} height={32} style={{ objectFit: 'contain' }} />
          <span style={{ fontFamily: 'var(--font-logo)', fontWeight: 800, fontSize: '22px', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1, display: 'inline-flex', alignItems: 'baseline' }}>
            Phish<span style={{ color: 'var(--primary)', lineHeight: 1 }}>tra</span>
          </span>
        </Link>

        {/* Center Desktop Nav Pill (Apogee 52px Standard) */}
        <nav className="desktop-nav" style={{
          display: 'flex',
          alignItems: 'center',
          height: '48px',
          padding: '4px 8px',
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '999px',
          backdropFilter: 'blur(16px)',
          gap: '4px',
        }}>
          {[
            { to: '/', label: 'Overview' },
            { to: '/threat-lab', label: 'Threat Lab' },
            { to: '/features', label: 'Architecture' },
            { to: '/pricing', label: 'Pricing' },
            ...(isLoggedIn ? [{ to: '/portal', label: 'Portal' }] : []),
          ].map(({ to, label }) => {
            const active = location.pathname === to;
            return (
              <Link
                key={to}
                to={to}
                style={{
                  textDecoration: 'none',
                  color: active ? '#00e1ff' : 'rgba(255, 255, 255, 0.7)',
                  background: active ? 'rgba(0, 225, 255, 0.14)' : 'transparent',
                  border: active ? '1px solid rgba(0, 225, 255, 0.35)' : '1px solid transparent',
                  padding: '6px 14px',
                  borderRadius: '999px',
                  fontWeight: active ? 600 : 500,
                  fontSize: '13.5px',
                  transition: 'all 0.2s ease',
                }}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Right Auth Pill (Apogee 3px Outer Margin Standard) */}
        <div className="desktop-nav" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              height: '48px',
              padding: '3px',
              background: 'rgba(0, 0, 0, 0.45)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '14px',
              backdropFilter: 'blur(20px)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            {isAdmin && (
              <Link
                to="/admin"
                style={{
                  height: '42px',
                  padding: '0 14px',
                  borderRadius: '9999px',
                  background: 'rgba(0, 225, 255, 0.12)',
                  border: '1px solid rgba(0, 225, 255, 0.35)',
                  color: '#00e1ff',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.2s ease',
                }}
              >
                <Shield size={13} /> Admin Portal
              </Link>
            )}

            {isLoggedIn ? (
              <button
                onClick={handleLogout}
                style={{
                  height: '42px',
                  padding: '0 18px',
                  borderRadius: '11px',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--error)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <LogOut size={14} /> Sign Out
              </button>
            ) : (
              <Link
                to="/login"
                style={{
                  height: '42px',
                  padding: '0 18px',
                  borderRadius: '11px',
                  background: 'transparent',
                  color: 'rgba(255, 255, 255, 0.85)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '13px',
                  fontWeight: 600,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'color 0.2s ease',
                }}
              >
                Sign In
              </Link>
            )}

            <button
              onClick={() => setIsInstallModalOpen(true)}
              style={{
                height: '38px',
                padding: '0 18px',
                borderRadius: '9999px',
                background: '#00e1ff',
                color: '#040812',
                fontFamily: 'var(--font-sans)',
                fontSize: '12.5px',
                fontWeight: 700,
                border: 'none',
                boxShadow: '0 0 18px rgba(0, 225, 255, 0.28)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'opacity 0.2s ease',
              }}
            >
              <Download size={14} /> Install Free
            </button>
          </div>
        </div>

        {/* Mobile Control Indicators */}
        <div className="mobile-nav-controls" style={{ display: 'none', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              borderRadius: '10px',
              cursor: 'pointer',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '42px',
              height: '42px',
            }}
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {/* Mobile Nav Overlay Dropdown */}
      {menuOpen && (
        <nav className="mobile-nav-overlay" style={{
          position: 'fixed',
          top: '68px',
          left: 0,
          width: '100%',
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-color)',
          zIndex: 99,
          display: 'flex',
          flexDirection: 'column',
          padding: '20px 24px',
          gap: 16,
          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
        }}>
          <Link to="/" onClick={() => setMenuOpen(false)} style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 600,
            fontSize: '16px'
          }}>
            Home
          </Link>
          <Link to="/threat-lab" onClick={() => setMenuOpen(false)} style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/threat-lab' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 600,
            fontSize: '16px'
          }}>
            Threat Lab
          </Link>
          <a href="/#architecture" onClick={() => setMenuOpen(false)} style={{ 
            textDecoration: 'none', 
            color: 'var(--text-secondary)',
            fontWeight: 600,
            fontSize: '16px'
          }}>
            Rust Architecture
          </a>
          <Link to="/features" onClick={() => setMenuOpen(false)} style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/features' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 600,
            fontSize: '16px'
          }}>
            Features
          </Link>
          <Link to="/pricing" onClick={() => setMenuOpen(false)} style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/pricing' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 600,
            fontSize: '16px'
          }}>
            Pricing
          </Link>

          <button
            onClick={() => { setIsInstallModalOpen(true); setMenuOpen(false); }}
            className="btn-gradient"
            style={{
              width: '100%',
              padding: '12px 16px',
              borderRadius: '12px',
              fontSize: '14px',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
              boxShadow: '0 0 20px rgba(0, 240, 255, 0.3)',
              border: 'none',
              color: 'var(--text-inverse)'
            }}
          >
            <Download size={16} /> Install Free Extension
          </button>
          
          {isAdmin && (
            <Link to="/admin" onClick={() => setMenuOpen(false)} style={{ 
              textDecoration: 'none', 
              color: '#00e1ff',
              fontWeight: 700,
              fontSize: '16px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <Shield size={16} /> Admin Portal
            </Link>
          )}

          {isLoggedIn && (
            <Link to="/portal" onClick={() => setMenuOpen(false)} style={{ 
              textDecoration: 'none', 
              color: location.pathname === '/portal' ? 'var(--primary)' : 'var(--text-secondary)',
              fontWeight: 600,
              fontSize: '16px'
            }}>
              User Portal
            </Link>
          )}

          {isAdmin && (
            <Link to="/admin" onClick={() => setMenuOpen(false)} className="btn-secondary" style={{ padding: '10px 16px', fontSize: '14px', borderRadius: '8px', textAlign: 'center', width: '100%' }}>
              Admin Console
            </Link>
          )}

          {isLoggedIn ? (
            <button onClick={() => { handleLogout(); setMenuOpen(false); }} className="btn-secondary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 16px', fontSize: '14px', borderRadius: '8px', color: 'var(--error)', borderColor: 'rgba(255,50,50,0.2)', cursor: 'pointer', width: '100%' }}>
              <LogOut size={16} /> Sign Out
            </button>
          ) : (
            <Link to="/login" onClick={() => setMenuOpen(false)} className="btn-gradient" style={{ padding: '10px 16px', fontSize: '14px', borderRadius: '8px', textAlign: 'center', width: '100%' }}>
              Sign In
            </Link>
          )}
        </nav>
      )}

      {/* Main Content Area */}
      <main id="main-content" style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 10 }}>
        <div className="noise-overlay" />
        <div className="aurora-bg" />
        {location.pathname !== '/' && <Breadcrumbs />}
                <AnimatePresence mode="wait">
          <AnimatedPage key={location.pathname}>
            <Outlet />
          </AnimatedPage>
        </AnimatePresence>
      </main>

      {/* Professional Footer */}
      <footer className="site-footer" style={{
        position: 'relative',
        zIndex: 10,
        background: 'rgba(5, 8, 18, 0.65)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        borderTop: '1px solid rgba(0, 240, 255, 0.15)',
        padding: '60px 32px 30px',
      }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', flexWrap: 'wrap', gap: '40px', justifyContent: 'space-between' }}>
          
          {/* Brand Section */}
          <div style={{ flex: '1 1 250px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)' }}>
              <img src="/phishtra-android-icon.png" alt="Phishtra Icon" width={28} height={28} style={{ objectFit: 'contain' }} />
              <span style={{ fontFamily: 'var(--font-logo)', fontWeight: 800, fontSize: '20px', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Phish<span style={{ color: 'var(--primary)' }}>tra</span>
              </span>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6', margin: 0 }}>
              The next-generation on-device phishing defense system. Protecting your digital life without compromising your privacy.
            </p>
            <a
              href="https://phishx-app.vercel.app/"
              target="_blank"
              rel="noreferrer"
              aria-label="Also explore PhishX"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                width: 'fit-content',
                marginTop: 6,
                textDecoration: 'none',
                color: 'var(--text-secondary)',
                fontSize: '13px',
              }}
            >
              <span>Also explore</span>
              <img
                src="/phishx-logo.png"
                alt="PhishX"
                style={{ height: 34, width: 'auto', objectFit: 'contain', display: 'block' }}
              />
              <span style={{ color: '#00e1ff', fontSize: '14px' }}>&rarr;</span>
            </a>
          </div>

          {/* Links Section */}
          <div className="footer-links-grid" style={{ display: 'flex', flexWrap: 'wrap', gap: '60px', flex: '2 1 400px', justifyContent: 'flex-end' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h4 style={{ color: 'var(--text-primary)', fontSize: '15px', fontWeight: 600, margin: '0 0 4px 0' }}>Product</h4>
              <Link to="/features" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Features</Link>
              <Link to="/pricing" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Pricing</Link>
              <Link to="/extension" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Browser Extension</Link>
              <Link to="/mobile" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Mobile App</Link>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h4 style={{ color: 'var(--text-primary)', fontSize: '15px', fontWeight: 600, margin: '0 0 4px 0' }}>Resources</h4>
              <Link to="/docs" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Documentation</Link>
              <Link to="/api-reference" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>API Reference</Link>
              <Link to="/blog" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Security Blog</Link>
              <Link to="/threat-reports" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Threat Reports</Link>
              <Link to="/security" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Trust &amp; Security</Link>
              <Link to="/status" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>System Status</Link>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h4 style={{ color: 'var(--text-primary)', fontSize: '15px', fontWeight: 600, margin: '0 0 4px 0' }}>Company</h4>
              <Link to="/about" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>About Us</Link>
              <Link to="/careers" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Careers</Link>
              <button
                type="button"
                onClick={() => setIsContactOpen(true)}
                style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', color: 'var(--text-secondary)', fontSize: '14px', cursor: 'pointer' }}
              >
                Contact Support
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div style={{ 
          maxWidth: '1200px', 
          margin: '40px auto 0', 
          paddingTop: '20px', 
          borderTop: '1px solid rgba(128, 128, 128, 0.2)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 20
        }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', margin: 0 }}>
            &copy; {new Date().getFullYear()} Phishtra Inc. All rights reserved.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
            <Link to="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Privacy Policy</Link>
            <Link to="/terms" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Terms of Service</Link>
            <Link to="/dpa" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>DPA</Link>
            <Link to="/cookies" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Cookie Policy</Link>
            <Link to="/accessibility" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Accessibility</Link>
            <Link to="/sitemap" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Sitemap</Link>
          </div>
        </div>
      </footer>
      <Chatbot />

      {/* Sticky Mobile CTA & Mobile Layout */}
      <style>{`
        @media (min-width: 768px) {
          .mobile-sticky-cta { display: none !important; }
        }
        @media (max-width: 767px) {
          .phishtra-chatbot-fab {
            bottom: 84px !important;
            right: 16px !important;
          }
          .site-footer {
            padding: 40px 20px 96px !important;
          }
          .footer-links-grid {
            display: grid !important;
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 28px 20px !important;
            justify-content: start !important;
            width: 100% !important;
          }
        }
      `}</style>
      <div className="mobile-sticky-cta" style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        width: '100%',
        padding: '12px 16px',
        background: 'rgba(5, 5, 7, 0.9)',
        backdropFilter: 'blur(10px)',
        borderTop: '1px solid var(--border-color)',
        zIndex: 90,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center'
      }}>
        <Link to="/pricing" className="btn-gradient" style={{ width: '100%', textAlign: 'center', padding: '12px', fontSize: '16px', fontWeight: 700 }}>
          GET STARTED
        </Link>
      </div>

      <BrowserInstallModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
      />
      <ContactModal
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
        defaultCategory={contactDefaults.category}
        defaultSubject={contactDefaults.subject}
      />
      <CookieConsent />
    </div>
  );
}
