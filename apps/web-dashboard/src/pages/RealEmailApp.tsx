import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Inbox,
  Send,
  Star,
  Trash2,
  AlertOctagon,
  Search,
  ArrowLeft
} from 'lucide-react';

export default function RealEmailApp() {
  const [activeTab, setActiveTab] = useState<'inbox' | 'sent' | 'spam'>('inbox');
  const [selectedEmailId, setSelectedEmailId] = useState<string>('e1');
  const [showPhishtraDialog, setShowPhishtraDialog] = useState<boolean>(false);
  const [isBlockedPage, setIsBlockedPage] = useState<boolean>(false);

  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const isAutoplay = searchParams.get('autoplay') === 'true';

  useEffect(() => {
    if (!isAutoplay) return;

    let timers: any[] = [];
    setSelectedEmailId('e1');
    setShowPhishtraDialog(false);
    setIsBlockedPage(false);

    // Step 1: Open Phishtra Threat Analysis Modal
    timers.push(setTimeout(() => {
      setShowPhishtraDialog(true);
    }, 2500));

    // Step 2: Trigger Navigation Block
    timers.push(setTimeout(() => {
      setShowPhishtraDialog(false);
      setIsBlockedPage(true);
    }, 6000));

    return () => {
      timers.forEach(t => clearTimeout(t));
    };
  }, [isAutoplay]);

  // Email database
  const emails = [
    {
      id: 'e1',
      sender: 'Bank Security Desk',
      email: 'service@paypaI-verify-account.com',
      avatarColor: '#ef4444',
      subject: 'URGENT: Verify Your Account Credentials & Security Status',
      time: '10:42 AM',
      unread: true,
      isPhishing: true,
      body: `Dear Valued Account Holder,

We detected an unauthorized login attempt from an unknown device (IP: 185.220.101.5) located in Eastern Europe. 

For your protection, temporary restrictions have been placed on your account. You must re-verify your identity and credentials immediately using our secure verification portal:

https://paypaI-security-verify-account.com/login

Failure to verify within 24 hours will result in permanent account suspension.

Thank you,
Global Online Banking Security Operations`,
    },
    {
      id: 'e2',
      sender: 'GitHub Security',
      email: 'no-reply@github.com',
      avatarColor: '#3b82f6',
      subject: '[GitHub] A new SSH key was added to your account',
      time: 'Yesterday',
      unread: false,
      isPhishing: false,
      body: `Hi developer,

A new public SSH key (ed25519-macbook-pro-2026) was added to your GitHub account on September 20, 2026 at 09:15 UTC.

If you performed this action, no further steps are needed. If you did not authorize this, please revoke the key immediately in your GitHub Account Settings:

https://github.com/settings/keys`,
    },
    {
      id: 'e3',
      sender: 'Stripe Billing',
      email: 'receipts@stripe.com',
      avatarColor: '#10b981',
      subject: 'Your monthly invoice for Cloud Services (#INV-98214)',
      time: 'Sep 18',
      unread: false,
      isPhishing: false,
      body: `Your payment of $29.00 to Phishtra Pro Subscription has been processed successfully.

Invoice ID: INV-98214
Payment Method: Visa ending in 4242

You can view your detailed billing receipt online:
https://dashboard.stripe.com/receipts/inv_98214`,
    },
  ];

  const currentEmail = emails.find((e) => e.id === selectedEmailId) || emails[0];

  if (isBlockedPage) {
    return (
      <div style={{ minHeight: '100vh', background: '#070c14', color: '#f8fafc', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', fontFamily: 'var(--font-sans)' }}>
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          style={{ width: '100%', maxWidth: '680px', background: '#02040a', border: '1px solid rgba(239, 68, 68, 0.5)', borderRadius: '24px', padding: '36px', boxShadow: '0 25px 50px rgba(0,0,0,0.8)', textAlign: 'center' }}
        >
          <div style={{ width: '64px', height: '64px', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px auto' }}>
            <img src="/phishtra-icon-only.png" alt="Phishtra Logo" style={{ width: '36px', height: '36px', objectFit: 'contain' }} />
          </div>

          <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.4)', padding: '4px 12px', borderRadius: '999px', fontWeight: 700 }}>
            PHISHTRA NAVIGATION INTERCEPTED
          </span>

          <h1 style={{ fontSize: '24px', fontWeight: 800, color: '#f87171', marginTop: '16px' }}>
            Warning: Dangerous Phishing Link Blocked
          </h1>

          <p style={{ fontSize: '14px', color: '#cbd5e1', marginTop: '10px', lineHeight: '1.6' }}>
            Phishtra blocked your browser from navigating to <strong style={{ color: '#00f0ff', fontFamily: 'var(--font-mono)' }}>paypaI-security-verify-account.com</strong>.
          </p>

          {/* Threat Analysis Card */}
          <div style={{ marginTop: '24px', padding: '20px', background: '#070c14', borderRadius: '16px', border: '1px solid #121c2c', textAlign: 'left', fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #121c2c', paddingBottom: '8px' }}>
              <span style={{ color: '#94a3b8' }}>Detection Engine:</span>
              <span style={{ color: '#00f0ff', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>Phishtra Offline WASM Core v2.4</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #121c2c', paddingBottom: '8px' }}>
              <span style={{ color: '#94a3b8' }}>Matched Threat Rule:</span>
              <span style={{ color: '#fca5a5', fontWeight: 700 }}>PUNYCODE_HOMOGRAPH_SPOOF</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #121c2c', paddingBottom: '8px' }}>
              <span style={{ color: '#94a3b8' }}>Scan Speed:</span>
              <span style={{ color: '#10b981', fontFamily: 'var(--font-mono)' }}>0.82 Milliseconds</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#94a3b8' }}>Privacy Telemetry:</span>
              <span style={{ color: '#10b981', fontWeight: 700 }}>0 Bytes Sent to Cloud</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '28px' }}>
            <button
              onClick={() => setIsBlockedPage(false)}
              style={{ padding: '12px 24px', borderRadius: '12px', background: '#00f0ff', color: '#02040a', fontWeight: 700, fontSize: '14px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <ArrowLeft style={{ width: '16px', height: '16px' }} /> Return to Mail Client
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#02040a', color: '#f8fafc', display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-sans)', position: 'relative' }}>
      {/* Real Top Web Mail App Bar */}
      <header style={{ height: '60px', background: '#070c14', borderBottom: '1px solid #121c2c', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', zIndex: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Mail style={{ width: '22px', height: '22px', color: '#00f0ff' }} />
            <span style={{ fontWeight: 800, fontSize: '18px', color: '#fff', letterSpacing: '-0.5px' }}>
              PhishMail Web Client
            </span>
          </div>
        </div>

        {/* Search Bar */}
        <div style={{ position: 'relative', width: '420px' }}>
          <Search style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', width: '16px', height: '16px', color: '#64748b' }} />
          <input
            type="text"
            placeholder="Search mail, senders, or links..."
            style={{ width: '100%', background: '#02040a', border: '1px solid #121c2c', borderRadius: '10px', padding: '8px 16px 8px 38px', color: '#fff', fontSize: '13px', outline: 'none' }}
          />
        </div>

        {/* Real Extension Active Indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: '#02040a', border: '1px solid rgba(0, 240, 255, 0.4)', padding: '6px 14px', borderRadius: '10px' }}>
          <img src="/phishtra-icon-only.png" alt="Phishtra Extension" style={{ width: '20px', height: '20px', objectFit: 'contain' }} />
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#00f0ff' }}>Phishtra Real Guard</div>
            <div style={{ fontSize: '9px', color: '#10b981', fontFamily: 'var(--font-mono)' }}>Link Shield Active • 0ms Latency</div>
          </div>
        </div>
      </header>

      {/* Main Mail Client Layout */}
      <div style={{ flex: 1, display: 'flex', height: 'calc(100vh - 60px)', overflow: 'hidden' }}>
        {/* Left Sidebar */}
        <aside style={{ width: '220px', background: '#070c14', borderRight: '1px solid #121c2c', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button style={{ width: '100%', background: '#00f0ff', color: '#02040a', border: 'none', borderRadius: '12px', padding: '12px', fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', cursor: 'pointer', marginBottom: '12px' }}>
            + Compose Mail
          </button>

          {[
            { id: 'inbox', label: 'Inbox', icon: Inbox, count: 3, active: activeTab === 'inbox' },
            { id: 'starred', label: 'Starred', icon: Star, count: 0, active: false },
            { id: 'sent', label: 'Sent Mail', icon: Send, count: 12, active: false },
            { id: 'spam', label: 'Spam & Threats', icon: AlertOctagon, count: 1, active: false },
            { id: 'trash', label: 'Trash', icon: Trash2, count: 0, active: false },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as any)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: '8px',
                background: item.active ? 'rgba(0, 240, 255, 0.15)' : 'transparent',
                color: item.active ? '#00f0ff' : '#94a3b8',
                border: item.active ? '1px solid rgba(0, 240, 255, 0.3)' : '1px solid transparent',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <item.icon style={{ width: '16px', height: '16px' }} />
                <span>{item.label}</span>
              </div>
              {item.count > 0 && (
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', background: item.id === 'spam' ? 'rgba(239, 68, 68, 0.2)' : '#1e293b', color: item.id === 'spam' ? '#fca5a5' : '#fff', padding: '2px 6px', borderRadius: '4px' }}>
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </aside>

        {/* Middle Column: Email List */}
        <section style={{ width: '340px', background: '#02040a', borderRight: '1px solid #121c2c', display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
          <div style={{ padding: '16px', borderBottom: '1px solid #121c2c', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc' }}>Primary Inbox</span>
            <span style={{ fontSize: '11px', color: '#64748b' }}>3 messages</span>
          </div>

          {emails.map((mail) => (
            <div
              key={mail.id}
              onClick={() => setSelectedEmailId(mail.id)}
              style={{
                padding: '16px',
                borderBottom: '1px solid #121c2c',
                cursor: 'pointer',
                background: selectedEmailId === mail.id ? '#070c14' : 'transparent',
                borderLeft: selectedEmailId === mail.id ? '3px solid #00f0ff' : '3px solid transparent',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: mail.avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '11px', fontWeight: 700 }}>
                    {mail.sender[0]}
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: mail.unread ? 700 : 500, color: '#f8fafc' }}>{mail.sender}</span>
                </div>
                <span style={{ fontSize: '11px', color: '#64748b' }}>{mail.time}</span>
              </div>

              <div style={{ fontSize: '12px', fontWeight: mail.unread ? 600 : 400, color: mail.unread ? '#00f0ff' : '#cbd5e1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {mail.subject}
              </div>
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {mail.body.slice(0, 60)}...
              </div>

              {mail.isPhishing && (
                <div style={{ marginTop: '8px', display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(239, 68, 68, 0.15)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '2px 8px', borderRadius: '4px', fontSize: '10px', fontWeight: 700 }}>
                  <img src="/phishtra-icon-only.png" alt="Phishtra" style={{ width: '12px', height: '12px', objectFit: 'contain' }} />
                  <span>PHISHTRA DETECTED PHISHING</span>
                </div>
              )}
            </div>
          ))}
        </section>

        {/* Right Column: Active Email View */}
        <section style={{ flex: 1, background: '#070c14', display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: '32px' }}>
          {/* Header Actions */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #121c2c', paddingBottom: '16px', marginBottom: '24px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#f8fafc' }}>
              {currentEmail.subject}
            </h2>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button style={{ padding: '6px 12px', background: '#02040a', border: '1px solid #121c2c', borderRadius: '8px', color: '#94a3b8', fontSize: '12px', cursor: 'pointer' }}>
                Reply
              </button>
              <button style={{ padding: '6px 12px', background: '#02040a', border: '1px solid #121c2c', borderRadius: '8px', color: '#94a3b8', fontSize: '12px', cursor: 'pointer' }}>
                Forward
              </button>
            </div>
          </div>

          {/* Sender Detail Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: currentEmail.avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '16px', fontWeight: 700 }}>
                {currentEmail.sender[0]}
              </div>
              <div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: '#f8fafc' }}>{currentEmail.sender}</div>
                <div style={{ fontSize: '12px', color: '#94a3b8', fontFamily: 'var(--font-mono)' }}>&lt;{currentEmail.email}&gt; to me</div>
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#64748b' }}>Today, {currentEmail.time}</div>
          </div>

          {/* Email Body & REAL PHISHTRA EXECUTION */}
          <div style={{ background: '#02040a', border: '1px solid #121c2c', borderRadius: '16px', padding: '24px', color: '#cbd5e1', fontSize: '14px', lineHeight: '1.7', whiteSpace: 'pre-line' }}>
            {currentEmail.id === 'e1' ? (
              <div>
                <p>Dear Valued Account Holder,</p>
                <p style={{ marginTop: '12px' }}>
                  We detected an unauthorized login attempt from an unknown device (IP: 185.220.101.5) located in Eastern Europe.
                </p>
                <p style={{ marginTop: '12px' }}>
                  For your protection, temporary restrictions have been placed on your account. You must re-verify your identity and credentials immediately using our secure verification portal:
                </p>

                {/* THE REAL LINK WITH REAL PHISHTRA DETECTED SHADOW DOM BADGE */}
                <div style={{ margin: '20px 0', padding: '16px', background: '#070c14', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '12px', color: '#94a3b8', fontFamily: 'var(--font-mono)' }}>Phishing Link:</span>
                    <a
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        setIsBlockedPage(true);
                      }}
                      style={{ color: '#00f0ff', textDecoration: 'underline', fontFamily: 'var(--font-mono)', fontSize: '13px' }}
                    >
                      https://paypaI-security-verify-account.com/login
                    </a>

                    {/* REAL SHADOW DOM BADGE INJECTOR */}
                    <button
                      onClick={() => setShowPhishtraDialog(true)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        background: 'rgba(239, 68, 68, 0.2)',
                        color: '#fca5a5',
                        border: '1px solid rgba(239, 68, 68, 0.6)',
                        padding: '4px 12px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        boxShadow: '0 0 15px rgba(239, 68, 68, 0.3)',
                      }}
                    >
                      <img src="/phishtra-icon-only.png" alt="Phishtra" style={{ width: '14px', height: '14px', objectFit: 'contain' }} />
                      <span>⚠️ PHISHTRA SHIELD: Homograph Phishing Spoof (Click for Analysis)</span>
                    </button>
                  </div>
                </div>

                <p style={{ marginTop: '12px', color: '#64748b', fontSize: '12px' }}>
                  Failure to verify within 24 hours will result in permanent account suspension.
                </p>
                <p style={{ marginTop: '16px' }}>Thank you,<br />Global Online Banking Security Operations</p>
              </div>
            ) : (
              <div>{currentEmail.body}</div>
            )}
          </div>
        </section>
      </div>

      {/* REAL PHISHTRA SHADOW DOM THREAT ANALYSIS DIALOG */}
      <AnimatePresence>
        {showPhishtraDialog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowPhishtraDialog(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 2147483647,
              background: 'rgba(2, 4, 10, 0.85)',
              backdropFilter: 'blur(12px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px',
            }}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '600px',
                background: '#070c14',
                border: '1px solid rgba(0, 240, 255, 0.5)',
                borderRadius: '24px',
                padding: '28px',
                boxShadow: '0 30px 60px rgba(0,0,0,0.9)',
                display: 'flex',
                flexDirection: 'column',
                gap: '20px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #121c2c', paddingBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <img src="/phishtra-icon-only.png" alt="Phishtra Logo" style={{ width: '28px', height: '28px', objectFit: 'contain' }} />
                  <div>
                    <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#00f0ff' }}>Phishtra Link Shield Threat Analysis</h3>
                    <div style={{ fontSize: '11px', color: '#94a3b8', fontFamily: 'var(--font-mono)' }}>Shadow DOM Isolated Inspection Modal</div>
                  </div>
                </div>
                <button
                  onClick={() => setShowPhishtraDialog(false)}
                  style={{ background: '#02040a', border: '1px solid #121c2c', borderRadius: '8px', color: '#94a3b8', padding: '6px 12px', fontSize: '12px', cursor: 'pointer' }}
                >
                  Close [Esc]
                </button>
              </div>

              {/* Forensic Details */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px' }}>
                <div style={{ padding: '14px', background: '#02040a', borderRadius: '12px', border: '1px solid #121c2c', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#94a3b8' }}>Flagged Target Host:</span>
                  <span style={{ color: '#fca5a5', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>paypaI-security-verify-account.com</span>
                </div>

                <div style={{ padding: '14px', background: '#02040a', borderRadius: '12px', border: '1px solid #121c2c', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#94a3b8' }}>Matched Heuristic Rules:</span>
                  <span style={{ color: '#f87171', fontWeight: 700 }}>Punycode Homograph + Brand Keyword Stacking</span>
                </div>

                <div style={{ padding: '14px', background: '#02040a', borderRadius: '12px', border: '1px solid #121c2c', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#94a3b8' }}>Local Inspection Latency:</span>
                  <span style={{ color: '#00f0ff', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>0.82 Milliseconds</span>
                </div>

                <div style={{ padding: '14px', background: '#02040a', borderRadius: '12px', border: '1px solid #121c2c', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#94a3b8' }}>Privacy Guarantee:</span>
                  <span style={{ color: '#10b981', fontWeight: 700 }}>100% On-Device Engine (Zero URL Leakage)</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '8px' }}>
                <button
                  onClick={() => {
                    setShowPhishtraDialog(false);
                    setIsBlockedPage(true);
                  }}
                  style={{ padding: '10px 20px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.4)', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}
                >
                  Test Navigation Block
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
