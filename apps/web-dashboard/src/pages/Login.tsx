import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, Mail, UserPlus, ArrowRight } from 'lucide-react';
import { api } from '../api';

export default function Login() {
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (isRegistering) {
        // Strong password validation
        const strongRegex = new RegExp("^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#\\$%\\^&\\*])(?=.{8,})");
        if (!strongRegex.test(password)) {
          setError("Password must be at least 8 characters long, contain an uppercase letter, a lowercase letter, a number, and a special character.");
          setIsLoading(false);
          return;
        }

        // Call backend registration
        const response = await api.userRegister({ username: email, password: password });
        if (response.status === 'ok') {
          // Immediately login after registration
          const loginResp = await api.userLogin({ username: email, password: password });
          localStorage.setItem('token', loginResp.access_token);
          localStorage.setItem('isLoggedIn', 'true');
          localStorage.setItem('userEmail', email);
          localStorage.setItem('fullName', name);
          window.dispatchEvent(new Event('auth-change'));
          navigate('/portal');
        }
      } else {
        // Check if admin login
        if (email.toLowerCase() === 'admin@phishtra.com' || email.toLowerCase() === 'admin') {
          // Send 'admin' to the backend since it expects username
          const response = await api.login('admin', password);
          if (response.access_token) {
            localStorage.setItem('token', response.access_token);
            localStorage.setItem('isLoggedIn', 'true');
            localStorage.setItem('userEmail', 'admin@phishtra.com');
            window.dispatchEvent(new Event('auth-change'));
            navigate('/admin');
          } else {
            setError('Admin login failed: No token received.');
            setIsLoading(false);
          }
        } else {
          // Normal user login via backend
          const loginResp = await api.userLogin({ username: email, password: password });
          if (loginResp.access_token) {
            localStorage.setItem('token', loginResp.access_token);
            localStorage.setItem('isLoggedIn', 'true');
            localStorage.setItem('userEmail', email);
            window.dispatchEvent(new Event('auth-change'));
            navigate('/portal');
          } else {
            setError('User login failed: No token received.');
            setIsLoading(false);
          }
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
      setIsLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flex: 1, background: 'var(--bg-base)', alignItems: 'center', justifyContent: 'center', padding: '60px 20px' }}>
      <div className="card-glass" style={{ width: '100%', maxWidth: '420px', display: 'flex', flexDirection: 'column', gap: 24, padding: '40px', position: 'relative', overflow: 'hidden' }}>
        
        {/* Decorative background element */}
        <div style={{ position: 'absolute', top: -50, right: -50, width: 150, height: 150, background: 'var(--primary)', filter: 'blur(80px)', opacity: 0.25, zIndex: 0 }} />

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, zIndex: 1 }}>
          <div style={{ background: 'var(--primary-glow)', padding: '16px', borderRadius: '20px', color: 'var(--primary)', display: 'flex', boxShadow: '0 0 20px rgba(138, 43, 226, 0.2)' }}>
            {isRegistering ? <UserPlus size={40} /> : <img src="/logo.png" alt="Phishtra Logo" style={{ width: 40, height: 40, objectFit: 'contain' }} />}
          </div>
          <div style={{ textAlign: 'center' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '28px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 8px 0' }}>
              {isRegistering ? 'Create Account' : 'Welcome Back'}
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '15px', margin: 0 }}>
              {isRegistering ? 'Join Phishtra and secure your devices.' : 'Sign in to access your dashboard and portal.'}
            </p>
          </div>
        </div>

        {error && (
          <div style={{ background: 'var(--error-glow)', border: '1px solid var(--error)', padding: '12px', borderRadius: '12px', color: 'var(--error)', fontSize: '14px', textAlign: 'center', zIndex: 1 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16, zIndex: 1 }}>
          {isRegistering && (
            <div style={{ position: 'relative' }}>
              <UserPlus size={18} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input 
                type="text" 
                placeholder="Full Name" 
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-minimalist"
                style={{ paddingLeft: '44px', width: '100%', height: '48px', borderRadius: '12px' }}
                required={isRegistering}
              />
            </div>
          )}

          <div style={{ position: 'relative' }}>
            <Mail size={18} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="email" 
              placeholder="Email Address" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-minimalist"
              style={{ paddingLeft: '44px', width: '100%', height: '48px', borderRadius: '12px' }}
              required
            />
          </div>

          <div style={{ position: 'relative' }}>
            <Lock size={18} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="password" 
              placeholder="Password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-minimalist"
              style={{ paddingLeft: '44px', width: '100%', height: '48px', borderRadius: '12px' }}
              required
            />
          </div>

          <button 
            type="submit" 
            className="btn-gradient" 
            style={{ width: '100%', justifyContent: 'center', marginTop: '8px', padding: '14px', borderRadius: '12px', fontSize: '16px', fontWeight: 600 }}
            disabled={isLoading}
          >
            {isLoading ? (isRegistering ? 'Creating...' : 'Authenticating...') : (isRegistering ? 'Create Account' : 'Sign In')}
            {!isLoading && <ArrowRight size={18} style={{ marginLeft: 8 }} />}
          </button>
        </form>

        <div style={{ textAlign: 'center', zIndex: 1, marginTop: '8px' }}>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>
            {isRegistering ? 'Already have an account?' : "Don't have an account?"}
            <button 
              type="button"
              onClick={() => { setIsRegistering(!isRegistering); setError(null); }}
              style={{ background: 'none', border: 'none', color: 'var(--primary)', fontWeight: 600, cursor: 'pointer', marginLeft: '6px', fontSize: '14px', padding: 0 }}
            >
              {isRegistering ? 'Sign In' : 'Sign Up'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
