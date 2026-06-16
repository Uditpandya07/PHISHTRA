import { useEffect, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Sun, Moon, LogOut } from 'lucide-react';
import Chatbot from '../components/Chatbot';

export default function PublicLayout() {
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('theme') === 'dark' || 
      (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  const [isLoggedIn, setIsLoggedIn] = useState(localStorage.getItem('isLoggedIn') === 'true');
  const [userEmail, setUserEmail] = useState(localStorage.getItem('userEmail') || '');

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

  const isAdmin = userEmail.toLowerCase() === 'admin@phishtra.com' || localStorage.getItem('token');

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
        padding: '16px 32px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
        }}>
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'var(--text-primary)' }}>
          <img src="/phishtra-icon-only.png" alt="" width={32} height={32} style={{ objectFit: 'contain' }} />
          <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '22px', letterSpacing: '-0.5px' }}>
            Phish<span style={{ color: 'var(--primary)' }}>tra</span>
          </span>
        </Link>

        <nav style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <Link to="/" style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px',
            transition: 'var(--transition-smooth)'
          }}>
            Home
          </Link>
          <a href="/#features" style={{ 
            textDecoration: 'none', 
            color: 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px'
          }}>
            Features
          </a>
          <a href="/#pricing" style={{ 
            textDecoration: 'none', 
            color: 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px'
          }}>
            Pricing
          </a>
          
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
      </header>

      {/* Main Content Area */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Outlet />
      </main>

      {/* Professional Footer */}
      <footer style={{
        background: 'var(--bg-sidebar)',
        borderTop: '1px solid var(--border-color)',
        padding: '60px 32px 30px',
      }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', flexWrap: 'wrap', gap: '40px', justifyContent: 'space-between' }}>
          
          {/* Brand Section */}
          <div style={{ flex: '1 1 250px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)' }}>
              <img src="/phishtra-icon-only.png" alt="" width={28} height={28} style={{ objectFit: 'contain' }} />
              <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '20px', letterSpacing: '-0.5px' }}>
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
              <a href="/#features" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Features</a>
              <a href="/#pricing" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '14px' }}>Pricing</a>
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
    </div>
  );
}
