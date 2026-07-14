import { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, Key, ActivitySquare, LogOut, Menu, X, User, Sun, Moon, Globe
} from 'lucide-react';

export default function DashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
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
    const token = localStorage.getItem('token');
    if (!token) {
      navigate('/login');
    }
  }, [navigate]);

  const navItems = [
    { name: 'Overview', path: '/admin', icon: LayoutDashboard, id: 'nav-overview' },
    { name: 'Licenses', path: '/admin/licenses', icon: Key, id: 'nav-licenses' },
    { name: 'Diagnostics', path: '/admin/diagnostics', icon: ActivitySquare, id: 'nav-diagnostics' },
  ];

  const handleLogout = () => {
    localStorage.removeItem('token');
    navigate('/');
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-base)', position: 'relative' }}>
      <div className="cyber-grid-bg" />
      {/* Sidebar */}
      <aside style={{
        width: sidebarOpen ? '260px' : '72px',
        background: 'rgba(9, 9, 11, 0.9)',
        borderRight: '1px solid var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        transition: 'var(--transition-smooth)',
        position: 'relative',
        zIndex: 50,
        backdropFilter: 'blur(4px)'
      }}>
        {/* Sidebar Header */}
        <div style={{
          padding: '24px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          borderBottom: '1px solid var(--border-color)',
          overflow: 'hidden'
        }}>
          {sidebarOpen ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <img src="/phishtra-android-icon.png" alt="Phishtra Icon" width={24} height={24} style={{ objectFit: 'contain' }} />
              <span style={{ fontFamily: 'var(--font-logo)', fontWeight: 800, fontSize: '18px', letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-primary)' }}>
                Phish<span style={{ color: 'var(--primary)' }}>tra</span>
              </span>
              <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, fontSize: '9px', color: 'var(--primary)', whiteSpace: 'nowrap', alignSelf: 'flex-end', marginLeft: 4 }}>
                ADMIN
              </span>
            </div>
          ) : (
            <img src="/phishtra-android-icon.png" alt="PHISHTRA Logo" style={{ width: 32, height: 32, flexShrink: 0, objectFit: 'contain' }} />
          )}
        </div>

        {/* Navigation Items */}
        <nav style={{ flex: 1, padding: '24px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                id={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 16px',
                  borderRadius: '0px',
                  borderLeft: isActive ? '3px solid var(--primary)' : '3px solid transparent',
                  textDecoration: 'none',
                  color: isActive ? 'var(--primary)' : 'var(--text-secondary)',
                  background: isActive ? 'rgba(0, 255, 255, 0.05)' : 'transparent',
                  transition: 'var(--transition-smooth)',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap'
                }}
              >
                <Icon size={18} style={{ flexShrink: 0 }} />
                {sidebarOpen && <span style={{ fontSize: '14px', fontFamily: 'var(--font-mono)', fontWeight: 600, textTransform: 'uppercase' }}>{item.name}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Collapse Button */}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          style={{
            position: 'absolute',
            bottom: '24px',
            right: '-16px',
            width: '32px',
            height: '32px',
            borderRadius: '0px',
            background: 'var(--bg-base)',
            color: 'var(--primary)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            zIndex: 100
          }}
          aria-label="Toggle Sidebar"
        >
          {sidebarOpen ? <X size={16} /> : <Menu size={16} />}
        </button>
      </aside>

      {/* Main Workspace */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Top Header */}
        <header style={{
          height: '70px',
          background: 'rgba(10, 10, 12, 0.8)',
          backdropFilter: 'blur(8px)',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 24px',
          zIndex: 40
        }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '2px' }}>
            {location.pathname.split('/').pop() || 'Overview'}
          </h2>

          {/* User Section */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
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

            <div style={{ position: 'relative' }}>
            <button
              onClick={() => setProfileOpen(!profileOpen)}
              id="profile-dropdown-btn"
              style={{
                background: 'rgba(0,0,0,0.5)',
                border: '1px solid var(--border-color)',
                padding: '6px 12px',
                borderRadius: '0px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
                color: 'var(--primary)',
                transition: 'var(--transition-smooth)'
              }}
            >
              <User size={16} />
              <span style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', fontWeight: 600, textTransform: 'uppercase' }}>Administrator</span>
            </button>

            {profileOpen && (
              <div style={{
                position: 'absolute',
                right: 0,
                top: '45px',
                width: '180px',
                background: 'rgba(9, 9, 11, 0.95)',
                border: '1px solid var(--border-color)',
                borderRadius: '0px',
                padding: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                zIndex: 100
              }}>
                <button
                  onClick={() => navigate('/')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'none',
                    color: 'var(--text-primary)',
                    width: '100%',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 500,
                    transition: 'var(--transition-smooth)'
                  }}
                >
                  <Globe size={16} />
                  Return to Website
                </button>
                <button
                  onClick={handleLogout}
                  id="logout-btn"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'none',
                    color: 'var(--error)',
                    width: '100%',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 500,
                    transition: 'var(--transition-smooth)'
                  }}
                >
                  <LogOut size={16} />
                  Sign Out
                </button>
              </div>
            )}
          </div>
          </div>
        </header>

        {/* Content Body */}
        <main style={{ flex: 1, padding: '32px', overflowY: 'auto', minWidth: 0 }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
