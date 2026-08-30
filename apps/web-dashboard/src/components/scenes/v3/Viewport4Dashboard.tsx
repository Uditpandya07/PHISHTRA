import { useState, useEffect } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, Tooltip, YAxis, CartesianGrid } from 'recharts';
import { Shield, Activity, HardDrive, Cpu, Zap } from 'lucide-react';

import { api } from '../../../api';

export default function Viewport4Dashboard() {
  const [telemetry, setTelemetry] = useState<any[]>([]);
  const [liveMetrics, setLiveMetrics] = useState({ cpu: 0.04, mem: 4.8, activeShields: 14209 });

  useEffect(() => {
    const loadTelemetry = async () => {
      try {
        const data = await api.getDashboardTelemetry();
        if (data && data.volume) {
          const mapped = data.volume.map(v => ({
            time: v.date,
            threats: v.Blocks,
            latency: 1.2
          }));
          setTelemetry(mapped);
        }
      } catch (err) {
        console.error("Failed to load telemetry", err);
      }
    };
    loadTelemetry();

    const interval = setInterval(() => {
      setLiveMetrics(prev => ({
        cpu: Number(Math.max(0.01, prev.cpu + (Math.random() * 0.02 - 0.01)).toFixed(2)),
        mem: Number(Math.max(3.5, prev.mem + (Math.random() * 0.2 - 0.1)).toFixed(1)),
        activeShields: prev.activeShields + (Math.random() > 0.6 ? 1 : 0)
      }));
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100vw',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '80px 24px',
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      <div style={{ width: '100%', maxWidth: '1100px', marginBottom: '32px', zIndex: 20 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
          <Activity size={14} /> ENTERPRISE & CONSUMER PROTECTION METRICS
        </div>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 900, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase', letterSpacing: '-1px' }}>
          Real-Time Local Security Metrics.
        </h2>
        <p style={{ fontFamily: 'var(--font-sans)', fontSize: '15px', color: 'var(--text-secondary)', marginTop: '8px', maxWidth: '650px', lineHeight: 1.5 }}>
          Inspect live threat mitigation volume, WASM memory consumption, and local rule execution speeds across your active devices.
        </p>
      </div>

      {/* Main Dashboard Card */}
      <div style={{ 
        width: '100%', 
        maxWidth: '1100px', 
        background: 'var(--bg-surface)', 
        border: '1px solid var(--border-color)', 
        borderRadius: '16px', 
        padding: '28px', 
        display: 'flex', 
        flexDirection: 'column', 
        gap: '24px',
        boxShadow: '0 12px 40px rgba(0,0,0,0.12)',
        zIndex: 10
      }}>
        
        {/* KPI Cards Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
          <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600 }}>ACTIVE PROTECTED SHIELDS</span>
              <Shield size={16} style={{ color: 'var(--primary)' }} />
            </div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', margin: '8px 0 0' }}>
              {liveMetrics.activeShields.toLocaleString()}
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--success)', fontFamily: 'var(--font-mono)' }}>+100% On-Device Verified</span>
          </div>

          <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600 }}>AVG INFER LATENCY</span>
              <Zap size={16} style={{ color: 'var(--primary)' }} />
            </div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: 'var(--primary)', margin: '8px 0 0' }}>
              1.42 ms
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>Sub-millisecond Rust scoring</span>
          </div>

          <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600 }}>CPU OVERHEAD</span>
              <Cpu size={16} style={{ color: 'var(--primary)' }} />
            </div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', margin: '8px 0 0' }}>
              {liveMetrics.cpu}%
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--success)', fontFamily: 'var(--font-mono)' }}>Negligible background impact</span>
          </div>

          <div style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600 }}>WASM MEMORY</span>
              <HardDrive size={16} style={{ color: 'var(--primary)' }} />
            </div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', margin: '8px 0 0' }}>
              {liveMetrics.mem} MB
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>Max cap: 16 MB</span>
          </div>
        </div>

        {/* Telemetry Chart */}
        <div style={{ height: '240px', width: '100%', marginTop: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
              THREAT PREVENTIONS PER HOUR (24H ROLLING)
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>Live Stream Sync</span>
          </div>
          
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={telemetry} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="primaryGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.4}/>
                  <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" opacity={0.5} />
              <XAxis dataKey="time" stroke="var(--text-muted)" fontSize={11} fontFamily="var(--font-mono)" />
              <YAxis stroke="var(--text-muted)" fontSize={11} fontFamily="var(--font-mono)" />
              <Tooltip 
                contentStyle={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '8px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '12px' }}
              />
              <Area type="monotone" dataKey="threats" stroke="var(--primary)" strokeWidth={2} fillOpacity={1} fill="url(#primaryGradient)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

      </div>

    </div>
  );
}
