import { useState, useEffect, useMemo } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, Key, ActivitySquare, LogOut, User, Sun, Moon, Globe, MessageSquareWarning
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import MagneticWrapper from '../components/animations/MagneticWrapper';
import CyberCore from '../components/animations/CyberCore';
import { clearSession, ensureValidSession } from '../utils/session';

export default function DashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [profileOpen, setProfileOpen] = useState(false);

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

  useEffect(() => {
    let active = true;
    (async () => {
      const ok = await ensureValidSession();
      if (!active) return;
      const token = localStorage.getItem('token');
      const userEmail = (localStorage.getItem('userEmail') || '').toLowerCase();
      if (!ok || !token || userEmail !== 'admin@phishtra.com') {
        navigate('/login');
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate]);

  const navItems = [
    { name: 'Overview', path: '/admin', icon: LayoutDashboard, id: 'nav-overview' },
    { name: 'Licenses', path: '/admin/licenses', icon: Key, id: 'nav-licenses' },
    { name: 'Diagnostics', path: '/admin/diagnostics', icon: ActivitySquare, id: 'nav-diagnostics' },
    { name: 'Support', path: '/admin/support', icon: MessageSquareWarning, id: 'nav-support' },
  ];

  const handleLogout = () => {
    clearSession();
    navigate('/');
  };

  const viewState = useMemo(() => {
    if (location.pathname.includes('diagnostics')) return 'diagnostics';
    if (location.pathname.includes('licenses')) return 'licenses';
    return 'overview';
  }, [location.pathname]);

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-base)', color: 'var(--text-primary)', position: 'relative', overflow: 'hidden' }}>
                  
      {/* Global 3D Environment */}
      <CyberCore viewState={viewState} />

      {/* Main Workspace */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, zIndex: 10, position: 'relative' }}>
        
        {/* Top Header - Kept very minimal, floating */}
        <header style={{
          minHeight: '80px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '12px clamp(16px, 3vw, 40px)',
          zIndex: 40,
          background: darkMode
            ? 'linear-gradient(to bottom, rgba(10,10,12,0.85) 0%, rgba(10,10,12,0) 100%)'
            : 'linear-gradient(to bottom, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0) 100%)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <img src="/phishtra-android-icon.png" alt="Phishtra Icon" width={24} height={24} style={{ objectFit: 'contain' }} />
            <span style={{ fontFamily: 'var(--font-logo)', fontWeight: 800, fontSize: '18px', letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-primary)' }}>
              Phish<span style={{ color: 'var(--primary)' }}>tra</span>
            </span>
            <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '9px', color: 'var(--primary)', whiteSpace: 'nowrap', alignSelf: 'flex-end', marginLeft: 4 }}>
              ADMIN
            </span>
          </div>

          {/* User Section */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Link
              to="/"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-color)',
                padding: '8px 14px',
                borderRadius: '24px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                color: 'var(--text-primary)',
                textDecoration: 'none',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <Globe size={14} /> Main Website
            </Link>

            <button 
              onClick={() => setDarkMode(!darkMode)}
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-color)',
                cursor: 'pointer',
                color: 'var(--text-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 10,
                borderRadius: '50%',
                backdropFilter: 'blur(10px)',
                transition: 'var(--transition-smooth)'
              }}
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setProfileOpen(!profileOpen)}
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  backdropFilter: 'blur(10px)',
                  padding: '8px 16px',
                  borderRadius: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  color: 'var(--primary)',
                  transition: 'var(--transition-smooth)'
                }}
              >
                <User size={16} />
                <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '1px' }}>Admin</span>
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: '55px',
                      width: '180px',
                      background: 'rgba(9, 9, 11, 0.8)',
                      backdropFilter: 'blur(20px)',
                      border: '1px solid rgba(0, 255, 255, 0.2)',
                      borderRadius: '12px',
                      padding: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      zIndex: 100
                    }}
                  >
                    <button
                      onClick={handleLogout}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
                        borderRadius: '8px', border: 'none', background: 'none',
                        color: 'var(--error)', width: '100%', textAlign: 'left',
                        cursor: 'pointer', fontSize: '14px', transition: 'var(--transition-smooth)'
                      }}
                    >
                      <LogOut size={16} /> Sign Out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Content Body */}
        <main style={{ flex: 1, padding: '32px 40px', overflowY: 'auto', minWidth: 0, paddingBottom: '120px' }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, scale: 1.05, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.95, filter: 'blur(10px)' }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              style={{ minHeight: '100%' }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Floating Command Dock */}
      <div style={{
        position: 'fixed',
        bottom: '32px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 50,
      }}>
        <div style={{
          background: 'var(--card-glass-bg)',
          backdropFilter: 'blur(24px)',
          border: '1px solid var(--border-color)',
          borderRadius: '32px',
          padding: '8px',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          boxShadow: darkMode ? '0 20px 40px rgba(0,0,0,0.5)' : '0 12px 32px rgba(15, 23, 42, 0.12)'
        }}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path || (item.path !== '/admin' && location.pathname.startsWith(item.path));
            return (
              <MagneticWrapper key={item.path} intensity={0.2}>
                <Link
                  to={item.path}
                  id={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 20px',
                    borderRadius: '24px',
                    textDecoration: 'none',
                    color: isActive ? 'var(--text-inverse)' : 'var(--text-secondary)',
                    position: 'relative',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    transition: 'color 0.3s ease'
                  }}
                >
                  {isActive && (
                    <motion.div
                      layoutId="dock-active"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'var(--primary)',
                        borderRadius: '24px',
                        zIndex: 0
                      }}
                      transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    />
                  )}
                  <Icon size={18} style={{ flexShrink: 0, zIndex: 1, position: 'relative' }} />
                  <span style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', fontWeight: 700, textTransform: 'uppercase', zIndex: 1, position: 'relative', letterSpacing: '1px' }}>
                    {item.name}
                  </span>
                </Link>
              </MagneticWrapper>
            );
          })}
        </div>
      </div>
    </div>
  );
}
