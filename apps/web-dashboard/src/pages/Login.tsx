import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  UserPlus, KeyRound, Eye, EyeOff, ArrowRight, CheckCircle2, MailCheck
} from 'lucide-react';
import { api } from '../api';
import { markSessionActive } from '../utils/session';
import { motion } from 'framer-motion';
import SEO from '../components/SEO';
import CaptchaField from '../components/CaptchaField';
import CountryCodeSelect from '../components/CountryCodeSelect';
import CustomSelect from '../components/CustomSelect';
import GoogleSignInButton from '../components/GoogleSignInButton';

type AuthMode = 'login' | 'register' | 'forgot';

const SECURITY_QUESTIONS = [
  'What was the name of your first school?',
  'What city were you born in?',
  'What was the model of your first phone?',
  'What is your favorite cybersecurity book or film?',
];

const COUNTRIES = [
  'India',
  'United States',
  'United Kingdom',
  'Canada',
  'Germany',
  'Singapore',
  'Australia',
  'Japan',
  'Other',
];

const inputStyle: React.CSSProperties = {
  width: '100%',
  borderRadius: '14px',
  padding: '13px 16px',
  background: '#0d0e10',
  border: '1px solid rgba(255, 255, 255, 0.12)',
  color: '#ffffff',
  fontSize: '14px',
  outline: 'none',
  fontFamily: 'var(--font-sans)',
  transition: 'border-color 0.2s cubic-bezier(0.15, 0.5, 0.5, 1)',
};

const labelStyle: React.CSSProperties = {
  fontSize: '12.5px',
  color: '#c9c9cd',
  fontWeight: 500,
  marginBottom: 6,
  display: 'block',
};

export default function Login() {
  const [mode, setMode] = useState<AuthMode>('login');
  const navigate = useNavigate();

  // Common auth state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration profile fields
  const [fullName, setFullName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [country, setCountry] = useState('India');
  const [securityQuestion, setSecurityQuestion] = useState(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // CAPTCHA & OTP state
  const [captchaId, setCaptchaId] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaRefresh, setCaptchaRefresh] = useState(0);

  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);

  // UI feedback
  const [error, setError] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('expired') === '1') {
      return 'Your session expired. Please sign in again to continue.';
    }
    return null;
  });
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleChallengeLoaded = useCallback((id: string) => setCaptchaId(id), []);

  const handleGoogleSuccess = useCallback(
    (auth: { access_token: string; email: string; full_name?: string }) => {
      localStorage.setItem('token', auth.access_token);
      localStorage.removeItem('refreshToken');
      localStorage.setItem('isLoggedIn', 'true');
      localStorage.setItem('userEmail', auth.email);
      if (auth.full_name) localStorage.setItem('fullName', auth.full_name);
      markSessionActive();
      window.dispatchEvent(new Event('auth-change'));
      navigate('/');
    },
    [navigate],
  );

  const handleGoogleError = useCallback((msg: string) => {
    setError(msg);
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = setInterval(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [otpCooldown]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setSuccessMsg(null);
    setOtpCode('');
    setOtpSent(false);
    setDevOtpPreview(null);
    setCaptchaRefresh((c) => c + 1);
  };

  // Password strength helper
  const pwChecks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  const pwScore = Object.values(pwChecks).filter(Boolean).length;

  const handleSendOtp = async (purpose: 'register' | 'reset_password') => {
    setError(null);
    setSuccessMsg(null);
    if (!email.trim()) {
      setError('Please enter your email address first.');
      return;
    }
    if (!captchaAnswer.trim()) {
      setError('Please enter the 6-character security CAPTCHA before requesting an OTP.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.sendOtp({
        email: email.trim(),
        purpose,
        captcha_id: captchaId,
        captcha_answer: captchaAnswer.trim(),
      });
      setOtpSent(true);
      setOtpCooldown(60);
      setDevOtpPreview(res.dev_otp_preview || null);
      setSuccessMsg(res.message);
    } catch (err: any) {
      setError(err.message || 'Failed to send verification code.');
      setCaptchaRefresh((c) => c + 1);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      if (mode === 'register') {
        if (pwScore < 5) {
          throw new Error('Password must be 8+ chars with uppercase, lowercase, number, and special character.');
        }
        if (password !== confirmPassword) {
          throw new Error('Password and Confirm Password do not match.');
        }
        if (!acceptedTerms) {
          throw new Error('Please accept the Terms of Service and Privacy Policy.');
        }
        if (!otpCode.trim() || otpCode.trim().length !== 6) {
          throw new Error('Please enter the 6-digit email OTP code.');
        }

        const res = await api.userRegister({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.length === 10 ? `${countryCode}${phone}` : undefined,
          organization: organization.trim() || undefined,
          country,
          password,
          confirm_password: confirmPassword,
          security_question: securityQuestion,
          security_answer: securityAnswer.trim() || undefined,
          accepted_terms: acceptedTerms,
          otp_code: otpCode.trim(),
          captcha_id: captchaId,
          captcha_answer: captchaAnswer.trim(),
        });

        localStorage.setItem('token', res.access_token);
        localStorage.setItem('isLoggedIn', 'true');
        localStorage.setItem('userEmail', res.email || email.trim());
        localStorage.setItem('fullName', res.full_name || fullName.trim());
        window.dispatchEvent(new Event('auth-change'));
        navigate('/');
        return;
      }

      if (mode === 'forgot') {
        if (pwScore < 5) {
          throw new Error('New password must be 8+ chars with uppercase, lowercase, number, and special character.');
        }
        if (password !== confirmPassword) {
          throw new Error('New passwords do not match.');
        }
        const res = await api.forgotPasswordReset({
          email: email.trim(),
          otp_code: otpCode.trim(),
          new_password: password,
          confirm_password: confirmPassword,
        });
        setPassword('');
        setConfirmPassword('');
        setOtpCode('');
        switchMode('login');
        setSuccessMsg(res.message || 'Password reset successfully. Sign in with your new password.');
        setIsLoading(false);
        return;
      }

      // Sign In
      if (email.trim().toLowerCase() === 'admin@phishtra.com') {
        const response = await api.login(email.trim(), password);
        if (!response.access_token) throw new Error('Admin login failed: No token received.');
        localStorage.setItem('token', response.access_token);
        if (response.refresh_token) localStorage.setItem('refreshToken', response.refresh_token);
        localStorage.setItem('isLoggedIn', 'true');
        localStorage.setItem('userEmail', email.trim());
        markSessionActive();
        window.dispatchEvent(new Event('auth-change'));
        navigate('/');
        return;
      }

      const loginResp = await api.userLogin({
        username: email.trim(),
        password,
        captcha_id: captchaId,
        captcha_answer: captchaAnswer.trim(),
      });
      if (!loginResp.access_token) throw new Error('Sign in failed: No token received.');

      localStorage.setItem('token', loginResp.access_token);
      localStorage.removeItem('refreshToken');
      localStorage.setItem('isLoggedIn', 'true');
      localStorage.setItem('userEmail', loginResp.email || email.trim());
      if (loginResp.full_name) localStorage.setItem('fullName', loginResp.full_name);
      markSessionActive();
      window.dispatchEvent(new Event('auth-change'));
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
      setCaptchaRefresh((c) => c + 1);
      setIsLoading(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flex: 1,
        minHeight: '100vh',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '108px 20px 80px',
        position: 'relative',
        overflowX: 'hidden',
      }}
    >
      <SEO
        title="Sign In & Account Security - Phishtra"
        description="Sign in, register, or recover your Phishtra Zero-Trust security account."
      />

      <motion.div
        initial={{ y: 14, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.35, ease: [0.15, 0.5, 0.5, 1] }}
        style={{
          width: '100%',
          maxWidth: mode === 'register' ? '580px' : '460px',
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
          padding: '40px 36px',
          position: 'relative',
          zIndex: 10,
          borderRadius: '24px',
          background: 'rgba(25, 28, 31, 0.86)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow: '0 24px 72px rgba(0, 0, 0, 0.6)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              border: '1px solid rgba(0, 240, 181, 0.3)',
              borderRadius: '16px',
              padding: '12px',
              color: '#00e1ff',
              display: 'flex',
              background: 'rgba(0, 225, 255, 0.1)',
            }}
          >
            {mode === 'register' ? <UserPlus size={24} /> : mode === 'forgot' ? <KeyRound size={24} /> : <img src="/phishtra-android-icon.png" alt="Phishtra" width={28} height={28} style={{ objectFit: 'contain' }} />}
          </div>
          <div style={{ textAlign: 'center' }}>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '30px',
                fontWeight: 500,
                color: '#ffffff',
                margin: '0 0 8px 0',
                letterSpacing: '-0.03em',
                lineHeight: 1.05,
              }}
            >
              {mode === 'register'
                ? 'Create your account'
                : mode === 'forgot'
                ? 'Reset your password'
                : 'Welcome back'}
            </h2>
            <p style={{ color: '#c9c9cd', fontSize: '14px', margin: 0, lineHeight: 1.45 }}>
              {mode === 'register'
                ? 'Verify your identity with CAPTCHA and a 6-digit email OTP.'
                : mode === 'forgot'
                ? 'Verify your email with a 6-digit OTP to set a new password.'
                : 'Sign in to manage your licenses, rules, and account security.'}
            </p>
          </div>
        </div>

        {/* Revolut Pill Switcher */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 4,
            background: '#0d0e10',
            padding: 4,
            borderRadius: '9999px',
            border: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          {(
            [
              { id: 'login', label: 'Sign In' },
              { id: 'register', label: 'Register' },
              { id: 'forgot', label: 'Reset' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchMode(tab.id)}
              style={{
                padding: '9px 12px',
                borderRadius: '9999px',
                border: 'none',
                fontSize: '13px',
                fontWeight: 500,
                fontFamily: 'var(--font-heading)',
                cursor: 'pointer',
                background: mode === tab.id ? '#ffffff' : 'transparent',
                color: mode === tab.id ? '#000000' : '#c9c9cd',
                transition: 'all 0.25s cubic-bezier(0.15, 0.5, 0.5, 1)',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div
            style={{
              background: 'rgba(226, 59, 74, 0.14)',
              border: '1px solid rgba(226, 59, 74, 0.35)',
              borderRadius: '14px',
              padding: '12px 16px',
              color: '#ff5c6a',
              fontSize: '13px',
              textAlign: 'center',
            }}
          >
            {error}
          </div>
        )}

        {successMsg && (
          <div
            style={{
              background: 'rgba(0, 240, 181, 0.1)',
              border: '1px solid rgba(0, 240, 181, 0.3)',
              borderRadius: '14px',
              padding: '12px 16px',
              color: '#00e1ff',
              fontSize: '13px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={15} />
              <span>{successMsg}</span>
            </div>
            {devOtpPreview && (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#ffffff' }}>
                Local Dev OTP Preview: <strong>{devOtpPreview}</strong>
              </span>
            )}
          </div>
        )}

        {(mode === 'login' || mode === 'register') && (
          <GoogleSignInButton
            mode={mode}
            disabled={isLoading}
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
          />
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          {mode === 'register' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={labelStyle}>Full name *</label>
                  <input
                    type="text"
                    placeholder="Alex Morgan"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    style={inputStyle}
                    required
                  />
                </div>
                <div>
                  <label style={labelStyle}>Phone number (10 digits)</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <CountryCodeSelect value={countryCode} onChange={setCountryCode} />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="10-digit mobile no"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      style={{ ...inputStyle, flex: 1 }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={labelStyle}>Organization</label>
                  <input
                    type="text"
                    placeholder="Acme Security Inc."
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <CustomSelect
                    label="Country *"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    options={COUNTRIES.map((c) => ({ value: c, label: c }))}
                  />
                </div>
              </div>
            </>
          )}

          {/* Email */}
          <div>
            <label style={labelStyle}>Email address *</label>
            <input
              type="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
              required
            />
          </div>

          {/* Password */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>
                {mode === 'forgot' ? 'New password *' : 'Password *'}
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#00e1ff',
                    fontSize: '12px',
                    fontWeight: 500,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ ...inputStyle, paddingRight: 44 }}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label="Toggle password visibility"
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: '#717173',
                  cursor: 'pointer',
                  display: 'flex',
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {(mode === 'register' || mode === 'forgot') && (
            <>
              <div>
                <label style={labelStyle}>Confirm password *</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  style={inputStyle}
                  required
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <div
                      key={lvl}
                      style={{
                        height: 4,
                        borderRadius: 9999,
                        background:
                          pwScore >= lvl
                            ? pwScore >= 4
                              ? '#00e1ff'
                              : '#ec7e00'
                            : 'rgba(255,255,255,0.1)',
                      }}
                    />
                  ))}
                </div>
                <span style={{ fontSize: '11.5px', color: '#717173' }}>
                  8+ chars with uppercase, lowercase, number, and special symbol.
                </span>
              </div>
            </>
          )}

          {mode === 'register' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <CustomSelect
                  label="Security question"
                  value={securityQuestion}
                  onChange={(e) => setSecurityQuestion(e.target.value)}
                  options={SECURITY_QUESTIONS.map((q) => ({ value: q, label: q }))}
                />
              </div>
              <div>
                <label style={labelStyle}>Security answer *</label>
                <input
                  type="text"
                  placeholder="Your recovery answer"
                  value={securityAnswer}
                  onChange={(e) => setSecurityAnswer(e.target.value)}
                  style={inputStyle}
                  required
                />
              </div>
            </div>
          )}

          {/* CAPTCHA */}
          <CaptchaField
            value={captchaAnswer}
            onChange={setCaptchaAnswer}
            onChallengeLoaded={handleChallengeLoaded}
            refreshSignal={captchaRefresh}
          />

          {/* OTP Block */}
          {(mode === 'register' || mode === 'forgot') && (
            <div
              style={{
                padding: '16px',
                borderRadius: '16px',
                background: '#0d0e10',
                border: '1px solid rgba(255,255,255,0.1)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ fontSize: '13px', fontWeight: 500, color: '#ffffff', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MailCheck size={15} color="#00e1ff" />
                  Email OTP verification
                </span>
                <button
                  type="button"
                  disabled={isLoading || otpCooldown > 0}
                  onClick={() => handleSendOtp(mode === 'register' ? 'register' : 'reset_password')}
                  className="btn-secondary"
                  style={{ padding: '7px 16px', fontSize: '12px' }}
                >
                  {isLoading && !otpSent
                    ? 'Sending OTP...'
                    : otpCooldown > 0
                    ? `Resend (${otpCooldown}s)`
                    : otpSent
                    ? 'OTP Sent · Resend'
                    : 'Send 6-digit OTP'}
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '8px' }}>
                {Array.from({ length: 6 }).map((_, idx) => {
                  const digit = otpCode[idx] || '';
                  return (
                    <input
                      key={idx}
                      id={`otp-box-${idx}`}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={6}
                      value={digit}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        if (!raw) {
                          const arr = otpCode.padEnd(6, ' ').split('');
                          arr[idx] = ' ';
                          setOtpCode(arr.join('').replace(/\s+$/g, '').replace(/\s/g, ''));
                          return;
                        }
                        if (raw.length > 1) {
                          const next = raw.slice(0, 6);
                          setOtpCode(next);
                          const focusIdx = Math.min(next.length - 1, 5);
                          document.getElementById(`otp-box-${focusIdx}`)?.focus();
                          return;
                        }
                        const arr = Array.from({ length: 6 }, (_, i) => otpCode[i] || '');
                        arr[idx] = raw;
                        setOtpCode(arr.join(''));
                        if (idx < 5) {
                          document.getElementById(`otp-box-${idx + 1}`)?.focus();
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Backspace') {
                          if (!digit && idx > 0) {
                            e.preventDefault();
                            const arr = Array.from({ length: 6 }, (_, i) => otpCode[i] || '');
                            arr[idx - 1] = '';
                            setOtpCode(arr.join(''));
                            document.getElementById(`otp-box-${idx - 1}`)?.focus();
                          } else if (digit) {
                            e.preventDefault();
                            const arr = Array.from({ length: 6 }, (_, i) => otpCode[i] || '');
                            arr[idx] = '';
                            setOtpCode(arr.join(''));
                          }
                        } else if (e.key === 'ArrowLeft' && idx > 0) {
                          e.preventDefault();
                          document.getElementById(`otp-box-${idx - 1}`)?.focus();
                        } else if (e.key === 'ArrowRight' && idx < 5) {
                          e.preventDefault();
                          document.getElementById(`otp-box-${idx + 1}`)?.focus();
                        }
                      }}
                      onPaste={(e) => {
                        e.preventDefault();
                        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                        if (!pasted) return;
                        setOtpCode(pasted);
                        const focusIdx = Math.min(pasted.length - 1, 5);
                        document.getElementById(`otp-box-${focusIdx}`)?.focus();
                      }}
                      style={{
                        ...inputStyle,
                        height: '46px',
                        padding: 0,
                        background: '#191c1f',
                        fontFamily: 'var(--font-mono)',
                        textAlign: 'center',
                        fontSize: '18px',
                        fontWeight: 600,
                        borderColor: digit ? 'rgba(0, 225, 255, 0.45)' : 'rgba(255, 255, 255, 0.12)',
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'register' && (
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontSize: '12.5px',
                color: '#c9c9cd',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                style={{ marginTop: 3, accentColor: '#00e1ff' }}
                required
              />
              <span>
                I agree to the{' '}
                <Link to="/terms" style={{ color: '#00e1ff', textDecoration: 'none' }}>
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link to="/privacy" style={{ color: '#00e1ff', textDecoration: 'none' }}>
                  Zero-Telemetry Privacy Policy
                </Link>
                .
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="btn-gradient"
            style={{ width: '100%', height: '48px', marginTop: 6 }}
          >
            <span>
              {isLoading
                ? 'Processing...'
                : mode === 'register'
                ? 'Create verified account'
                : mode === 'forgot'
                ? 'Reset password'
                : 'Sign in'}
            </span>
            <ArrowRight size={16} />
          </button>
        </form>
      </motion.div>
    </div>
  );
}
