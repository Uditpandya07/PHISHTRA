import { useState, useRef, useEffect } from 'react';
import { api } from '../api';
import { Play, CheckCircle2, AlertTriangle, XCircle, Wrench, Terminal, Clock } from 'lucide-react';

interface DiagnosticCheck {
  id: string;
  name: string;
  category: string;
  status: 'pending' | 'running' | 'passed' | 'warning' | 'failed';
  latency?: number;
  details?: string;
  remediation?: {
    label: string;
    actionId: string;
  };
}

const DEFAULT_CHECKS: DiagnosticCheck[] = [
  { id: 't_db_conn', name: 'Database Engine Connectivity', category: 'Database', status: 'pending' },
  { id: 't_db_mig', name: 'Relational Schema & Tables', category: 'Database', status: 'pending', remediation: { label: 'Initialize Missing Tables', actionId: 'fix_db_mig' } },
  { id: 't_wasm_core', name: 'Rust-WASM Detection Core', category: 'Engine', status: 'pending' },
  { id: 't_ext_bundle', name: 'Authenticated Extension Package', category: 'Distribution', status: 'pending' },
  { id: 't_rulepacks', name: 'Threat Rulepacks & Signatures', category: 'Engine', status: 'pending' },
  { id: 't_smtp_health', name: 'SMTP Support Mailer', category: 'Communications', status: 'pending' },
  { id: 't_auth_security', name: 'IP Trial Guard & Support Queue', category: 'Security', status: 'pending' },
];

export default function DiagnosticsHub() {
  const [checks, setChecks] = useState<DiagnosticCheck[]>(DEFAULT_CHECKS);
  const [isRunning, setIsRunning] = useState(false);
  const [activeFix, setActiveFix] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([
    'Phishtra Live Diagnostics Engine ready. Click "Run Full System Scan" to inspect all core subsystems.',
  ]);
  const [dbTables, setDbTables] = useState<Array<{ name: string; count: number; columns: string[]; rows: Record<string, string | null>[] }>>([]);
  const [selectedTable, setSelectedTable] = useState<string>('users');
  const [loadingDb, setLoadingDb] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const loadDbTables = async () => {
    setLoadingDb(true);
    try {
      const base = (import.meta as any).env?.VITE_API_URL || 'http://127.0.0.1:8081';
      const token = localStorage.getItem('token') || '';
      const res = await fetch(`${base}/api/v1/admin/diagnostics/db-tables`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setDbTables(data.tables || []);
      if (data.tables?.length && !data.tables.some((t: any) => t.name === selectedTable)) {
        setSelectedTable(data.tables[0].name);
      }
    } catch (err: any) {
      appendLog(`DBMS load failed: ${err?.message || 'Error'}`);
    } finally {
      setLoadingDb(false);
    }
  };

  const appendLog = (line: string) => {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${line}`]);
  };

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs]);

  const runDiagnostics = async () => {
    setIsRunning(true);
    setLogs([]);
    appendLog('Starting live subsystem verification...');
    setChecks((prev) => prev.map((c) => ({ ...c, status: 'running', details: undefined })));

    try {
      const res = await api.runDiagnostics();
      const incoming = res.checks || [];
      const mapped: DiagnosticCheck[] = incoming.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category || 'System',
        status: (['passed', 'warning', 'failed'].includes(c.status) ? c.status : 'failed') as any,
        latency: c.latency,
        details: c.details,
        remediation: c.remediation,
      }));

      // Reveal each subsystem result smoothly so the user sees the scan progressing
      for (let i = 0; i < mapped.length; i++) {
        await new Promise((r) => setTimeout(r, 130));
        const item = mapped[i];
        setChecks((prev) =>
          prev.map((c, idx) => (idx === i || c.id === item.id ? item : c))
        );
        appendLog(`${item.name}: ${item.status.toUpperCase()} — ${item.details || ''}`);
      }
      appendLog('Live system diagnostics completed.');
    } catch (err: any) {
      appendLog(`Diagnostics failed: ${err?.message || 'Unable to reach backend diagnostics endpoint.'}`);
      setChecks((prev) => prev.map((c) => ({ ...c, status: 'failed', details: err?.message })));
    } finally {
      setIsRunning(false);
    }
  };

  const handleFix = async (actionId: string) => {
    setActiveFix(actionId);
    appendLog(`Running remediation action: ${actionId}...`);
    try {
      const res = await api.fixDiagnostic(actionId);
      if (res.success) {
        (res.logs || []).forEach((l) => appendLog(l));
        await runDiagnostics();
      }
    } catch (err: any) {
      appendLog(`Remediation failed: ${err?.message || 'Error'}`);
    } finally {
      setActiveFix(null);
    }
  };

  const renderBadge = (status: DiagnosticCheck['status']) => {
    const map = {
      passed: { color: 'var(--success)', bg: 'var(--success-glow)', label: 'HEALTHY', Icon: CheckCircle2 },
      warning: { color: 'var(--warning)', bg: 'var(--warning-glow)', label: 'WARNING', Icon: AlertTriangle },
      failed: { color: 'var(--error)', bg: 'var(--error-glow)', label: 'FAILED', Icon: XCircle },
      running: { color: 'var(--primary)', bg: 'var(--primary-glow)', label: 'SCANNING', Icon: Clock },
      pending: { color: 'var(--text-muted)', bg: 'var(--bg-elevated)', label: 'PENDING', Icon: Clock },
    }[status];
    const Icon = map.Icon;
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          padding: '4px 10px',
          borderRadius: '9999px',
          background: map.bg,
          color: map.color,
          fontSize: '11px',
          fontWeight: 600,
          fontFamily: 'var(--font-mono)',
        }}
      >
        <Icon size={12} /> {map.label}
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1320, margin: '0 auto', paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)', letterSpacing: '0.08em' }}>
            LIVE SUBSYSTEM DIAGNOSTICS (ZERO MOCKS)
          </span>
          <h1 style={{ margin: '6px 0 0', fontSize: '30px', fontWeight: 700, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)' }}>
            System Diagnostics
          </h1>
        </div>

        <button
          type="button"
          onClick={runDiagnostics}
          disabled={isRunning || !!activeFix}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '11px 20px',
            borderRadius: '9999px',
            background: 'var(--primary)',
            color: 'var(--text-inverse)',
            border: 'none',
            fontWeight: 600,
            fontSize: '13.5px',
            cursor: isRunning ? 'not-allowed' : 'pointer',
          }}
        >
          <Play size={15} /> {isRunning ? 'Running Live Checks...' : 'Run Full System Scan'}
        </button>
      </div>

      {/* Diagnostic Checks Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14 }}>
        {checks.map((c) => (
          <div
            key={c.id}
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              padding: '18px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {c.category}
                </div>
                <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
                  {c.name}
                </div>
              </div>
              {renderBadge(c.status)}
            </div>

            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {c.details || 'Click "Run Full System Scan" to inspect live status.'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
              {typeof c.latency === 'number' ? (
                <span style={{ fontSize: '11.5px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                  Latency: {c.latency}ms
                </span>
              ) : (
                <span />
              )}
              {c.status === 'failed' && c.remediation && (
                <button
                  type="button"
                  onClick={() => handleFix(c.remediation!.actionId)}
                  disabled={!!activeFix}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: '9999px',
                    background: 'var(--error-glow)',
                    border: '1px solid var(--error)',
                    color: 'var(--error)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Wrench size={12} /> {c.remediation.label}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Live Execution Log */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          padding: '18px 20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: 'var(--text-primary)', fontWeight: 600, fontSize: '14px' }}>
          <Terminal size={15} color="var(--primary)" /> Live Diagnostic Output
        </div>
        <div
          ref={logRef}
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '14px',
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            color: 'var(--text-secondary)',
            maxHeight: 220,
            overflowY: 'auto',
            lineHeight: 1.65,
          }}
        >
          {logs.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      </div>

      {/* Neon-style Admin Database Explorer */}
      <div style={{ marginTop: 28, background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 16, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)' }}>
              Database Explorer (Live DBMS)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
              Inspect live SQLite / PostgreSQL tables without SSHing into EC2.
            </p>
          </div>
          <button
            type="button"
            onClick={loadDbTables}
            disabled={loadingDb}
            className="btn-cyber"
            style={{ fontSize: '12px', padding: '8px 16px' }}
          >
            {loadingDb ? 'Loading...' : dbTables.length ? 'Refresh Tables' : 'Load Database Tables'}
          </button>
        </div>

        {dbTables.length > 0 && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              {dbTables.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => setSelectedTable(t.name)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '9999px',
                    fontSize: '12px',
                    fontFamily: 'var(--font-mono)',
                    cursor: 'pointer',
                    border: selectedTable === t.name ? '1px solid #00e1ff' : '1px solid var(--border-color)',
                    background: selectedTable === t.name ? 'rgba(0, 225, 255, 0.14)' : 'var(--bg-elevated)',
                    color: selectedTable === t.name ? '#00e1ff' : 'var(--text-secondary)',
                  }}
                >
                  {t.name} ({t.count})
                </button>
              ))}
            </div>

            {(() => {
              const active = dbTables.find((t) => t.name === selectedTable);
              if (!active) return null;
              return (
                <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: 10 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px', fontFamily: 'var(--font-mono)' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>
                        {active.columns.map((col) => (
                          <th key={col} style={{ padding: '10px 12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {active.rows.length === 0 ? (
                        <tr>
                          <td colSpan={Math.max(1, active.columns.length)} style={{ padding: 16, textAlign: 'center', color: 'var(--text-muted)' }}>
                            No rows in {active.name}.
                          </td>
                        </tr>
                      ) : (
                        active.rows.map((row, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                            {active.columns.map((col) => (
                              <td key={col} style={{ padding: '8px 12px', color: 'var(--text-primary)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {row[col] ?? '—'}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </>
        )}
      </div>
    </div>
  );
}
