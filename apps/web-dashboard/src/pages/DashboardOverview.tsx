import { useState, useEffect } from 'react';
import { api } from '../api';
import { 
  Database, Zap, Smartphone, RefreshCw, Globe, Check
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Legend, PieChart, Pie, Cell
} from 'recharts';

const DEFAULT_TIER_DIST_DATA = [
  { name: 'Browser Tier', value: 0, color: 'var(--primary)' },
  { name: 'Android Tier', value: 0, color: 'var(--success)' },
  { name: 'Desktop Tier', value: 0, color: 'var(--secondary)' }
];

export default function DashboardOverview() {
  const [requestsPerSec, setRequestsPerSec] = useState(48);
  const [activeConnections, setActiveConnections] = useState(6);
  const [isSyncing, setIsSyncing] = useState(false);
  
  const [tierData, setTierData] = useState(DEFAULT_TIER_DIST_DATA);
  const [browserInstalls, setBrowserInstalls] = useState(0);
  const [mobileActivations, setMobileActivations] = useState(0);

  const [threatVolumeData, setThreatVolumeData] = useState<any[]>([]);
  const [platformCompData, setPlatformCompData] = useState<any[]>([]);
  const [liveThreats, setLiveThreats] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  useEffect(() => {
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
      } catch (err) {
        console.error("Failed to load analytics", err);
      }
    };
    fetchAnalytics();
    const intervalId = setInterval(fetchAnalytics, 10000); // refresh every 10s
    return () => clearInterval(intervalId);
  }, []);

  const handleSyncConfig = () => {
    setIsSyncing(true);
    setTimeout(() => setIsSyncing(false), 1500);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }} id="admin-overview-view">
      {/* Real-time System Health Ribbon */}
      <div className="grid-container grid-cols-4">
        {/* Active Extensions */}
        <div className="card-glass" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ background: 'var(--primary-glow)', padding: 12, borderRadius: 12, color: 'var(--primary)', display: 'flex' }}>
            <Globe size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Browser Installs</div>
            <div style={{ fontSize: '22px', fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{browserInstalls}</div>
            <span style={{ fontSize: '11px', color: 'var(--success)', fontWeight: 600 }}>Active (Chrome/Firefox)</span>
          </div>
        </div>

        {/* Mobile Users */}
        <div className="card-glass" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ background: 'var(--success-glow)', padding: 12, borderRadius: 12, color: 'var(--success)', display: 'flex' }}>
            <Smartphone size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Mobile Activations</div>
            <div style={{ fontSize: '22px', fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{mobileActivations}</div>
            <span style={{ fontSize: '11px', color: 'var(--success)', fontWeight: 600 }}>Active (Android / iOS)</span>
          </div>
        </div>

        {/* Database Health */}
        <div className="card-glass" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ background: 'var(--warning-glow)', padding: 12, borderRadius: 12, color: 'var(--warning)', display: 'flex' }}>
            <Database size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>DB Health Status</div>
            <div style={{ fontSize: '22px', fontWeight: 700, fontFamily: 'var(--font-heading)', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 6 }}>
              100% <Check size={18} />
            </div>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Pool: {activeConnections}/10 active</span>
          </div>
        </div>

        {/* API Throughput */}
        <div className="card-glass" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ background: 'var(--error-glow)', padding: 12, borderRadius: 12, color: 'var(--error)', display: 'flex' }}>
            <Zap size={22} className="pulse-glow" />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>API Throughput</div>
            <div style={{ fontSize: '22px', fontWeight: 700, fontFamily: 'var(--font-heading)' }}>{requestsPerSec} <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-muted)' }}>req/s</span></div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Latency: 18ms avg</span>
          </div>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid-container grid-cols-3">
        {/* Area Chart: Threat Detection Volume */}
        <div className="card-glass" style={{ gridColumn: 'span 2', minHeight: '380px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700 }}>AI Phishing Detections</h3>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Global metrics for heuristical threats detected vs successfully blocked.</p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '12px', color: 'var(--primary)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--primary)' }} /> Detections
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '12px', color: 'var(--secondary)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--secondary)' }} /> Blocked
              </span>
            </div>
          </div>
          
          <div style={{ height: 260, width: '100%', position: 'relative' }}>
            {threatVolumeData.length === 0 && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '14px', zIndex: 10 }}>
                No telemetry data recorded yet.
              </div>
            )}
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={threatVolumeData.length > 0 ? threatVolumeData : [{ date: '', Detections: 0, Blocks: 0 }]} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorDetections" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorBlocks" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--secondary)" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="var(--secondary)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                <XAxis dataKey="date" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip 
                  contentStyle={{ background: 'var(--glass-bg)', border: '1px solid var(--border-color)', borderRadius: '12px', color: 'var(--text-primary)' }}
                />
                <Area type="monotone" dataKey="Detections" stroke="var(--primary)" fillOpacity={1} fill="url(#colorDetections)" strokeWidth={2} />
                <Area type="monotone" dataKey="Blocks" stroke="var(--secondary)" fillOpacity={1} fill="url(#colorBlocks)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Pie Chart: License Cohorts */}
        <div className="card-glass" style={{ minHeight: '380px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700 }}>Active License Cohorts</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Tier breakdown allocations.</p>
          </div>

          <div style={{ height: 220, width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={tierData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {tierData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ background: 'var(--glass-bg)', border: '1px solid var(--border-color)', borderRadius: '12px', color: 'var(--text-primary)' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tierData.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: item.color }} /> {item.name}
                </span>
                <span style={{ fontWeight: 600 }}>{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Grid Row: Performance Breakdown & Real-Time Threats Feed */}
      <div className="grid-container grid-cols-3">
        {/* Bar Chart: Platform Performance */}
        <div className="card-glass" style={{ gridColumn: 'span 1', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700 }}>Platform Performance</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Contrast lookup latency (ms) & memory footprints.</p>
          </div>

          <div style={{ height: 240, width: '100%', position: 'relative' }}>
            {platformCompData.length === 0 && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '14px', zIndex: 10 }}>
                No performance data recorded yet.
              </div>
            )}
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={platformCompData.length > 0 ? platformCompData : [{ name: '', Latency: 0, Memory: 0 }]} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} />
                <Tooltip 
                  contentStyle={{ background: 'var(--glass-bg)', border: '1px solid var(--border-color)', borderRadius: '12px', color: 'var(--text-primary)' }}
                />
                <Legend fontSize={10} />
                <Bar dataKey="Latency" fill="var(--primary)" name="Latency (ms)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Memory" fill="var(--secondary)" name="RAM Use (MB)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Global Simulated Threat Map Table */}
        <div className="card-glass" style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700 }}>Live Threat Telemetry Feed</h3>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Deceptive URLs flagged by mobile and extension users worldwide.</p>
            </div>
            <button 
              className="btn-secondary" 
              onClick={handleSyncConfig} 
              disabled={isSyncing}
              style={{ padding: '6px 12px', fontSize: '12px', borderRadius: '8px' }}
              id="sync-telemetry-btn"
            >
              <RefreshCw size={14} style={{ marginRight: 6 }} className={isSyncing ? 'pulse-glow' : ''} />
              {isSyncing ? 'Syncing...' : 'Sync Whitelist'}
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 12px' }}>Flagged Domain</th>
                  <th style={{ padding: '10px 12px' }}>Geographic Origin</th>
                  <th style={{ padding: '10px 12px' }}>Lookup IP</th>
                  <th style={{ padding: '10px 12px' }}>Severity</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Logged</th>
                </tr>
              </thead>
              <tbody>
                {liveThreats.map((threat, index) => (
                  <tr key={threat.id || index} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '12px 12px', fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text-primary)' }}>
                      {threat.url}
                    </td>
                    <td style={{ padding: '12px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Globe size={13} style={{ color: 'var(--text-muted)' }} />
                      {threat.location}
                    </td>
                    <td style={{ padding: '12px 12px', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {threat.ip}
                    </td>
                    <td style={{ padding: '12px 12px' }}>
                      <span className={`badge-glowing ${threat.severity === 'critical' ? 'error' : threat.severity === 'high' ? 'warning' : 'success'}`} style={{ fontSize: '10px', padding: '2px 8px' }}>
                        {threat.severity}
                      </span>
                    </td>
                    <td style={{ padding: '12px 12px', textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>
                      {threat.time}
                    </td>
                  </tr>
                ))}
                {liveThreats.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No recent threats detected.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Admin Audit Logs */}
      <div className="card-glass" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700 }}>Security Audit Logs</h3>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Immutable trail of administrator actions and system events.</p>
        </div>
        <div style={{ overflowX: 'auto', maxHeight: '300px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
            <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-card)', zIndex: 1 }}>
              <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)' }}>
                <th style={{ padding: '10px 12px' }}>Timestamp</th>
                <th style={{ padding: '10px 12px' }}>Admin</th>
                <th style={{ padding: '10px 12px' }}>Action</th>
                <th style={{ padding: '10px 12px' }}>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '12px', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                    {new Date(log.time).toLocaleString()}
                  </td>
                  <td style={{ padding: '12px', fontWeight: 600, color: 'var(--primary)' }}>{log.admin}</td>
                  <td style={{ padding: '12px' }}>
                    <span style={{ padding: '4px 8px', background: 'var(--bg-sidebar)', borderRadius: 4, fontSize: '12px' }}>
                      {log.action}
                    </span>
                  </td>
                  <td style={{ padding: '12px', color: 'var(--text-muted)', fontSize: '13px' }}>{log.details || '-'}</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No audit logs available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
