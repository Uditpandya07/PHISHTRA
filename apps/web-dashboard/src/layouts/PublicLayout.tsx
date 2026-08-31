import { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Sun, Moon, LogOut, Menu, X } from 'lucide-react';
import Chatbot from '../components/Chatbot';
import { AnimatePresence } from 'framer-motion';
import AnimatedPage from '../components/animations/AnimatedPage';
import Breadcrumbs from '../components/Breadcrumbs';

export default function PublicLayout() {
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('theme') === 'dark' || 
      (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  const [isLoggedIn, setIsLoggedIn] = useState(localStorage.getItem('isLoggedIn') === 'true');
  const [userEmail, setUserEmail] = useState(localStorage.getItem('userEmail') || '');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleAuthChange = () => {
      setIsLoggedIn(localStorage.getItem('isLoggedIn') === 'true');
      setUserEmail(localStorage.getItem('userEmail') || '');
    };
    window.addEventListener('auth-change', handleAuthChange);
    return () => window.removeEventListener('auth-change', handleAuthChange);
  }, []);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  const location = useLocation();
  const navigate = useNavigate();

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
    <div className="public-layout" style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* Header */}
      <header style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--border-color)',
        padding: '16px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'var(--text-primary)' }}>
          <img src="/phishtra-android-icon.png" alt="Phishtra Icon" width={32} height={32} style={{ objectFit: 'contain' }} />
          <span style={{ fontFamily: 'var(--font-logo)', fontWeight: 800, fontSize: '24px', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Phish<span style={{ color: 'var(--primary)' }}>tra</span>
          </span>
        </Link>

        {/* Desktop Nav */}
        <nav className="desktop-nav" style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <Link to="/" style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px',
            transition: 'var(--transition-smooth)'
          }}>
            Home
          </Link>
          <Link to="/features" style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/features' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px',
            transition: 'var(--transition-smooth)'
          }}>
            Features
          </Link>
          <Link to="/pricing" style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/pricing' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px',
            transition: 'var(--transition-smooth)'
          }}>
            Pricing
          </Link>
          
          {isLoggedIn && (
            <Link to="/portal" style={{ 
              textDecoration: 'none', 
              color: location.pathname === '/portal' ? 'var(--primary)' : 'var(--text-secondary)',
              fontWeight: 500,
              fontSize: '15px',
              transition: 'var(--transition-smooth)'
            }}>
              User Portal
            </Link>
          )}

          {isAdmin && (
            <Link to="/admin" className="btn-secondary" style={{ padding: '8px 16px', fontSize: '14px', borderRadius: '8px' }} id="admin-login-btn">
              Admin Console
            </Link>
          )}

          {isLoggedIn ? (
            <button onClick={handleLogout} className="btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', fontSize: '14px', borderRadius: '8px', color: 'var(--error)', borderColor: 'rgba(255,50,50,0.2)', cursor: 'pointer' }}>
              <LogOut size={16} /> Sign Out
            </button>
          ) : (
            <Link to="/login" className="btn-gradient" style={{ padding: '8px 16px', fontSize: '14px', borderRadius: '8px' }}>
              Sign In
            </Link>
          )}

          <button 
            onClick={() => setDarkMode(!darkMode)}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 8,
              borderRadius: '50%',
              backgroundColor: 'var(--border-color)',
              transition: 'var(--transition-smooth)'
            }}
            aria-label="Toggle theme"
            id="theme-toggle-btn"
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </nav>

        {/* Mobile Control Indicators */}
        <div className="mobile-nav-controls" style={{ display: 'none', alignItems: 'center', gap: 12 }}>
          <button 
            onClick={() => setDarkMode(!darkMode)}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 8,
              borderRadius: '50%',
              backgroundColor: 'var(--border-color)',
              transition: 'var(--transition-smooth)'
            }}
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            onClick={() => setMenuOpen(!menuOpen)}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              padding: 8
            }}
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? <X size={24} /> : <Menu size={24} />}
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
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 10 }}>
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
      <footer style={{
        position: 'relative',
        zIndex: 10,
        background: 'var(--bg-sidebar)',
        borderTop: '1px solid var(--border-color)',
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
          </div>

          {/* Links Section */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '60px', flex: '2 1 400px', justifyContent: 'flex-end' }}>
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
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h4 style={{ color: 'var(--text-primary)', fontSize: '15px', fontWeight: 600, margin: '0 0 4px 0' }}>Company</h4>
              <Link to="/about" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>About Us</Link>
              <Link to="/careers" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Careers</Link>
              <a href="/#contact" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Contact Support</a>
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
          <div style={{ display: 'flex', gap: 20 }}>
            <Link to="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Privacy Policy</Link>
            <Link to="/terms" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Terms of Service</Link>
            <Link to="/cookies" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '13px' }}>Cookie Policy</Link>
          </div>
        </div>
      </footer>
      <Chatbot />

      {/* Sticky Mobile CTA */}
      <style>{`
        @media (min-width: 768px) {
          .mobile-sticky-cta { display: none !important; }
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
    </div>
  );
}
