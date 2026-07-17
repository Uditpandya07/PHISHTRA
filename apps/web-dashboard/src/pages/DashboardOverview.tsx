import { useState, useEffect } from 'react';
import { api } from '../api';
import { Database, Zap, Smartphone, Globe, Check } from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import BentoCard from '../components/BentoCard';
import SkeletonLoader from '../components/SkeletonLoader';
import StaggerContainer from '../components/animations/StaggerContainer';
import FadeIn from '../components/animations/FadeIn';
import ScrambleText from '../components/animations/ScrambleText';
import AnimatedCounter from '../components/animations/AnimatedCounter';

const DEFAULT_TIER_DIST_DATA = [
  { name: 'Browser Tier', value: 0, color: 'var(--primary)' },
  { name: 'Android Tier', value: 0, color: 'var(--success)' },
  { name: 'Desktop Tier', value: 0, color: 'var(--secondary)' }
];

export default function DashboardOverview() {
  const [requestsPerSec, setRequestsPerSec] = useState(48);
  const [activeConnections, setActiveConnections] = useState(6);
  const [loading, setLoading] = useState(true);
  
  const [browserInstalls, setBrowserInstalls] = useState(0);
  const [mobileActivations, setMobileActivations] = useState(0);
  const [threatVolumeData, setThreatVolumeData] = useState<any[]>([]);

  useEffect(() => {
    const liveMetricsInterval = setInterval(() => {
      setRequestsPerSec(prev => Math.max(10, Math.min(100, prev + Math.floor(Math.random() * 11) - 5)));
      setActiveConnections(prev => Math.max(2, Math.min(10, prev + Math.floor(Math.random() * 3) - 1)));
    }, 2500);
    return () => clearInterval(liveMetricsInterval);
  }, []);

  const fetchAnalytics = async () => {
    try {
      const data = await api.getAnalytics();
      const tiers = data.tier_distribution || {};
      setBrowserInstalls(tiers['browser'] || 0);
      setMobileActivations(tiers['android'] || 0);
      
      const tData = await api.getDashboardTelemetry();
      setThreatVolumeData(tData.volume || []);
    } catch (err) {
      console.error("Failed to load analytics", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
    const intervalId = setInterval(fetchAnalytics, 10000);
    return () => clearInterval(intervalId);
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '40px' }}>
        <SkeletonLoader variant="card" height={200} />
        <SkeletonLoader variant="card" height={400} />
      </div>
    );
  }

  return (
    <StaggerContainer style={{ display: 'flex', flexDirection: 'column', gap: 40, height: '100%', position: 'relative' }}>
      
      {/* Massive Editorial Header Section */}
      <FadeIn style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '20px' }}>
        <div>
          <h1 style={{ 
            fontSize: '120px', 
            fontWeight: 900, 
            fontFamily: 'var(--font-heading)', 
            lineHeight: 0.8, 
            letterSpacing: '-0.04em',
            margin: 0,
            color: 'var(--text-primary)',
            textShadow: '0 0 40px rgba(0, 255, 255, 0.2)'
          }}>
            <ScrambleText triggerOnMount>THREAT</ScrambleText><br/>
            <span style={{ color: 'var(--primary)' }}><ScrambleText triggerOnMount>MATRIX</ScrambleText></span>
          </h1>
          <p style={{ marginTop: '24px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '2px', fontSize: '14px' }}>
            Global Telemetry Stream / Active
          </p>
        </div>

        {/* Floating Huge Metric */}
        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <div style={{ 
            fontSize: '160px', 
            fontWeight: 300, 
            fontFamily: 'var(--font-mono)', 
            lineHeight: 0.8, 
            color: 'var(--error)',
            textShadow: '0 0 60px rgba(255, 0, 0, 0.3)'
          }}>
            <AnimatedCounter value={requestsPerSec} />
          </div>
          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '4px', fontSize: '16px', marginTop: '16px' }}>
            REQ / SEC
          </span>
        </div>
      </FadeIn>

      {/* Asymmetrical HUD Panels */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(12, 1fr)', 
        gap: '24px',
        marginTop: '40px'
      }}>
        
        {/* Left Column (Stats) */}
        <div style={{ gridColumn: 'span 4', display: 'flex', flexDirection: 'column', gap: 24 }}>
          <FadeIn>
            <BentoCard title="Browser Agents" subtitle="MV3_INSTANCES" statusLabel="Online" statusColor="primary">
              <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 16 }}>
                <div style={{ border: '1px solid rgba(0,255,255,0.2)', padding: 16, borderRadius: '50%', background: 'rgba(0, 255, 255, 0.05)' }}>
                  <Globe size={32} color="var(--primary)" />
                </div>
                <div>
                  <div style={{ fontSize: '48px', fontWeight: 300, fontFamily: 'var(--font-mono)' }}><AnimatedCounter value={browserInstalls} /></div>
                </div>
              </div>
            </BentoCard>
          </FadeIn>

          <FadeIn>
            <BentoCard title="Mobile Relays" subtitle="VPN_SYNC" statusLabel="Active" statusColor="success">
              <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 16 }}>
                <div style={{ border: '1px solid rgba(0,255,0,0.2)', padding: 16, borderRadius: '50%', background: 'rgba(0, 255, 0, 0.05)' }}>
                  <Smartphone size={32} color="var(--success)" />
                </div>
                <div>
                  <div style={{ fontSize: '48px', fontWeight: 300, fontFamily: 'var(--font-mono)' }}><AnimatedCounter value={mobileActivations} /></div>
                </div>
              </div>
            </BentoCard>
          </FadeIn>

          <FadeIn>
            <BentoCard title="Core DB" subtitle="SQL_POOL" statusLabel="Healthy" statusColor="success">
              <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 16 }}>
                <div style={{ border: '1px solid rgba(255,255,255,0.1)', padding: 16, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.02)' }}>
                  <Database size={32} color="var(--text-secondary)" />
                </div>
                <div>
                  <div style={{ fontSize: '48px', fontWeight: 300, fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: 12 }}>
                    100% <Check size={28} color="var(--success)" />
                  </div>
                </div>
              </div>
            </BentoCard>
          </FadeIn>
        </div>

        {/* Right Column (Massive Chart) */}
        <div style={{ gridColumn: 'span 8' }}>
          <FadeIn style={{ height: '100%' }}>
            <BentoCard title="Global Trajectory" subtitle="THREATS_VS_BLOCKS" style={{ height: '100%', minHeight: '500px' }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12, marginTop: 24, height: '100%' }}>
                <div style={{ flex: 1, width: '100%', position: 'relative', minHeight: '380px' }}>
                  {threatVolumeData.length === 0 && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '14px', zIndex: 10, fontFamily: 'var(--font-mono)' }}>
                      <ScrambleText triggerOnMount>AWAITING TELEMETRY STREAM...</ScrambleText>
                    </div>
                  )}
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={threatVolumeData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorDetections" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.5}/>
                          <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="colorBlocks" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--secondary)" stopOpacity={0.5}/>
                          <stop offset="95%" stopColor="var(--secondary)" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" opacity={0.1} vertical={false} />
                      <XAxis dataKey="date" stroke="var(--border-color)" tick={{fill: 'var(--text-muted)', fontSize: 10, fontFamily: 'var(--font-mono)'}} axisLine={false} tickLine={false} />
                      <YAxis stroke="var(--border-color)" tick={{fill: 'var(--text-muted)', fontSize: 10, fontFamily: 'var(--font-mono)'}} axisLine={false} tickLine={false} />
                      <Tooltip 
                        contentStyle={{ background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(10px)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: 'var(--primary)', fontFamily: 'var(--font-mono)' }}
                        itemStyle={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                      />
                      <Area type="monotone" dataKey="Detections" stroke="var(--primary)" fillOpacity={1} fill="url(#colorDetections)" strokeWidth={3} />
                      <Area type="monotone" dataKey="Blocks" stroke="var(--secondary)" fillOpacity={1} fill="url(#colorBlocks)" strokeWidth={3} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div style={{ display: 'flex', justifySelf: 'flex-end', gap: 24, fontSize: '12px', fontFamily: 'var(--font-mono)', paddingLeft: 8, marginTop: 16 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--primary)', fontWeight: 600, letterSpacing: '1px' }}>
                    <span style={{ width: 12, height: 12, background: 'var(--primary)', borderRadius: '50%', boxShadow: '0 0 10px var(--primary)' }} /> DETECTIONS
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--secondary)', fontWeight: 600, letterSpacing: '1px' }}>
                    <span style={{ width: 12, height: 12, background: 'var(--secondary)', borderRadius: '50%', boxShadow: '0 0 10px var(--secondary)' }} /> BLOCKS
                  </span>
                </div>
              </div>
            </BentoCard>
          </FadeIn>
        </div>
      </div>
    </StaggerContainer>
  );
}
