import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, UserPlus, ArrowRight } from 'lucide-react';
import { api } from '../api';
import { motion } from 'framer-motion';
import StaggerContainer from '../components/animations/StaggerContainer';
import FadeIn from '../components/animations/FadeIn';
import SEO from '../components/SEO';
import BackgroundAtmosphere from '../components/landing/BackgroundAtmosphere';
import Magnetic from '../components/animations/Magnetic';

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
        if (email.toLowerCase() === 'admin@phishtra.com') {
          // Send email to the backend as the username
          const response = await api.login(email, password);
          if (response.access_token) {
            localStorage.setItem('token', response.access_token);
            localStorage.setItem('isLoggedIn', 'true');
            localStorage.setItem('userEmail', email);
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
    <div style={{ display: 'flex', flex: 1, minHeight: '100vh', background: '#080A19', alignItems: 'center', justifyContent: 'center', padding: '100px 20px 80px', position: 'relative', overflowX: 'hidden' }}>
      <SEO title="Sign In & Portal Auth - Phishtra" description="Sign in to the Phishtra dashboard and manage your zero-trust licenses." />
      
      {/* Novel Background Stage */}
      <BackgroundAtmosphere />

      <motion.div 
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="liquid-glass" 
        style={{ 
          width: '100%', 
          maxWidth: '440px', 
          display: 'flex', 
          flexDirection: 'column', 
          gap: 24, 
          padding: '44px 36px', 
          position: 'relative', 
          zIndex: 10,
          borderRadius: '28px',
          background: 'rgba(5, 9, 18, 0.92)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          boxShadow: '0 30px 80px rgba(0, 0, 0, 0.6)',
        }}
      >
        <StaggerContainer style={{ display: 'flex', flexDirection: 'column', gap: 24, zIndex: 1 }}>
          <FadeIn style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <div style={{ border: '1px solid var(--primary)', borderRadius: '14px', padding: '14px', color: 'var(--primary)', display: 'flex', background: 'var(--primary-glow)' }}>
              {isRegistering ? <UserPlus size={28} /> : <Shield size={28} />}
            </div>
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: '#ffffff', margin: '0 0 6px 0', letterSpacing: '-0.02em' }}>
                {isRegistering ? 'INITIALIZE IDENTITY' : 'SECURE PORTAL AUTH'}
              </h2>
              <p style={{ color: 'rgba(255, 255, 255, 0.6)', fontSize: '13px', margin: 0, fontFamily: 'var(--font-mono)' }}>
                {isRegistering ? 'REGISTER ZERO-TRUST PARALLEL IDENTITY' : 'AUTHENTICATE ON-DEVICE SENTINEL'}
              </p>
            </div>
          </FadeIn>

          {error && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid var(--error)', borderRadius: '10px', padding: '12px', color: 'var(--error)', fontSize: '12px', fontFamily: 'var(--font-mono)', textAlign: 'center', zIndex: 1 }}
            >
              [AUTH_FAULT] {error.toUpperCase()}
            </motion.div>
          )}

          <FadeIn>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {isRegistering && (
                <div style={{ position: 'relative' }}>
                  <input 
                    type="text" 
                    placeholder="Full Name" 
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="input-minimalist"
                    style={{ width: '100%', borderRadius: '10px', padding: '12px 16px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', color: '#ffffff' }}
                    required={isRegistering}
                  />
                </div>
              )}

              <div style={{ position: 'relative' }}>
                <input 
                  type="email" 
                  placeholder="Identity Email" 
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-minimalist"
                  style={{ width: '100%', borderRadius: '10px', padding: '12px 16px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', color: '#ffffff' }}
                  required
                />
              </div>

              <div style={{ position: 'relative' }}>
                <input 
                  type="password" 
                  placeholder="Master Passphrase" 
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-minimalist"
                  style={{ width: '100%', borderRadius: '10px', padding: '12px 16px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', color: '#ffffff' }}
                  required
                />
              </div>

              <Magnetic strength={0.25} style={{ width: '100%', marginTop: '8px' }}>
                <button 
                  type="submit" 
                  disabled={isLoading}
                  className="btn-apogee-primary"
                  style={{ width: '100%', height: '48px', justifyContent: 'center' }}
                >
                  {isLoading ? 'AUTHENTICATING...' : isRegistering ? 'REGISTER & ENTER' : 'AUTHENTICATE SENTINEL'}
                  <ArrowRight size={16} />
                </button>
              </Magnetic>
            </form>
          </FadeIn>

          <FadeIn style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 16 }}>
            <button 
              type="button" 
              onClick={() => { setIsRegistering(!isRegistering); setError(null); }}
              style={{ background: 'none', border: 'none', color: 'var(--primary)', fontFamily: 'var(--font-sans)', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
            >
              {isRegistering ? 'Existing identity? Sign In' : 'Need identity? Create Account'}
            </button>
          </FadeIn>

        </StaggerContainer>
      </motion.div>
    </div>
  );
}
