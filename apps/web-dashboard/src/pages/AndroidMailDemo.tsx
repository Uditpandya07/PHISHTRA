import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Menu,
  Star,
  ArrowLeft,
  Wifi,
  Battery,
  Globe,
  Lock
} from 'lucide-react';

export default function AndroidMailDemo() {
  const [screenState, setScreenState] = useState<'homescreen' | 'inbox' | 'email_detail' | 'blocked_warning'>('homescreen');
  const [showNotification, setShowNotification] = useState<boolean>(true);
  const [showPhishtraToast, setShowPhishtraToast] = useState<boolean>(false);
  const [tapPosition, setTapPosition] = useState<{ x: number; y: number } | null>(null);

  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const isClean = searchParams.get('clean') === 'true';
  const isAutoplay = searchParams.get('autoplay') === 'true';

  useEffect(() => {
    if (!isAutoplay) return;

    let timers: any[] = [];

    // Step 1: Homescreen with notification popup
    setScreenState('homescreen');
    setShowNotification(true);
    setShowPhishtraToast(false);
    setTapPosition(null);

    // Step 2: Tap notification -> Gmail Inbox
    timers.push(setTimeout(() => {
      setTapPosition({ x: 195, y: 160 });
    }, 2200));

    timers.push(setTimeout(() => {
      setTapPosition(null);
      setScreenState('inbox');
    }, 2700));

    // Step 3: Tap email -> Email Detail
    timers.push(setTimeout(() => {
      setTapPosition({ x: 195, y: 120 });
    }, 5000));

    timers.push(setTimeout(() => {
      setTapPosition(null);
      setScreenState('email_detail');
      setShowPhishtraToast(true);
    }, 5500));

    // Step 4: Tap phishing link -> Blocked Warning
    timers.push(setTimeout(() => {
      setTapPosition({ x: 195, y: 340 });
    }, 8500));

    timers.push(setTimeout(() => {
      setTapPosition(null);
      setScreenState('blocked_warning');
    }, 9000));

    return () => {
      timers.forEach(t => clearTimeout(t));
    };
  }, [isAutoplay]);

  // Email database matching real Gmail UI
  const emailList = [
    {
      id: 'e1',
      sender: 'Bank Security Desk',
      email: 'service@paypaI-verify-account.com',
      avatarColor: '#ef4444',
      subject: 'URGENT: Verify Your Account Credentials & Security Status',
      snippet: 'We detected an unauthorized login attempt from an unknown device. Verify now...',
      time: '10:42 AM',
      unread: true,
      isPhishing: true,
    },
    {
      id: 'e2',
      sender: 'UptimeRobot',
      email: 'no-reply@uptimerobot.com',
      avatarColor: '#10b981',
      subject: 'Weekly uptime report - September 2026',
      snippet: 'Weekly uptime report - Sept 14 to Sept 20: 99.98% uptime achieved across 12 monitors.',
      time: 'Sep 18',
      unread: false,
      isPhishing: false,
    },
    {
      id: 'e3',
      sender: 'APAC SP IND Tech',
      email: 'events@amazon-challenge2026.com',
      avatarColor: '#3b82f6',
      subject: 'Amazon ML Challenge 2026 | Inviting Students for Registration',
      snippet: 'Amazon ML Challenge 2026 invites students to participate in building high-impact AI models.',
      time: 'Sep 14',
      unread: false,
      isPhishing: false,
    },
    {
      id: 'e4',
      sender: 'Zoom',
      email: 'no-reply@zoom.us',
      avatarColor: '#6366f1',
      subject: 'Meeting information has been updated - Suprasidati 2026',
      snippet: 'Hi Udit, The meeting information for Suprasidati 2026 has been updated.',
      time: 'Sep 10',
      unread: false,
      isPhishing: false,
    },
    {
      id: 'e5',
      sender: 'Microsoft Careers',
      email: 'jobs@microsoft.com',
      avatarColor: '#00f0ff',
      subject: "New jobs at Microsoft that match your profile",
      snippet: "We've found new Software Engineering roles matching your technical profile.",
      time: 'Sep 9',
      unread: false,
      isPhishing: false,
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: isClean ? '#000000' : '#02040a', color: '#f8fafc', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: isClean ? '0' : '24px', fontFamily: 'var(--font-sans)', position: 'relative', overflow: 'hidden' }}>

      {/* Top Header Bar for Demo Controls (Hidden in Clean Mode) */}
      {!isClean && (
        <header style={{ position: 'fixed', top: 0, left: 0, right: 0, background: '#070c14', borderBottom: '1px solid #121c2c', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', zIndex: 100 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src="/phishtra-android-icon.png" alt="Android Phishtra Icon" style={{ width: '28px', height: '28px', objectFit: 'contain' }} />
            <span style={{ fontWeight: 800, fontSize: '16px', color: '#00f0ff' }}>
              ANDROID MOBILE GMAIL & PHISHTRA REAL SCENARIO DEMO
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => { setScreenState('homescreen'); setShowNotification(true); setShowPhishtraToast(false); }}
              style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '12px', border: screenState === 'homescreen' ? '1px solid #00f0ff' : '1px solid #121c2c', background: screenState === 'homescreen' ? '#00f0ff' : '#02040a', color: screenState === 'homescreen' ? '#02040a' : '#94a3b8', fontWeight: 700, cursor: 'pointer' }}
            >
              1. Mobile Home Screen
            </button>
            <button
              onClick={() => { setScreenState('inbox'); setShowPhishtraToast(false); }}
              style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '12px', border: screenState === 'inbox' ? '1px solid #00f0ff' : '1px solid #121c2c', background: screenState === 'inbox' ? '#00f0ff' : '#02040a', color: screenState === 'inbox' ? '#02040a' : '#94a3b8', fontWeight: 700, cursor: 'pointer' }}
            >
              2. Android Gmail Inbox
            </button>
            <button
              onClick={() => { setScreenState('email_detail'); setShowPhishtraToast(true); }}
              style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '12px', border: screenState === 'email_detail' ? '1px solid #00f0ff' : '1px solid #121c2c', background: screenState === 'email_detail' ? '#00f0ff' : '#02040a', color: screenState === 'email_detail' ? '#02040a' : '#94a3b8', fontWeight: 700, cursor: 'pointer' }}
            >
              3. Open Email & Phishtra Badge
            </button>
            <button
              onClick={() => { setScreenState('blocked_warning'); }}
              style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '12px', border: screenState === 'blocked_warning' ? '1px solid #ef4444' : '1px solid #121c2c', background: screenState === 'blocked_warning' ? '#ef4444' : '#02040a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              4. Phishtra Navigation Blocked
            </button>
          </div>
        </header>
      )}

      {/* Main Container: REAL ANDROID SMARTPHONE FRAME */}
      <div style={{ marginTop: isClean ? '0' : '70px', width: '390px', height: '780px', background: '#070c14', borderRadius: '48px', border: '10px solid #1e293b', boxShadow: '0 30px 80px rgba(0,0,0,0.9), 0 0 40px rgba(0,240,255,0.15)', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

        {/* Touch Tap Indicator */}
        <AnimatePresence>
          {tapPosition && (
            <motion.div
              initial={{ scale: 0.2, opacity: 0.9 }}
              animate={{ scale: 1.4, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
              style={{
                position: 'absolute',
                left: tapPosition.x,
                top: tapPosition.y,
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: 'rgba(0, 240, 255, 0.6)',
                border: '2px solid #ffffff',
                pointerEvents: 'none',
                zIndex: 9999,
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}
        </AnimatePresence>

        {/* Android Camera Notch & Speaker */}
        <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: '120px', height: '24px', background: '#1e293b', borderBottomLeftRadius: '16px', borderBottomRightRadius: '16px', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#02040a' }} />
        </div>

        {/* Android OS Top Status Bar */}
        <div style={{ height: '36px', padding: '0 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#e2e8f0', fontFamily: 'var(--font-mono)', zIndex: 40, paddingTop: '4px' }}>
          <span>10:42</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '10px', color: '#10b981', fontWeight: 700 }}>5G</span>
            <Wifi style={{ width: '12px', height: '12px' }} />
            <Battery style={{ width: '14px', height: '14px' }} />
          </div>
        </div>

        {/* SCREEN CONTENT SWITCHER */}
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

          {/* =========================================================================
             MODE 1: ANDROID HOME SCREEN
             ========================================================================= */}
          {screenState === 'homescreen' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{ flex: 1, background: 'radial-gradient(circle at 50% 30%, #0f172a, #02040a)', padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative' }}
            >
              {/* Date & Time Widget */}
              <div style={{ textAlign: 'center', marginTop: '40px' }}>
                <div style={{ fontSize: '54px', fontWeight: 300, color: '#f8fafc', fontFamily: 'var(--font-sans)', letterSpacing: '-2px' }}>10:42</div>
                <div style={{ fontSize: '13px', color: '#94a3b8', marginTop: '-4px' }}>Sunday, September 20</div>
              </div>

              {/* INCOMING ANDROID OS HEADS-UP SYSTEM NOTIFICATION CARD */}
              <AnimatePresence>
                {showNotification && (
                  <motion.div
                    initial={{ y: -60, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -60, opacity: 0 }}
                    onClick={() => setScreenState('inbox')}
                    style={{
                      margin: '10px 0',
                      background: 'rgba(15, 23, 42, 0.95)',
                      border: '1px solid rgba(0, 240, 255, 0.4)',
                      borderRadius: '20px',
                      padding: '14px',
                      boxShadow: '0 15px 35px rgba(0,0,0,0.7)',
                      backdropFilter: 'blur(16px)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                    }}
                  >
                    <div style={{ padding: '8px', background: '#ef4444', borderRadius: '12px', color: '#fff' }}>
                      <Mail style={{ width: '20px', height: '20px' }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#f8fafc' }}>Gmail • 10:42 AM</span>
                        <span style={{ fontSize: '10px', color: '#00f0ff', fontFamily: 'var(--font-mono)' }}>Tap to Open</span>
                      </div>
                      <p style={{ fontSize: '12px', fontWeight: 700, color: '#fca5a5', marginTop: '2px' }}>
                        Bank Security: Urgent Verification Required
                      </p>
                      <p style={{ fontSize: '11px', color: '#cbd5e1', marginTop: '2px' }}>
                        service@paypaI-verify-account.com
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Android App Grid Icons */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '20px', textAlign: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: '#3b82f6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Globe style={{ width: '24px', height: '24px', color: '#fff' }} />
                  </div>
                  <span style={{ fontSize: '10px', color: '#cbd5e1' }}>Chrome</span>
                </div>

                <div
                  onClick={() => setScreenState('inbox')}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
                >
                  <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                    <Mail style={{ width: '24px', height: '24px', color: '#fff' }} />
                    <div style={{ position: 'absolute', top: '-4px', right: '-4px', width: '16px', height: '16px', borderRadius: '50%', background: '#00f0ff', color: '#000', fontSize: '10px', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>1</div>
                  </div>
                  <span style={{ fontSize: '10px', color: '#00f0ff', fontWeight: 700 }}>Gmail</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Lock style={{ width: '24px', height: '24px', color: '#fff' }} />
                  </div>
                  <span style={{ fontSize: '10px', color: '#cbd5e1' }}>Settings</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <div style={{ width: '48px', height: '48px', borderRadius: '14px', background: '#070c14', border: '1px solid #00f0ff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 10px rgba(0,240,255,0.4)' }}>
                    <img src="/phishtra-android-icon.png" alt="Phishtra" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />
                  </div>
                  <span style={{ fontSize: '10px', color: '#00f0ff', fontWeight: 700 }}>Phishtra Guard</span>
                </div>
              </div>
            </motion.div>
          )}

          {/* =========================================================================
             MODE 2: ANDROID GMAIL APP INBOX (AUTHENTIC GMAIL MOBILE LAYOUT)
             ========================================================================= */}
          {screenState === 'inbox' && (
            <motion.div
              initial={{ opacity: 0, x: 50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -50 }}
              style={{ flex: 1, background: '#0a0a0a', display: 'flex', flexDirection: 'column' }}
            >
              {/* Mobile Gmail Top Search Bar */}
              <div style={{ padding: '8px 12px', background: '#141414', margin: '8px 12px', borderRadius: '28px', border: '1px solid #262626', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Menu style={{ width: '18px', height: '18px', color: '#a3a3a3' }} />
                  <span style={{ fontSize: '13px', color: '#a3a3a3' }}>Search in mail</span>
                </div>
                <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#3b82f6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 700, color: '#fff' }}>
                  U
                </div>
              </div>

              <div style={{ padding: '6px 16px', fontSize: '11px', color: '#737373', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '1px' }}>
                Inbox — 603 messages
              </div>

              {/* Email Items List */}
              <div style={{ flex: 1, overflowY: 'auto' }}>
                {emailList.map((mail) => (
                  <div
                    key={mail.id}
                    onClick={() => {
                      if (mail.id === 'e1') {
                        setScreenState('email_detail');
                        setShowPhishtraToast(true);
                      }
                    }}
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid #171717',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                      background: mail.unread ? 'rgba(239, 68, 68, 0.05)' : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: mail.avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '14px', fontWeight: 700, flexShrink: 0 }}>
                      {mail.sender[0]}
                    </div>
                    <div style={{ flex: 1, overflow: 'hidden' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '13px', fontWeight: mail.unread ? 800 : 500, color: mail.unread ? '#fff' : '#d4d4d4' }}>{mail.sender}</span>
                        <span style={{ fontSize: '10px', color: mail.unread ? '#ef4444' : '#737373', fontWeight: mail.unread ? 700 : 400 }}>{mail.time}</span>
                      </div>
                      <div style={{ fontSize: '12px', fontWeight: mail.unread ? 700 : 400, color: mail.unread ? '#fca5a5' : '#a3a3a3', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px' }}>
                        {mail.subject}
                      </div>
                      <div style={{ fontSize: '11px', color: '#525252', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px' }}>
                        {mail.snippet}
                      </div>

                      {mail.isPhishing && (
                        <div style={{ marginTop: '6px', display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.4)', padding: '2px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: 700 }}>
                          <img src="/phishtra-android-icon.png" alt="Phishtra" style={{ width: '10px', height: '10px', objectFit: 'contain' }} />
                          <span>PHISHTRA DETECTED THREAT</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* =========================================================================
             MODE 3: ANDROID GMAIL EMAIL DETAIL VIEW & REAL PHISHTRA LINK SHIELD
             ========================================================================= */}
          {screenState === 'email_detail' && (
            <motion.div
              initial={{ opacity: 0, x: 50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -50 }}
              style={{ flex: 1, background: '#0a0a0a', display: 'flex', flexDirection: 'column', position: 'relative' }}
            >
              {/* Detail Header Bar */}
              <div style={{ height: '48px', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #171717' }}>
                <button onClick={() => setScreenState('inbox')} style={{ background: 'none', border: 'none', color: '#a3a3a3', cursor: 'pointer' }}>
                  <ArrowLeft style={{ width: '20px', height: '20px' }} />
                </button>
                <span style={{ fontSize: '12px', color: '#a3a3a3', fontFamily: 'var(--font-mono)' }}>Mail Details</span>
                <Star style={{ width: '18px', height: '18px', color: '#737373' }} />
              </div>

              {/* Mail Content Scroll Area */}
              <div style={{ flex: 1, padding: '16px', overflowY: 'auto' }}>
                <h2 style={{ fontSize: '16px', fontWeight: 700, color: '#f8fafc', lineHeight: '1.4' }}>
                  URGENT: Verify Your Account Credentials & Security Status
                </h2>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '16px 0', borderBottom: '1px solid #171717', paddingBottom: '12px' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700 }}>
                    B
                  </div>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc' }}>Bank Security Desk</div>
                    <div style={{ fontSize: '10px', color: '#737373', fontFamily: 'var(--font-mono)' }}>service@paypaI-verify-account.com</div>
                  </div>
                </div>

                <div style={{ fontSize: '12px', color: '#d4d4d4', lineHeight: '1.6', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <p>Dear Valued Account Holder,</p>
                  <p>We detected an unauthorized login attempt from an unknown device in Eastern Europe.</p>
                  <p>For your protection, temporary restrictions have been placed on your account. You must re-verify your identity immediately using our secure portal:</p>

                  {/* REAL PHISHTRA LINK SHIELD BADGE ATTACHMENT */}
                  <div style={{ margin: '12px 0', padding: '12px', background: '#141414', border: '1px solid rgba(239, 68, 68, 0.5)', borderRadius: '12px' }}>
                    <div style={{ fontSize: '11px', color: '#a3a3a3', fontFamily: 'var(--font-mono)' }}>Target Link:</div>
                    <a
                      href="#"
                      onClick={(e) => { e.preventDefault(); setScreenState('blocked_warning'); }}
                      style={{ color: '#00f0ff', textDecoration: 'underline', fontFamily: 'var(--font-mono)', fontSize: '11px', wordBreak: 'break-all', marginTop: '4px', display: 'block' }}
                    >
                      https://paypaI-security-verify-account.com/login
                    </a>

                    {/* REAL PHISHTRA BADGE */}
                    <div
                      onClick={() => setScreenState('blocked_warning')}
                      style={{ marginTop: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.6)', padding: '4px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      <img src="/phishtra-android-icon.png" alt="Phishtra" style={{ width: '12px', height: '12px', objectFit: 'contain' }} />
                      <span>⚠️ PHISHTRA: Homograph Phishing Spoof</span>
                    </div>
                  </div>

                  <p style={{ color: '#737373', fontSize: '10px' }}>Failure to verify within 24 hours will result in account suspension.</p>
                </div>
              </div>

              {/* FLOATING ANDROID SYSTEM SYSTEM TOAST NOTIFICATION */}
              <AnimatePresence>
                {showPhishtraToast && (
                  <motion.div
                    initial={{ y: 50, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    style={{ position: 'absolute', bottom: '16px', left: '16px', right: '16px', background: 'rgba(7, 12, 20, 0.95)', border: '1px solid #00f0ff', borderRadius: '12px', padding: '12px', boxShadow: '0 10px 30px rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', gap: '10px' }}
                  >
                    <img src="/phishtra-android-icon.png" alt="Phishtra" style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#00f0ff' }}>Phishtra Mobile Guard</div>
                      <div style={{ fontSize: '10px', color: '#e2e8f0' }}>Detected Cyrillic homograph link locally in 0.8ms.</div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* =========================================================================
             MODE 4: PHISHTRA NAVIGATION BLOCKED WARNING SCREEN
             ========================================================================= */}
          {screenState === 'blocked_warning' && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              style={{ flex: 1, background: '#070c14', padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: '#fff' }}
            >
              <div style={{ width: '56px', height: '56px', borderRadius: '18px', background: 'rgba(239, 68, 68, 0.2)', border: '1px solid rgba(239, 68, 68, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
                <img src="/phishtra-android-icon.png" alt="Phishtra" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />
              </div>

              <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.4)', padding: '3px 10px', borderRadius: '999px', fontWeight: 700 }}>
                PHISHTRA MOBILE INTERCEPT
              </span>

              <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#f87171', marginTop: '12px' }}>
                Navigation Blocked
              </h3>

              <p style={{ fontSize: '11px', color: '#cbd5e1', marginTop: '8px', lineHeight: '1.5' }}>
                Phishtra prevented Chrome from navigating to <strong style={{ color: '#00f0ff', fontFamily: 'var(--font-mono)' }}>paypaI-security-verify-account.com</strong>.
              </p>

              <div style={{ width: '100%', marginTop: '16px', padding: '12px', background: '#02040a', borderRadius: '12px', border: '1px solid #121c2c', textAlign: 'left', fontSize: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#737373' }}>Threat Category:</span>
                  <span style={{ color: '#fca5a5', fontWeight: 700 }}>Homograph Brand Spoof</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#737373' }}>Local Engine Speed:</span>
                  <span style={{ color: '#00f0ff', fontFamily: 'var(--font-mono)' }}>0.82 ms</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#737373' }}>Cloud Data Leak:</span>
                  <span style={{ color: '#10b981', fontWeight: 700 }}>0 Bytes</span>
                </div>
              </div>

              <button
                onClick={() => setScreenState('email_detail')}
                style={{ marginTop: '20px', padding: '10px 20px', borderRadius: '10px', background: '#00f0ff', color: '#02040a', fontWeight: 700, fontSize: '12px', border: 'none', cursor: 'pointer' }}
              >
                Back to Mobile Mail
              </button>
            </motion.div>
          )}

        </div>
      </div>
    </div>
  );
}
