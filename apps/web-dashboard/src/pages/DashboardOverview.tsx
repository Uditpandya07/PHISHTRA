import { useState, useEffect } from 'react';
import { api } from '../api';
import { Database, Smartphone, Globe, Users, KeyRound, PauseCircle, MessageSquareWarning, Check } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import SkeletonLoader from '../components/SkeletonLoader';

const MOCK_VOLUME_SERIES = [
  { date: 'Day -6', Detections: 14, Blocks: 11 },
  { date: 'Day -5', Detections: 22, Blocks: 19 },
  { date: 'Day -4', Detections: 18, Blocks: 15 },
  { date: 'Day -3', Detections: 31, Blocks: 27 },
  { date: 'Day -2', Detections: 26, Blocks: 22 },
  { date: 'Day -1', Detections: 38, Blocks: 34 },
  { date: 'Today', Detections: 29, Blocks: 25 },
];

export default function DashboardOverview() {
  const [dbHealthy, setDbHealthy] = useState(false);
  const [loading, setLoading] = useState(true);

  const [browserInstalls, setBrowserInstalls] = useState(0);
  const [mobileActivations, setMobileActivations] = useState(0);
  const [threatVolumeData, setThreatVolumeData] = useState<any[]>([]);
  const [isMockTelemetry, setIsMockTelemetry] = useState(true);
  const [summary, setSummary] = useState({
    total_users: 0,
    total_licenses: 0,
    active_licenses: 0,
    paused_licenses: 0,
    open_tickets: 0,
    trial_claims: 0,
  });

  const fetchAnalytics = async () => {
    try {
      const data = await api.getAnalytics();
      const tiers = data.tier_distribution || {};
      setBrowserInstalls(tiers['browser'] || 0);
      setMobileActivations(tiers['android'] || 0);

      const tData = await api.getDashboardTelemetry();
      if (tData.summary) {
        setSummary(tData.summary);
      }
      const mockFlag = tData.is_mock_telemetry ?? ((tData.volume || []).length === 0);
      setIsMockTelemetry(mockFlag);
      setThreatVolumeData(mockFlag ? MOCK_VOLUME_SERIES : (tData.volume || []));
      setDbHealthy(true);
    } catch (err) {
      console.error('Failed to load analytics', err);
      setDbHealthy(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
    const intervalId = setInterval(fetchAnalytics, 15000);
    return () => clearInterval(intervalId);
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '24px' }}>
        <SkeletonLoader variant="card" height={140} />
        <SkeletonLoader variant="card" height={360} />
      </div>
    );
  }

  const realStats = [
    { label: 'Registered Users', value: summary.total_users, icon: Users, color: 'var(--primary)' },
    { label: 'Active Licenses', value: summary.active_licenses, icon: KeyRound, color: 'var(--success)' },
    { label: 'Paused Subscriptions', value: summary.paused_licenses, icon: PauseCircle, color: 'var(--warning)' },
    { label: '7-Day Trial Claims', value: summary.trial_claims, icon: Globe, color: 'var(--primary)' },
    { label: 'Open Support Tickets', value: summary.open_tickets, icon: MessageSquareWarning, color: 'var(--error)' },
    { label: 'Mobile Licenses', value: mobileActivations, icon: Smartphone, color: 'var(--secondary)' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1320, margin: '0 auto', paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            ADMIN TELEMETRY &amp; LICENSING OVERVIEW
          </span>
          <h1 style={{ margin: '6px 0 0', fontSize: '32px', fontWeight: 700, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)' }}>
            Command Overview
          </h1>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 14px',
            borderRadius: '9999px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            fontSize: '12.5px',
            color: 'var(--text-primary)',
          }}
        >
          <Database size={14} color={dbHealthy ? 'var(--success)' : 'var(--error)'} />
          <span>SQLite Core:</span>
          <strong style={{ color: dbHealthy ? 'var(--success)' : 'var(--error)' }}>
            {dbHealthy ? 'Connected (Live)' : 'Offline'}
          </strong>
        </div>
      </div>

      {/* Real Database KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 14 }}>
        {realStats.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500 }}>{item.label}</span>
                <Icon size={16} color={item.color} />
              </div>
              <div style={{ fontSize: '28px', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                {item.value}
              </div>
              <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Check size={11} /> Live DB Count
              </span>
            </div>
          );
        })}
      </div>

      {/* Threat Volume Chart + Browser Distribution */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 20 }}>
        <div
          style={{
            gridColumn: 'span 8',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: '18px',
            padding: '22px',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Detection &amp; Block Volume {isMockTelemetry ? '(mock)' : ''}
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {isMockTelemetry
                  ? 'Simulated chart (mock) — Phishtra enforces zero URL telemetry, so client browsing detections remain on-device.'
                  : 'Aggregated anonymous local node telemetry events.'}
              </p>
            </div>
            {isMockTelemetry && (
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  padding: '4px 10px',
                  borderRadius: '9999px',
                  background: 'var(--warning-glow)',
                  color: 'var(--warning)',
                  border: '1px solid var(--warning)',
                }}
              >
                SIMULATED (MOCK)
              </span>
            )}
          </div>

          <div style={{ width: '100%', height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={threatVolumeData}>
                <defs>
                  <linearGradient id="detGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0284c7" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0284c7" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="blkGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                <XAxis dataKey="date" stroke="var(--text-muted)" fontSize={12} />
                <YAxis stroke="var(--text-muted)" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-primary)',
                    borderRadius: '10px',
                  }}
                />
                <Area type="monotone" dataKey="Detections" stroke="#0284c7" fillOpacity={1} fill="url(#detGrad)" />
                <Area type="monotone" dataKey="Blocks" stroke="#059669" fillOpacity={1} fill="url(#blkGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div
          style={{
            gridColumn: 'span 4',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: '18px',
            padding: '22px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
              License Tier Breakdown
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              Live distribution across issued keys
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px', borderRadius: '12px', background: 'var(--bg-elevated)', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Browser Extension</span>
              <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{browserInstalls}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px', borderRadius: '12px', background: 'var(--bg-elevated)', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Android Companion</span>
              <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{mobileActivations}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px', borderRadius: '12px', background: 'var(--bg-elevated)', border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Total Issued Keys</span>
              <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--primary)' }}>{summary.total_licenses}</strong>
            </div>
          </div>

          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Zero-Telemetry Architecture: No user browsing history or scanned URLs ever leave client devices.
          </div>
        </div>
      </div>
    </div>
  );
}
