import { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { Sun, Moon, Shield } from 'lucide-react';

export default function PublicLayout() {
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('theme') === 'dark' || 
      (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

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
          <Shield size={32} style={{ color: 'var(--primary)' }} />
          <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '22px', letterSpacing: '-0.5px' }}>
            Phish<span style={{ color: 'var(--primary)' }}>Guard</span>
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
          <a href="#features" style={{ 
            textDecoration: 'none', 
            color: 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px'
          }}>
            Features
          </a>
          <a href="#pricing" style={{ 
            textDecoration: 'none', 
            color: 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px'
          }}>
            Pricing
          </a>
          <Link to="/portal" style={{ 
            textDecoration: 'none', 
            color: location.pathname === '/portal' ? 'var(--primary)' : 'var(--text-secondary)',
            fontWeight: 500,
            fontSize: '15px',
            transition: 'var(--transition-smooth)'
          }}>
            User Portal
          </Link>
          <Link to="/admin" className="btn-secondary" style={{ padding: '8px 16px', fontSize: '14px', borderRadius: '8px' }} id="admin-login-btn">
            Admin Console
          </Link>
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

      {/* Footer */}
      <footer style={{
        background: 'var(--bg-sidebar)',
        borderTop: '1px solid var(--border-color)',
        padding: '40px 32px',
        textAlign: 'center'
      }}>
        <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
          &copy; {new Date().getFullYear()} PhishGuard AI. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
