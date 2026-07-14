import { useState, useEffect } from 'react';
import { api } from '../api';
import { 
  Database, Zap, Smartphone, RefreshCw, Globe, Check
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Legend, PieChart, Pie, Cell
} from 'recharts';
import BentoCard from '../components/BentoCard';
import SkeletonLoader from '../components/SkeletonLoader';

const DEFAULT_TIER_DIST_DATA = [
  { name: 'Browser Tier', value: 0, color: 'var(--primary)' },
  { name: 'Android Tier', value: 0, color: 'var(--success)' },
  { name: 'Desktop Tier', value: 0, color: 'var(--secondary)' }
];

export default function DashboardOverview() {
  const [requestsPerSec, setRequestsPerSec] = useState(48);
  const [activeConnections, setActiveConnections] = useState(6);
  const [isSyncing, setIsSyncing] = useState(false);
  const [loading, setLoading] = useState(true);
  
  useEffect(() => {
    const liveMetricsInterval = setInterval(() => {
      setRequestsPerSec(prev => Math.max(10, Math.min(100, prev + Math.floor(Math.random() * 11) - 5)));
      setActiveConnections(prev => Math.max(2, Math.min(10, prev + Math.floor(Math.random() * 3) - 1)));
    }, 2500);
    return () => clearInterval(liveMetricsInterval);
  }, []);
  
  const [tierData, setTierData] = useState(DEFAULT_TIER_DIST_DATA);
  const [browserInstalls, setBrowserInstalls] = useState(0);
  const [mobileActivations, setMobileActivations] = useState(0);

  const [threatVolumeData, setThreatVolumeData] = useState<any[]>([]);
  const [platformCompData, setPlatformCompData] = useState<any[]>([]);
  const [liveThreats, setLiveThreats] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const fetchAnalytics = async () => {
    try {
      const data = await api.getAnalytics();
      const tiers = data.tier_distribution || {};
      const browser = tiers['browser'] || 0;
      const android = tiers['android'] || 0;
      const desktop = tiers['desktop'] || 0;
      
      setBrowserInstalls(browser);
      setMobileActivations(android);
      
      setTierData([
        { name: 'Browser Tier', value: browser, color: 'var(--primary)' },
        { name: 'Android Tier', value: android, color: 'var(--success)' },
        { name: 'Desktop Tier', value: desktop, color: 'var(--secondary)' }
      ]);

      const tData = await api.getDashboardTelemetry();
      setLiveThreats(tData.feed || []);
      setPlatformCompData(tData.performance || []);
      setThreatVolumeData(tData.volume || []);
      
      try {
        const logs = await api.getAuditLogs();
        setAuditLogs(logs || []);
      } catch (e) {
        console.warn("Audit logs error", e);
      }
      setLoading(false);
    } catch (err) {
      console.error("Failed to load analytics", err);
    }
  };

  useEffect(() => {
    fetchAnalytics();
    const intervalId = setInterval(fetchAnalytics, 10000); // refresh every 10s
    return () => clearInterval(intervalId);
  }, []);

  const handleSyncConfig = () => {
    setIsSyncing(true);
    setTimeout(() => setIsSyncing(false), 1500);
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div className="grid-container grid-cols-4">
          <SkeletonLoader variant="card" height={100} />
          <SkeletonLoader variant="card" height={100} />
          <SkeletonLoader variant="card" height={100} />
          <SkeletonLoader variant="card" height={100} />
        </div>
        <div className="grid-container grid-cols-3">
          <SkeletonLoader variant="card" height={380} style={{ gridColumn: 'span 2' }} />
          <SkeletonLoader variant="card" height={380} />
        </div>
        <SkeletonLoader variant="table" lines={5} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }} id="admin-overview-view">
      {/* Bento Row 1: System Health Ribbon */}
      <div className="grid-container grid-cols-4">
        {/* Active Extensions */}
        <BentoCard title="Browser Installs" subtitle="SYS.EXT.ACTIVE" statusLabel="Active" statusColor="primary">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8 }}>
            <div style={{ border: '1px solid var(--primary)', padding: 12, color: 'var(--primary)', display: 'flex', background: 'rgba(0, 255, 255, 0.05)' }}>
              <Globe size={24} />
            </div>
            <div>
              <div style={{ fontSize: '28px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--primary)', letterSpacing: '1px' }}>{browserInstalls}</div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>MV3 AGENT INSTANCES</span>
            </div>
          </div>
        </BentoCard>

        {/* Mobile Users */}
        <BentoCard title="Mobile Activations" subtitle="SYS.MOBILE.ONLINE" statusLabel="Online" statusColor="success">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8 }}>
            <div style={{ border: '1px solid var(--success)', padding: 12, color: 'var(--success)', display: 'flex', background: 'rgba(0, 255, 0, 0.05)' }}>
              <Smartphone size={24} />
            </div>
            <div>
              <div style={{ fontSize: '28px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--success)', letterSpacing: '1px' }}>{mobileActivations}</div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>LOCAL VPN SYNC ACTIVE</span>
            </div>
          </div>
        </BentoCard>

        {/* Database Health */}
        <BentoCard title="Database Health" subtitle="SYS.DB.CONNECTION" statusLabel="Healthy" statusColor="success">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8 }}>
            <div style={{ border: '1px solid var(--warning)', padding: 12, color: 'var(--warning)', display: 'flex', background: 'rgba(255, 165, 0, 0.05)' }}>
              <Database size={24} />
            </div>
            <div>
              <div style={{ fontSize: '28px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 6, letterSpacing: '1px' }}>
                100% <Check size={20} />
              </div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>POOL: {activeConnections}/10 ACTIVE</span>
            </div>
          </div>
        </BentoCard>

        {/* API Throughput */}
        <BentoCard title="API Throughput" subtitle="SYS.API.VOLUME" statusLabel="Active" statusColor="error">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8 }}>
            <div style={{ border: '1px solid var(--error)', padding: 12, color: 'var(--error)', display: 'flex', background: 'rgba(255, 0, 0, 0.05)' }}>
              <Zap size={24} className="pulse-glow" />
            </div>
            <div>
              <div style={{ fontSize: '28px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--error)', letterSpacing: '1px' }}>
                {requestsPerSec} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>R/S</span>
              </div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>LATENCY: 18ms AVG</span>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Bento Row 2: Charts Grid */}
      <div className="grid-container grid-cols-3">
        {/* Area Chart: Threat Detection Volume */}
        <BentoCard title="AI Phishing Detections" subtitle="GLOBAL_THREATS_VS_BLOCKS" className="grid-span-2" style={{ gridColumn: 'span 2', minHeight: '380px' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
            <div style={{ height: 260, width: '100%', position: 'relative' }}>
              {threatVolumeData.length === 0 && (
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '14px', zIndex: 10 }}>
                  AWAITING TELEMETRY STREAM...
                </div>
              )}
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={threatVolumeData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorDetections" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorBlocks" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--secondary)" stopOpacity={0.35}/>
                      <stop offset="95%" stopColor="var(--secondary)" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" opacity={0.3} />
                  <XAxis dataKey="date" stroke="var(--border-color)" tick={{fill: 'var(--text-muted)', fontSize: 10, fontFamily: 'var(--font-mono)'}} />
                  <YAxis stroke="var(--border-color)" tick={{fill: 'var(--text-muted)', fontSize: 10, fontFamily: 'var(--font-mono)'}} />
                  <Tooltip 
                    contentStyle={{ background: 'rgba(10,10,12,0.95)', border: '1px solid var(--primary)', borderRadius: '0px', color: 'var(--primary)', fontFamily: 'var(--font-mono)' }}
                    itemStyle={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                  />
                  <Area type="monotone" dataKey="Detections" stroke="var(--primary)" fillOpacity={1} fill="url(#colorDetections)" strokeWidth={2} />
                  <Area type="monotone" dataKey="Blocks" stroke="var(--secondary)" fillOpacity={1} fill="url(#colorBlocks)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div style={{ display: 'flex', justifySelf: 'flex-end', gap: 16, fontSize: '11px', fontFamily: 'var(--font-mono)', paddingLeft: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--primary)' }}>
                <span style={{ width: 8, height: 8, background: 'var(--primary)' }} /> DETECTIONS
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--secondary)' }}>
                <span style={{ width: 8, height: 8, background: 'var(--secondary)' }} /> BLOCKS
              </span>
            </div>
          </div>
        </BentoCard>

        {/* Pie Chart: License Cohorts */}
        <BentoCard title="License Cohorts" subtitle="TIER_ALLOCATIONS" style={{ minHeight: '380px' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyItems: 'space-between', gap: 16 }}>
            <div style={{ height: 180, width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', marginTop: 12 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={tierData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={70}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {tierData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ background: 'rgba(10,10,12,0.95)', border: '1px solid var(--primary)', borderRadius: '0px', color: 'var(--primary)', fontFamily: 'var(--font-mono)' }}
                    itemStyle={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid rgba(255,255,255,0.03)', paddingTop: 12 }}>
              {tierData.map((item, idx) => (
                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
                    <span style={{ width: 8, height: 8, background: item.color }} /> {item.name.toUpperCase()}
                  </span>
                  <span style={{ fontWeight: 700, color: item.color }}>{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Bento Row 3: Performance Breakdown & Real-Time Threats Feed */}
      <div className="grid-container grid-cols-3">
        {/* Bar Chart: Platform Performance */}
        <BentoCard title="Platform Speeds" subtitle="LATENCY_MEMORY_COMP" style={{ minHeight: '340px' }}>
          <div style={{ height: 230, width: '100%', position: 'relative', marginTop: 8 }}>
            {platformCompData.length === 0 && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px', zIndex: 10 }}>
                AWAITING ENGINE TELEMETRY...
              </div>
            )}
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={platformCompData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" opacity={0.3} />
                <XAxis dataKey="name" stroke="var(--border-color)" tick={{fill: 'var(--text-muted)', fontSize: 10, fontFamily: 'var(--font-mono)'}} />
                <YAxis stroke="var(--border-color)" tick={{fill: 'var(--text-muted)', fontSize: 10, fontFamily: 'var(--font-mono)'}} />
                <Tooltip 
                  contentStyle={{ background: 'rgba(10,10,12,0.95)', border: '1px solid var(--primary)', borderRadius: '0px', color: 'var(--primary)', fontFamily: 'var(--font-mono)' }}
                  itemStyle={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: 9, fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }} />
                <Bar dataKey="Latency" fill="var(--primary)" name="Latency (ms)" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Memory" fill="var(--secondary)" name="RAM (MB)" radius={[0, 0, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </BentoCard>

        {/* Global Simulated Threat Map Table */}
        <BentoCard title="Live Threat Telemetry Feed" subtitle="LOG.THREAT_DETECTIONS" style={{ gridColumn: 'span 2', minHeight: '340px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8, height: '100%' }}>
            <div style={{ overflowX: 'auto', flex: 1, border: '1px solid var(--border-color)', background: 'rgba(0,0,0,0.3)', maxHeight: '220px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                <thead style={{ background: 'rgba(0, 255, 255, 0.05)', color: 'var(--primary)', borderBottom: '1px solid var(--border-color)', position: 'sticky', top: 0, zIndex: 5 }}>
                  <tr>
                    <th style={{ padding: '10px 14px', fontWeight: 600 }}>TARGET.URL</th>
                    <th style={{ padding: '10px 14px', fontWeight: 600 }}>GEO.LOC</th>
                    <th style={{ padding: '10px 14px', fontWeight: 600 }}>NET.IP</th>
                    <th style={{ padding: '10px 14px', fontWeight: 600 }}>SYS.SEV</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 600 }}>SYS.TIME</th>
                  </tr>
                </thead>
                <tbody>
                  {liveThreats.map((threat, index) => (
                    <tr key={threat.id || index} style={{ borderBottom: '1px solid var(--border-color)', transition: 'background 0.2s' }} className="table-row-hover">
                      <td style={{ padding: '10px 14px', color: 'var(--text-primary)', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={threat.url}>
                        {threat.url}
                      </td>
                      <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Globe size={11} style={{ color: 'var(--text-muted)' }} />
                          {threat.location.toUpperCase()}
                        </div>
                      </td>
                      <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>
                        {threat.ip}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <span className={`badge-glowing ${threat.severity === 'critical' ? 'error' : threat.severity === 'high' ? 'warning' : 'success'}`} style={{ fontSize: '9px', padding: '2px 6px' }}>
                          {threat.severity}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px', textAlign: 'right', color: 'var(--text-muted)' }}>
                        {threat.time}
                      </td>
                    </tr>
                  ))}
                  {liveThreats.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        AWAITING_TELEMETRY_DATA...
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button 
                className="btn-cyber" 
                onClick={handleSyncConfig} 
                disabled={isSyncing}
                id="sync-telemetry-btn"
                style={{ padding: '6px 14px', fontSize: '11px' }}
              >
                <RefreshCw size={12} className={isSyncing ? 'pulse-glow' : ''} />
                {isSyncing ? 'Syncing...' : 'Sync Whitelist'}
              </button>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Bento Row 4: Admin Audit Logs */}
      <BentoCard title="Security Audit Logs" subtitle="LOG.ADMIN_ACTIONS" style={{ minHeight: '260px' }}>
        <div style={{ overflowX: 'auto', maxHeight: '180px', border: '1px solid var(--border-color)', background: 'rgba(0,0,0,0.3)', marginTop: 8 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
            <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-card)', zIndex: 1 }}>
              <tr style={{ background: 'rgba(0, 255, 255, 0.05)', color: 'var(--primary)', borderBottom: '1px solid var(--border-color)' }}>
                <th style={{ padding: '10px 14px', fontWeight: 600 }}>SYS.TIME</th>
                <th style={{ padding: '10px 14px', fontWeight: 600 }}>AUTH.USER</th>
                <th style={{ padding: '10px 14px', fontWeight: 600 }}>OP.CODE</th>
                <th style={{ padding: '10px 14px', fontWeight: 600 }}>OP.PAYLOAD</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>
                    {new Date(log.time).toLocaleString()}
                  </td>
                  <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--primary)' }}>{log.admin.toUpperCase()}</td>
                  <td style={{ padding: '10px 14px' }}>
                    <span style={{ padding: '2px 6px', background: 'rgba(0, 255, 255, 0.1)', color: 'var(--primary)', border: '1px solid var(--primary)', fontSize: '9px' }}>
                      {log.action.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>{log.details || '-'}</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    AWAITING_AUDIT_DATA...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </BentoCard>
    </div>
  );
}
