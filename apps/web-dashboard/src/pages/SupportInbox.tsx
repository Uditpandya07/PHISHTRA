import { useEffect, useState, useMemo } from 'react';
import { Mail, Send, RefreshCw, CheckCircle2, ExternalLink, Search, AlertTriangle } from 'lucide-react';
import { api } from '../api';

interface SupportTicketRecord {
  id: number;
  name: string;
  email: string;
  category: string;
  subject: string;
  license_key: string | null;
  message: string;
  ip_address: string | null;
  status: string;
  admin_reply: string | null;
  replied_by: string | null;
  replied_at: string | null;
  created_at: string | null;
}

export default function SupportInbox() {
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'replied'>('all');
  const [search, setSearch] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [smtpStatus, setSmtpStatus] = useState<{ configured: boolean; host: string; port: number; from_email: string } | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [testingSmtp, setTestingSmtp] = useState(false);

  const loadTickets = async () => {
    setLoading(true);
    try {
      const [data, smtp] = await Promise.all([
        api.listSupportTickets(),
        api.getSmtpStatus().catch(() => null),
      ]);
      setTickets(data || []);
      if (smtp) setSmtpStatus(smtp);
    } catch (err) {
      console.error('Failed to load support tickets:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
  }, []);

  const handleSendReply = async (ticket: SupportTicketRecord) => {
    const text = (replyDrafts[ticket.id] || '').trim();
    if (!text) return;
    setSendingId(ticket.id);
    setFeedback(null);
    try {
      const res = await api.replySupportTicket(ticket.id, text);
      setFeedback({
        type: res.email_sent ? 'success' : 'warning',
        text: res.email_sent
          ? `Reply saved and emailed directly to ${ticket.email} (${res.smtp_detail || 'SMTP OK'}).`
          : `Reply saved to database, but email was not sent (${res.smtp_detail || 'SMTP not configured'}). Use "Open Email Client" as fallback.`,
      });
      setReplyDrafts((prev) => ({ ...prev, [ticket.id]: '' }));
      await loadTickets();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to send reply.' });
    } finally {
      setSendingId(null);
    }
  };

  const handleTestSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testRecipient.trim()) return;
    setTestingSmtp(true);
    setFeedback(null);
    try {
      const res = await api.testSmtp(testRecipient.trim());
      setFeedback({
        type: res.success ? 'success' : 'warning',
        text: res.success ? `Test email sent! ${res.detail}` : `SMTP test failed: ${res.detail}`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'SMTP test error.' });
    } finally {
      setTestingSmtp(false);
    }
  };

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.message.toLowerCase().includes(q) ||
        (t.license_key || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, search]);

  const openCount = tickets.filter((t) => t.status === 'open').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, maxWidth: 1320, margin: '0 auto', paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)', letterSpacing: '0.08em' }}>
            USER COMPLAINTS, APPEALS &amp; SMTP DISPATCH
          </span>
          <h1 style={{ margin: '6px 0 0', fontSize: '30px', fontWeight: 700, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)' }}>
            Support Inbox ({openCount} Open)
          </h1>
        </div>

        <button
          type="button"
          onClick={loadTickets}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 16px',
            borderRadius: '9999px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)',
            color: 'var(--text-primary)', fontSize: '13px', fontWeight: 500, cursor: 'pointer',
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* SMTP Configuration Status Bar */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          padding: '16px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {smtpStatus?.configured ? (
            <CheckCircle2 size={18} color="var(--success)" />
          ) : (
            <AlertTriangle size={18} color="var(--warning)" />
          )}
          <div style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
            <strong>SMTP Mailer:</strong>{' '}
            {smtpStatus?.configured ? (
              <span style={{ color: 'var(--success)' }}>
                Configured ({smtpStatus.host}:{smtpStatus.port} &bull; From {smtpStatus.from_email})
              </span>
            ) : (
              <span style={{ color: 'var(--warning)' }}>
                Not configured — set <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code> to send direct emails.
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleTestSmtp} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="email"
            placeholder="Test email recipient..."
            value={testRecipient}
            onChange={(e) => setTestRecipient(e.target.value)}
            style={{
              height: 36, padding: '0 12px', borderRadius: '9999px',
              background: 'var(--bg-elevated)', border: '1px solid var(--border-color)',
              color: 'var(--text-primary)', fontSize: '12.5px',
            }}
          />
          <button
            type="submit"
            disabled={testingSmtp}
            style={{
              height: 36, padding: '0 14px', borderRadius: '9999px',
              background: 'var(--primary)', border: 'none', color: 'var(--text-inverse)',
              fontSize: '12px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            {testingSmtp ? 'Testing...' : 'Test SMTP'}
          </button>
        </form>
      </div>

      {feedback && (
        <div
          style={{
            background: feedback.type === 'success' ? 'var(--success-glow)' : feedback.type === 'warning' ? 'var(--warning-glow)' : 'var(--error-glow)',
            border: `1px solid ${feedback.type === 'success' ? 'var(--success)' : feedback.type === 'warning' ? 'var(--warning)' : 'var(--error)'}`,
            color: feedback.type === 'success' ? 'var(--success)' : feedback.type === 'warning' ? 'var(--warning)' : 'var(--error)',
            borderRadius: '14px',
            padding: '12px 16px',
            fontSize: '13.5px',
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 6, background: 'var(--bg-surface)', border: '1px solid var(--border-color)', padding: 4, borderRadius: '9999px' }}>
          {(['all', 'open', 'replied'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              style={{
                padding: '6px 14px',
                borderRadius: '9999px',
                border: 'none',
                background: statusFilter === tab ? 'var(--primary)' : 'transparent',
                color: statusFilter === tab ? 'var(--text-inverse)' : 'var(--text-secondary)',
                fontSize: '12px',
                fontWeight: 600,
                textTransform: 'capitalize',
                cursor: 'pointer',
              }}
            >
              {tab}
            </button>
          ))}
        </div>

        <div style={{ flex: '1 1 260px', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '9999px', padding: '0 14px', height: 38 }}>
          <Search size={14} color="var(--text-muted)" />
          <input
            type="text"
            placeholder="Search tickets by user, email, subject, or key..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', border: 'none', outline: 'none', background: 'transparent', color: 'var(--text-primary)', fontSize: '13px' }}
          />
        </div>
      </div>

      {/* Tickets List */}
      {loading ? (
        <div style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Loading tickets...</div>
      ) : filteredTickets.length === 0 ? (
        <div
          style={{
            background: 'var(--bg-surface)', border: '1px solid var(--border-color)',
            padding: '40px', textAlign: 'center', borderRadius: '18px', color: 'var(--text-secondary)',
          }}
        >
          No support tickets match this filter.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredTickets.map((t) => {
            const mailtoFallback = `mailto:${encodeURIComponent(t.email)}?subject=${encodeURIComponent(
              `Re: ${t.subject} [Phishtra Support]`
            )}&body=${encodeURIComponent(replyDrafts[t.id] || t.admin_reply || '')}`;

            return (
              <div
                key={t.id}
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '18px',
                  padding: '22px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          padding: '3px 9px',
                          borderRadius: '9999px',
                          fontSize: '11px',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          background: t.status === 'replied' ? 'var(--success-glow)' : 'var(--warning-glow)',
                          color: t.status === 'replied' ? 'var(--success)' : 'var(--warning)',
                        }}
                      >
                        {t.status === 'replied' ? 'Replied' : 'Open'}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        #{t.id} &bull; {t.category}
                      </span>
                    </div>
                    <h3 style={{ margin: '8px 0 0', fontSize: '17px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {t.subject}
                    </h3>
                  </div>

                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', textAlign: 'right' }}>
                    <div><strong style={{ color: 'var(--text-primary)' }}>{t.name}</strong> ({t.email})</div>
                    <div style={{ marginTop: 2, fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                      {t.created_at ? new Date(t.created_at).toLocaleString() : ''}
                      {t.ip_address ? ` · IP ${t.ip_address}` : ''}
                    </div>
                  </div>
                </div>

                {t.license_key && (
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                    License Key: <strong style={{ color: 'var(--primary)' }}>{t.license_key}</strong>
                  </div>
                )}

                <div
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '12px',
                    padding: '14px 16px',
                    color: 'var(--text-primary)',
                    fontSize: '13.5px',
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {t.message}
                </div>

                {t.admin_reply && (
                  <div
                    style={{
                      background: 'var(--success-glow)',
                      border: '1px solid var(--success)',
                      borderRadius: '12px',
                      padding: '12px 16px',
                      fontSize: '13px',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div style={{ fontWeight: 600, color: 'var(--success)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={14} /> Admin Reply ({t.replied_at ? new Date(t.replied_at).toLocaleString() : ''})
                    </div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{t.admin_reply}</div>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <textarea
                    rows={3}
                    placeholder={`Write a direct email reply to ${t.email}...`}
                    value={replyDrafts[t.id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      fontSize: '13.5px',
                      resize: 'vertical',
                    }}
                  />
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={sendingId === t.id || !(replyDrafts[t.id] || '').trim()}
                      onClick={() => handleSendReply(t)}
                      style={{
                        padding: '9px 18px',
                        borderRadius: '9999px',
                        background: 'var(--primary)',
                        color: 'var(--text-inverse)',
                        border: 'none',
                        fontWeight: 600,
                        fontSize: '13px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                      }}
                    >
                      <Send size={13} /> {sendingId === t.id ? 'Sending...' : 'Send Reply & Email'}
                    </button>

                    <a
                      href={mailtoFallback}
                      style={{
                        padding: '9px 16px',
                        borderRadius: '9999px',
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                        textDecoration: 'none',
                        fontSize: '12.5px',
                        fontWeight: 500,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Mail size={13} /> Open Email Client <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
