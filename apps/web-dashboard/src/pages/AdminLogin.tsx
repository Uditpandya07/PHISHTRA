import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, User, ArrowRight, Shield } from 'lucide-react';
import { api } from '../api';
import { markSessionActive } from '../utils/session';
import { motion } from 'framer-motion';
import SEO from '../components/SEO';

export default function AdminLogin() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const response = await api.login(username, password);
      if (response.access_token) {
        localStorage.setItem('token', response.access_token);
        if (response.refresh_token) localStorage.setItem('refreshToken', response.refresh_token);
        localStorage.setItem('isLoggedIn', 'true');
        localStorage.setItem('userEmail', 'admin@phishtra.com');
        markSessionActive();
        window.dispatchEvent(new Event('auth-change'));
        navigate('/admin');
      } else {
        setError('Login failed: No token received.');
      }
    } catch (err: any) {
      setError(err.message || 'Invalid username or password');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'transparent', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', position: 'relative' }}>
      <SEO title="Admin Console" description="Phishtra Administrator Login." />
      
      {/* Decorative grid lines */}
      <div style={{
        position: 'absolute',
        inset: 0,
        backgroundImage: 'radial-gradient(circle at center, transparent 30%, var(--bg-base) 80%), linear-gradient(rgba(255,255,255,0.01) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.01) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 20px 20px, 20px 20px',
        opacity: 0.8
      }} />

      <motion.div 
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="card-tactical" 
        style={{ width: '100%', maxWidth: '420px', display: 'flex', flexDirection: 'column', gap: 24, padding: '40px', position: 'relative', overflow: 'hidden', background: 'rgba(10, 10, 12, 0.85)', backdropFilter: 'blur(12px)' }}
      >
        {/* Glowing badge decor */}
        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '2px', background: 'linear-gradient(90deg, transparent, var(--secondary), transparent)' }} />

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, zIndex: 1 }}>
          <div style={{ border: '1px solid var(--secondary)', padding: '12px', color: 'var(--secondary)', display: 'flex', background: 'rgba(255, 0, 128, 0.05)' }} className="pulse-glow">
            <Shield size={28} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0', letterSpacing: '1px' }}>
              ADMIN_SIGN_IN
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '12px', margin: 0, fontFamily: 'var(--font-mono)' }}>
              COMMAND_CENTER_AUTH_GATE
            </p>
          </div>
        </div>

        {error && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{ background: 'var(--error-glow)', border: '1px solid var(--error)', padding: '12px', color: 'var(--error)', fontSize: '11px', fontFamily: 'var(--font-mono)', textAlign: 'center', zIndex: 1 }}
          >
            [AUTH_FAULT] {error.toUpperCase()}
          </motion.div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16, zIndex: 1 }}>
          <div style={{ position: 'relative' }}>
            <User size={16} style={{ position: 'absolute', left: 14, top: 14, color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              placeholder="Username" 
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-minimalist"
              style={{ paddingLeft: '40px', width: '100%' }}
              required
            />
          </div>

          <div style={{ position: 'relative' }}>
            <Lock size={16} style={{ position: 'absolute', left: 14, top: 14, color: 'var(--text-muted)' }} />
            <input 
              type="password" 
              placeholder="Password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-minimalist"
              style={{ paddingLeft: '40px', width: '100%' }}
              required
            />
          </div>

          <button 
            type="submit" 
            className="btn-cyber" 
            style={{ width: '100%', justifyContent: 'center', marginTop: '8px', padding: '12px', fontSize: '13px', borderColor: 'var(--secondary)', color: 'var(--secondary)' }}
            disabled={isLoading}
          >
            {isLoading ? 'AUTHENTICATING...' : 'ACCESS_COMMAND_CENTER'}
            {!isLoading && <ArrowRight size={14} style={{ marginLeft: 8 }} />}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
