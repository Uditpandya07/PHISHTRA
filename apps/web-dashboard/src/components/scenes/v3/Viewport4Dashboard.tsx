import { useState, useEffect } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, Tooltip, YAxis, CartesianGrid } from 'recharts';
import { Terminal, Shield, Activity, HardDrive, Cpu } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// Generate more realistic mock telemetry that updates over time
const generateTelemetry = (points = 24) => {
  return Array.from({ length: points }, (_, i) => ({
    time: `${String(i).padStart(2, '0')}:00`,
    threats: Math.floor(Math.random() * 40) + 10,
    latency: Math.floor(Math.random() * 5) + 1,
  }));
};

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.1, delayChildren: 0.1 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 20, scale: 0.95 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 300, damping: 24 } }
};

export default function Viewport4Dashboard() {
  const [scanState, setScanState] = useState<'idle' | 'scanning' | 'success'>('idle');
  const [logs, setLogs] = useState<string[]>([
    '[14:02:11] SYSTEM: Initialized local ONNX model weights v2.4',
    '[14:02:12] SYSTEM: Browser protection extension bound on port 5174',
    '[14:02:12] READY: Listening for input feature vectors...'
  ]);
  
  const [telemetry, setTelemetry] = useState(generateTelemetry());
  const [liveMetrics, setLiveMetrics] = useState({ cpu: 0.04, mem: 12.4, endpoints: 8912 });

  // Simulate live data updates
  useEffect(() => {
    const interval = setInterval(() => {
      // Shift telemetry chart
      setTelemetry(prev => {
        const newPoints = [...prev.slice(1)];
        const lastTime = prev[prev.length - 1].time.split(':')[0];
        const nextHour = (parseInt(lastTime) + 1) % 24;
        newPoints.push({
          time: `${String(nextHour).padStart(2, '0')}:00`,
          threats: Math.floor(Math.random() * 40) + 10,
          latency: Math.floor(Math.random() * 5) + 1,
        });
        return newPoints;
      });

      // Fluctuate metrics slightly
      setLiveMetrics(prev => ({
        cpu: Number(Math.max(0.01, prev.cpu + (Math.random() * 0.02 - 0.01)).toFixed(2)),
        mem: Number(Math.max(8.0, prev.mem + (Math.random() * 0.4 - 0.2)).toFixed(1)),
        endpoints: prev.endpoints + (Math.random() > 0.7 ? 1 : 0)
      }));

    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const runScan = () => {
    setScanState('scanning');
    setLogs(prev => [...prev, `[${new Date().toTimeString().split(' ')[0]}] SCAN: Triggering heuristic verification...`]);

    setTimeout(() => {
      setLogs(prev => [...prev, `[${new Date().toTimeString().split(' ')[0]}] SCAN: Analyzing DOM structures...`, `[${new Date().toTimeString().split(' ')[0]}] SCAN: Model confidence verified 100% SECURE`]);
      setScanState('success');
    }, 2000);
  };

  const reset = () => {
    setScanState('idle');
    setLogs([
      '[14:02:11] SYSTEM: Initialized local ONNX model weights v2.4',
      '[14:02:12] SYSTEM: Browser protection extension bound on port 5174',
      '[14:02:12] READY: Listening for input feature vectors...'
    ]);
  };

  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        borderBottom: '1px solid var(--border-color)'
      }}
    >
      <div style={{ width: '1100px', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '40px', zIndex: 20 }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase' }}>
          See every threat blocked in real-time.
        </h2>
        <p style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
          Monitor your entire network's health and watch Phishtra neutralize attacks as they happen.
        </p>
      </div>

      {/* Simulated App Dashboard Container */}
      <motion.div
        variants={containerVariants}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-100px" }}
        style={{
          width: '1100px',
          height: '640px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '12px',
          overflow: 'hidden',
          display: 'grid',
          gridTemplateColumns: '260px 1fr',
          zIndex: 10,
          boxShadow: '0 20px 40px rgba(0,0,0,0.1)'
        }}
      >
        {/* Left Side: Mock Dashboard Nav */}
        <div style={{ background: 'var(--bg-sidebar)', borderRight: '1px solid var(--border-color)', padding: '32px 24px', display: 'flex', flexDirection: 'column', gap: '40px' }}>

          <motion.div variants={itemVariants} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '14px', height: '14px', background: 'var(--primary)', boxShadow: '0 0 10px var(--primary-glow)' }} className="pulse" />
            <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 900, color: 'var(--text-primary)', fontSize: '16px', letterSpacing: '2px' }}>PHISHTRA // OPS</span>
          </motion.div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
            {[
              { label: 'OVERVIEW', active: true, icon: <Activity size={14} /> },
              { label: 'THREAT_SANDBOX', active: false, icon: <Shield size={14} /> },
              { label: 'LOCAL_LOGS', active: false, icon: <Terminal size={14} /> },
              { label: 'NETWORK_TUNNEL', active: false, icon: <HardDrive size={14} /> },
              { label: 'SETTING_PARAMS', active: false, icon: <Cpu size={14} /> }
            ].map((nav, idx) => (
              <motion.div
                key={idx}
                variants={itemVariants}
                whileHover={{ scale: 1.02, x: 4, backgroundColor: 'var(--primary-glow)', transition: { type: 'spring', stiffness: 400, damping: 20 } }}
                whileTap={{ scale: 0.98 }}
                style={{
                  padding: '12px 16px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  color: nav.active ? 'var(--primary)' : 'var(--text-muted)',
                  background: nav.active ? 'var(--primary-glow)' : 'transparent',
                  borderLeft: nav.active ? '2px solid var(--primary)' : '2px solid transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  borderRadius: '0 4px 4px 0',
                }}
              >
                {nav.icon} {nav.label}
              </motion.div>
            ))}
          </div>

          <motion.div variants={itemVariants} style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '24px' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>CLIENT_ENGINE_v2.4</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--primary)', fontWeight: 600 }}>
              <Shield size={12} /> SECURE_EDGE_ACTIVE
            </div>
          </motion.div>

        </div>

        {/* Right Side: Dashboard Body Grid */}
        <div style={{ padding: '40px', display: 'grid', gridTemplateRows: 'auto 1fr auto', gap: '24px', overflowY: 'auto' }}>

          {/* Top Panel: Header Metrics Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.2fr', gap: '20px' }}>

            <motion.div 
              variants={itemVariants}
              whileHover={{ y: -4, transition: { type: 'spring', stiffness: 400 } }} 
              style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '20px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}
            >
              <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>ACTIVE_PROTECTIONS</span>
              <span style={{ fontSize: '24px', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', fontWeight: 800 }}>{liveMetrics.endpoints.toLocaleString()} NODES</span>
            </motion.div>

            <motion.div 
              variants={itemVariants}
              whileHover={{ y: -4, transition: { type: 'spring', stiffness: 400 } }} 
              style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '20px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}
            >
              <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>LOCAL_ENGINE_LOAD</span>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
                <span style={{ fontSize: '24px', fontFamily: 'var(--font-heading)', color: 'var(--primary)', fontWeight: 800 }}>{liveMetrics.cpu}% <span style={{fontSize: '12px', color: 'var(--text-muted)'}}>CPU</span></span>
                <span style={{ fontSize: '24px', fontFamily: 'var(--font-heading)', color: 'var(--primary)', fontWeight: 800 }}>{liveMetrics.mem}M <span style={{fontSize: '12px', color: 'var(--text-muted)'}}>MEM</span></span>
              </div>
            </motion.div>

            <motion.div variants={itemVariants} style={{ background: 'transparent', border: '1px solid var(--border-color)', padding: '20px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyItems: 'space-between' }}>
              <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>SANDBOX_ACTION</span>
                <span style={{ fontSize: '15px', fontFamily: 'var(--font-mono)', color: scanState === 'success' ? 'var(--primary)' : 'var(--text-primary)', fontWeight: 700, marginTop: 8 }}>
                  {scanState === 'idle' && 'SYSTEM_READY'}
                  {scanState === 'scanning' && 'SCANNING_DOM...'}
                  {scanState === 'success' && 'SCAN_SECURE'}
                </span>
              </div>

              {scanState === 'idle' ? (
                <motion.button
                  whileHover={{ scale: 1.05, transition: { type: 'spring', stiffness: 400 } }}
                  whileTap={{ scale: 0.95 }}
                  onClick={runScan}
                  style={{ padding: '8px 16px', background: 'var(--primary)', color: '#000', border: 'none', borderRadius: '4px', fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                >
                  RUN_SCAN
                </motion.button>
              ) : scanState === 'success' ? (
                <motion.button
                  whileHover={{ scale: 1.05, transition: { type: 'spring', stiffness: 400 } }}
                  whileTap={{ scale: 0.95 }}
                  onClick={reset}
                  style={{ padding: '8px 16px', background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border-color)', borderRadius: '4px', fontFamily: 'var(--font-mono)', fontSize: '12px', cursor: 'pointer' }}
                >
                  RESET
                </motion.button>
              ) : (
                <div style={{ width: '20px', height: '20px', border: '2px solid var(--primary)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
              )}
            </motion.div>

          </div>

          {/* Middle Row: Live Detection Chart */}
          <motion.div variants={itemVariants} style={{ background: 'transparent', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>[ TELEMETRY_THREAT_BLOCKED_LIVE ]</span>
              <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <div style={{ width: 6, height: 6, background: 'var(--primary)', borderRadius: '50%' }} className="pulse" /> LIVE SYNC
              </span>
            </div>
            <div style={{ flex: 1, width: '100%', height: '220px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={telemetry} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorThreats2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
                  <XAxis dataKey="time" stroke="var(--text-muted)" fontSize={10} fontFamily="var(--font-mono)" tickMargin={10} />
                  <YAxis stroke="var(--text-muted)" fontSize={10} fontFamily="var(--font-mono)" />
                  <Tooltip 
                    contentStyle={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: '12px', borderRadius: '4px' }} 
                    itemStyle={{ color: 'var(--primary)' }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="threats" 
                    stroke="var(--primary)" 
                    strokeWidth={2} 
                    fillOpacity={1} 
                    fill="url(#colorThreats2)" 
                    animationDuration={300}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </motion.div>

          {/* Bottom Row: Logs terminal */}
          <motion.div variants={itemVariants} style={{ background: 'var(--bg-sidebar)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px', color: 'var(--text-muted)', fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
              <Terminal size={14} /> INTERACTIVE_REALTIME_LOGS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
              <AnimatePresence>
                {logs.map((log, idx) => (
                  <motion.div 
                    key={idx}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    style={{ color: log.includes('SECURE') ? 'var(--primary)' : log.includes('SCAN:') ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                  >
                    {log}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </motion.div>

        </div>

      </motion.div>
    </div>
  );
}
