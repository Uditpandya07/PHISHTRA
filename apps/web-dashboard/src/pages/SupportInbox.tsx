import { useEffect, useState } from 'react';
import { Mail, Send, RefreshCw, CheckCircle2, Clock, ExternalLink } from 'lucide-react';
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
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTickets = async () => {
    setLoading(true);
    try {
      const data = await api.listSupportTickets();
      setTickets(data || []);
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
      setFeedback(
        res.email_sent
          ? `Reply saved and emailed to ${ticket.email}.`
          : `Reply saved for ${ticket.email}. Use "Open Email Client" if SMTP is not configured on this host.`
      );
      setReplyDrafts((prev) => ({ ...prev, [ticket.id]: '' }));
      await loadTickets();
    } catch (err: any) {
      setFeedback(err?.message || 'Failed to send reply.');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '24px 36px 60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 700, color: '#ffffff', fontFamily: 'var(--font-heading)' }}>
            Support &amp; Complaints Inbox
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13.5px', color: 'var(--text-secondary)' }}>
            Review user complaints, license revocation appeals, and reply directly by email.
          </p>
        </div>

        <button
          type="button"
          onClick={loadTickets}
          className="btn-secondary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderRadius: '9999px', cursor: 'pointer' }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {feedback && (
        <div
          style={{
            background: 'rgba(0, 240, 181, 0.1)',
            border: '1px solid rgba(0, 240, 181, 0.3)',
            borderRadius: '14px',
            padding: '12px 16px',
            color: '#00f0b5',
            fontSize: '13.5px',
          }}
        >
          {feedback}
        </div>
      )}

      {loading ? (
        <div style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Loading tickets...</div>
      ) : tickets.length === 0 ? (
        <div
          className="card-glass"
          style={{ padding: '40px', textAlign: 'center', borderRadius: '20px', color: 'var(--text-secondary)' }}
        >
          No support tickets or complaints have been submitted yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {tickets.map((t) => (
            <div
              key={t.id}
              className="card-glass"
              style={{
                padding: '24px',
                borderRadius: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '16px', fontWeight: 600, color: '#ffffff' }}>
                      #{t.id} &mdash; {t.subject}
                    </span>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: '9999px',
                        fontSize: '11px',
                        fontWeight: 600,
                        background: t.status === 'replied' ? 'rgba(0, 240, 181, 0.12)' : 'rgba(251, 191, 36, 0.12)',
                        color: t.status === 'replied' ? '#00f0b5' : '#fbbf24',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {t.status === 'replied' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                      {t.status.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: 4 }}>
                    From: <strong>{t.name}</strong> ({t.email}) &bull; Topic: <code>{t.category}</code>
                    {t.license_key ? <> &bull; Key: <code>{t.license_key}</code></> : null}
                    {t.ip_address ? <> &bull; IP: <code>{t.ip_address}</code></> : null}
                  </div>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {t.created_at ? new Date(t.created_at).toLocaleString() : ''}
                </div>
              </div>

              <div
                style={{
                  background: 'rgba(13, 14, 16, 0.85)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '14px',
                  padding: '14px 16px',
                  color: '#e2e8f0',
                  fontSize: '13.5px',
                  lineHeight: 1.55,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {t.message}
              </div>

              {t.admin_reply && (
                <div
                  style={{
                    background: 'rgba(0, 240, 181, 0.07)',
                    border: '1px solid rgba(0, 240, 181, 0.25)',
                    borderRadius: '14px',
                    padding: '12px 16px',
                    fontSize: '13px',
                    color: '#d1fae5',
                  }}
                >
                  <strong style={{ color: '#00f0b5' }}>Admin Reply ({t.replied_by || 'admin'}):</strong> {t.admin_reply}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <textarea
                  rows={2}
                  value={replyDrafts[t.id] || ''}
                  onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                  placeholder={`Write an email reply to ${t.email}...`}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    borderRadius: '12px',
                    padding: '10px 14px',
                    background: '#0d0e10',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    color: '#ffffff',
                    fontSize: '13px',
                    outline: 'none',
                  }}
                />
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={sendingId === t.id}
                    onClick={() => handleSendReply(t)}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '9999px',
                      background: '#ffffff',
                      color: '#000000',
                      border: 'none',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Send size={13} /> {sendingId === t.id ? 'Sending...' : 'Save & Send Email Reply'}
                  </button>

                  <a
                    href={`mailto:${encodeURIComponent(t.email)}?subject=${encodeURIComponent(`Re: ${t.subject} [Phishtra Support]`)}&body=${encodeURIComponent(replyDrafts[t.id] || t.admin_reply || '')}`}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '9999px',
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      color: '#ffffff',
                      fontSize: '12.5px',
                      textDecoration: 'none',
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
          ))}
        </div>
      )}
    </div>
  );
}
