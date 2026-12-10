import { useState, useEffect } from 'react';
import { X, Send, CheckCircle2, MessageSquareWarning } from 'lucide-react';
import { api } from '../api';
import CustomSelect from './CustomSelect';

interface ContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: string;
  defaultSubject?: string;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  borderRadius: '14px',
  padding: '12px 14px',
  background: '#0d0e10',
  border: '1px solid rgba(255, 255, 255, 0.14)',
  color: '#ffffff',
  fontSize: '14px',
  outline: 'none',
  fontFamily: 'var(--font-sans)',
};

export default function ContactModal({
  isOpen,
  onClose,
  defaultCategory = 'general',
  defaultSubject = '',
}: ContactModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState(defaultCategory);
  const [subject, setSubject] = useState(defaultSubject);
  const [licenseKey, setLicenseKey] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [ticketId, setTicketId] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      const savedEmail = localStorage.getItem('userEmail') || '';
      if (savedEmail && !email) setEmail(savedEmail);
      setCategory(defaultCategory);
      if (defaultSubject) setSubject(defaultSubject);
      setError('');
    }
  }, [isOpen, defaultCategory, defaultSubject]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.submitSupportTicket({
        name: name.trim(),
        email: email.trim(),
        category,
        subject: subject.trim(),
        license_key: licenseKey.trim() || undefined,
        message: message.trim(),
      });
      setTicketId(res.ticket_id);
      setMessage('');
      setSubject('');
    } catch (err: any) {
      setError(err?.message || 'Unable to submit your message. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setTicketId(null);
    setError('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Contact Phishtra Support"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        background: 'rgba(0, 0, 0, 0.78)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div onClick={handleResetAndClose} style={{ position: 'absolute', inset: 0 }} />

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: 540,
          background: '#191c1f',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '24px',
          padding: '30px',
          boxShadow: '0 24px 72px rgba(0, 0, 0, 0.75)',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          maxHeight: '92vh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '12px',
                background: 'rgba(0, 240, 181, 0.12)',
                border: '1px solid rgba(0, 240, 181, 0.3)',
                color: '#00e1ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MessageSquareWarning size={19} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 500, color: '#ffffff', fontFamily: 'var(--font-heading)' }}>
                Contact Support
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: '12.5px', color: '#9ca3af' }}>
                Report an issue, license appeal, or complaint directly to our team.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close contact dialog"
            style={{
              background: 'rgba(255, 255, 255, 0.07)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '9999px',
              width: 34,
              height: 34,
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {ticketId !== null ? (
          <div
            style={{
              background: 'rgba(0, 240, 181, 0.08)',
              border: '1px solid rgba(0, 240, 181, 0.28)',
              borderRadius: '18px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 12,
            }}
          >
            <CheckCircle2 size={34} color="#00e1ff" />
            <h3 style={{ margin: 0, color: '#ffffff', fontSize: '18px', fontWeight: 500 }}>
              Ticket #{ticketId} Submitted
            </h3>
            <p style={{ margin: 0, color: '#c9c9cd', fontSize: '13.5px', lineHeight: 1.55 }}>
              Thank you. Your message has been logged in our support queue and our team can reply directly to <strong>{email}</strong>.
            </p>
            <button
              type="button"
              onClick={handleResetAndClose}
              style={{
                marginTop: 6,
                padding: '10px 24px',
                borderRadius: '9999px',
                background: '#ffffff',
                color: '#000000',
                border: 'none',
                fontWeight: 500,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {error && (
              <div
                style={{
                  background: 'rgba(226, 59, 74, 0.14)',
                  border: '1px solid rgba(226, 59, 74, 0.35)',
                  borderRadius: '12px',
                  padding: '10px 14px',
                  color: '#ff5c6a',
                  fontSize: '13px',
                }}
              >
                {error}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: '12px', color: '#c9c9cd', display: 'block', marginBottom: 5 }}>Your Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Morgan"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', color: '#c9c9cd', display: 'block', marginBottom: 5 }}>Email Address *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <CustomSelect
                label="Topic"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                options={[
                  { value: 'general', label: 'General Question' },
                  { value: 'license_revoked', label: 'License Revoked / Appeal' },
                  { value: 'developer_trial', label: 'Developer 7-Day Trial' },
                  { value: 'bug_report', label: 'Bug / False Positive Report' },
                  { value: 'billing', label: 'Billing & Renewal' },
                ]}
              />
              <div>
                <label style={{ fontSize: '12px', color: '#c9c9cd', display: 'block', marginBottom: 5 }}>License Key (Optional)</label>
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value)}
                  placeholder="UUID or PG-..."
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: '12px', color: '#c9c9cd', display: 'block', marginBottom: 5 }}>Subject *</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your issue or complaint"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ fontSize: '12px', color: '#c9c9cd', display: 'block', marginBottom: 5 }}>Complaint / Issue Details *</label>
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe what happened, any error message, or how we can help..."
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{
                marginTop: 4,
                height: 46,
                borderRadius: '9999px',
                background: '#ffffff',
                color: '#000000',
                border: 'none',
                fontWeight: 500,
                fontSize: '14px',
                cursor: submitting ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Send size={15} /> {submitting ? 'Sending...' : 'Send Message to Support'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
