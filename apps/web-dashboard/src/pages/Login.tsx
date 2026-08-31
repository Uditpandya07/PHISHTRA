import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, UserPlus, ArrowRight } from 'lucide-react';
import { api } from '../api';
import { motion } from 'framer-motion';
import StaggerContainer from '../components/animations/StaggerContainer';
import FadeIn from '../components/animations/FadeIn';
import SEO from '../components/SEO';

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
    <div style={{ display: 'flex', flex: 1, background: 'transparent', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', position: 'relative' }}>
      <SEO title="Login" description="Sign in to the Phishtra dashboard." />
      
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
        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '2px', background: 'linear-gradient(90deg, transparent, var(--primary), transparent)' }} />

        <StaggerContainer style={{ display: 'flex', flexDirection: 'column', gap: 24, zIndex: 1 }}>
          <FadeIn style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <div style={{ border: '1px solid var(--primary)', padding: '12px', color: 'var(--primary)', display: 'flex', background: 'var(--primary-glow)' }} className="pulse-glow">
            {isRegistering ? <UserPlus size={28} /> : <Shield size={28} />}
          </div>
          <div style={{ textAlign: 'center' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0', letterSpacing: '1px' }}>
              {isRegistering ? 'INITIALIZE_ACCOUNT' : 'SECURE_AUTH_GATE'}
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '12px', margin: 0, fontFamily: 'var(--font-mono)' }}>
              {isRegistering ? 'REGISTER CORE IDENTITY PARAMETERS' : 'AWAITING KEY DECRYPT SIGNATURE'}
            </p>
          </div>
          </FadeIn>

        {error && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{ background: 'var(--error-glow)', border: '1px solid var(--error)', padding: '12px', color: 'var(--error)', fontSize: '11px', fontFamily: 'var(--font-mono)', textAlign: 'center', zIndex: 1 }}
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
                placeholder="ID (Name)" 
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-minimalist"
                style={{ width: '100%' }}
                required={isRegistering}
              />
            </div>
          )}

          <div style={{ position: 'relative' }}>
            <input 
              type="text" 
              placeholder="SECURE_ADDRESS (Email)" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-minimalist"
              style={{ width: '100%' }}
              required
            />
          </div>

          <div style={{ position: 'relative' }}>
            <input 
              type="password" 
              placeholder="SECRET_PASSCODE" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-minimalist"
              style={{ width: '100%' }}
              required
            />
          </div>

          <button 
            type="submit" 
            className="btn-cyber" 
            style={{ width: '100%', justifyContent: 'center', marginTop: '8px', padding: '12px', fontSize: '13px' }}
            disabled={isLoading}
          >
            {isLoading ? (isRegistering ? 'CREATING...' : 'AUTHENTICATING...') : (isRegistering ? 'CREATE_ACCOUNT' : 'SIGN_IN')}
            {!isLoading && <ArrowRight size={14} style={{ marginLeft: 8 }} />}
          </button>
          </form>
        </FadeIn>

        <FadeIn style={{ textAlign: 'center', marginTop: '8px' }}>
          <p style={{ color: 'var(--text-secondary)', fontSize: '12px', margin: 0, fontFamily: 'var(--font-mono)' }}>
            {isRegistering ? 'EXISTING IDENTITY?' : "NO IDENTITY PROTOCOL?"}
            <button 
              type="button"
              onClick={() => { setIsRegistering(!isRegistering); setError(null); }}
              style={{ background: 'none', border: 'none', color: 'var(--primary)', fontWeight: 700, cursor: 'pointer', marginLeft: '6px', fontSize: '12px', textDecoration: 'underline' }}
            >
              {isRegistering ? 'SIGN_IN' : 'REGISTER'}
            </button>
          </p>
        </FadeIn>
        </StaggerContainer>
      </motion.div>
    </div>
  );
}
