import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Globe, Activity, Terminal, ShieldAlert, MapPin } from 'lucide-react';

interface ThreatEvent {
  id: string;
  time: string;
  location: string;
  ip: string;
  vector: string;
  severity: 'LOW' | 'MEDIUM' | 'CRITICAL';
  status: string;
}

const INITIAL_EVENTS: ThreatEvent[] = [
  { id: 'TX-901', time: '14:02:12', location: 'NYC_DATACENTER', ip: '192.168.1.44', vector: 'BRAND_SPOOF', severity: 'MEDIUM', status: 'BLOCKED' },
  { id: 'TX-902', time: '14:02:15', location: 'LON_DATACENTER', ip: '10.0.0.12', vector: 'DOM_MUTATION', severity: 'LOW', status: 'BLOCKED' },
  { id: 'TX-903', time: '14:02:19', location: 'SGP_DATACENTER', ip: '172.16.0.8', vector: 'INJECTED_JS', severity: 'CRITICAL', status: 'BLOCKED' }
];

const LOCATIONS = ['SGP_DATACENTER', 'SFO_DATACENTER', 'PAR_DATACENTER', 'SYD_DATACENTER', 'FRA_DATACENTER', 'NYC_DATACENTER', 'LON_DATACENTER'];
const VECTORS = ['URL_ENTROPY', 'CREDENTIAL_TRAP', 'SSL_MISMATCH', 'DOM_INJECTION', 'BEHAVIOR_ANOMALY'];
const SEVERITIES: ('LOW' | 'MEDIUM' | 'CRITICAL')[] = ['LOW', 'LOW', 'MEDIUM', 'MEDIUM', 'CRITICAL'];

const NODES = [
  { id: 'NYC', top: '35%', left: '30%', threats: 1842, lat: 0.4 },
  { id: 'LON', top: '30%', left: '48%', threats: 928, lat: 0.6 },
  { id: 'SGP', top: '65%', left: '72%', threats: 1124, lat: 0.5 },
  { id: 'SFO', top: '38%', left: '20%', threats: 2104, lat: 0.2 },
  { id: 'FRA', top: '32%', left: '52%', threats: 844, lat: 0.7 },
];

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.15, delayChildren: 0.2 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 30, scale: 0.95 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 200, damping: 20 } }
};

export default function Viewport6Command() {
  const [events, setEvents] = useState<ThreatEvent[]>(INITIAL_EVENTS);
  const [endpointCount, setEndpointCount] = useState(14802);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [recentThreatNode, setRecentThreatNode] = useState<string | null>(null);

  useEffect(() => {
    // Ticking metrics
    const intervalMetrics = setInterval(() => {
      setEndpointCount(prev => prev + (Math.random() > 0.5 ? Math.floor(Math.random() * 3) : 0));
    }, 2000);

    // Dynamic Threat Event Generation
    const intervalEvents = setInterval(() => {
      const time = new Date().toTimeString().split(' ')[0];
      const loc = LOCATIONS[Math.floor(Math.random() * LOCATIONS.length)];
      const vec = VECTORS[Math.floor(Math.random() * VECTORS.length)];
      const sev = SEVERITIES[Math.floor(Math.random() * SEVERITIES.length)];
      const ip = `${Math.floor(Math.random()*255)}.${Math.floor(Math.random()*255)}.${Math.floor(Math.random()*255)}.${Math.floor(Math.random()*255)}`;
      
      const newEvent: ThreatEvent = {
        id: `TX-${Math.floor(Math.random() * 899) + 100}`,
        time,
        location: loc,
        ip,
        vector: vec,
        severity: sev,
        status: 'BLOCKED'
      };

      setEvents(prev => [newEvent, ...prev.slice(0, 4)]);
      
      // Flash the map node
      const nodePrefix = loc.split('_')[0];
      if (NODES.find(n => n.id === nodePrefix)) {
        setRecentThreatNode(nodePrefix);
        setTimeout(() => setRecentThreatNode(null), 1500); // Hold the SVG trace a bit longer
      }
    }, 3500);

    return () => {
      clearInterval(intervalMetrics);
      clearInterval(intervalEvents);
    };
  }, []);

  const getSeverityColor = (sev: string) => {
    switch(sev) {
      case 'CRITICAL': return 'var(--error)';
      case 'MEDIUM': return 'var(--warning)';
      default: return 'var(--primary)';
    }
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
      <div style={{ position: 'absolute', top: 40, left: 40 }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', fontWeight: 800, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase' }}>
          Global visibility for your security team.
        </h2>
        <p style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
          Instantly deploy Phishtra across thousands of endpoints and monitor global threats from a centralized command center.
        </p>
      </div>

      <motion.div 
        variants={containerVariants}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-100px" }}
        style={{ width: '1200px', display: 'grid', gridTemplateColumns: '340px 1fr 300px', gap: '32px', alignItems: 'stretch', zIndex: 10 }}
      >
        
        {/* Left Column: Live SOC feed */}
        <motion.div variants={itemVariants} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '28px', display: 'flex', flexDirection: 'column', gap: '20px', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
              <Terminal size={14} /> LIVE_SOC_FEED
            </div>
            <div style={{ width: 6, height: 6, background: 'var(--primary)', borderRadius: '50%' }} className="pulse" />
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', flex: 1, overflowY: 'hidden' }}>
            <AnimatePresence>
              {events.map((evt, idx) => (
                <motion.div 
                  key={evt.id}
                  layout
                  initial={{ opacity: 0, x: -20, scale: 0.9 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                  style={{ 
                    borderLeft: `2px solid ${getSeverityColor(evt.severity)}`, 
                    background: idx === 0 ? 'var(--primary-glow)' : 'transparent',
                    padding: '12px 16px', 
                    fontFamily: 'var(--font-mono)', 
                    fontSize: '11px',
                    borderRadius: '0 6px 6px 0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-primary)' }}>
                    <span style={{ fontWeight: 800, color: getSeverityColor(evt.severity) }}>{evt.id} // {evt.severity}</span>
                    <span style={{ color: 'var(--text-muted)' }}>{evt.time}</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{evt.location}</span>
                    <span style={{ color: 'var(--text-muted)' }}>{evt.ip}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                    <span style={{ color: 'var(--text-primary)', background: 'transparent', border: '1px solid var(--border-color)', padding: '3px 8px', fontSize: '9px', fontWeight: 700, borderRadius: '2px' }}>{evt.vector}</span>
                    <span style={{ color: 'var(--primary)', fontWeight: 800 }}>{evt.status}</span>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* Center Column: Threat Map SVG */}
        <motion.div variants={itemVariants} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '32px', display: 'flex', flexDirection: 'column', justifyItems: 'space-between', position: 'relative', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
          
          {/* Map Grid Background */}
          <div style={{ position: 'absolute', inset: 0, opacity: 0.1, backgroundImage: 'radial-gradient(circle, var(--text-primary) 1px, transparent 1px)', backgroundSize: '24px 24px', pointerEvents: 'none', borderRadius: '12px' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', zIndex: 5 }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>[ GLOBAL_GEOGRAPHIC_NODES ]</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--primary)' }}>SYSTEM: OPERATIONAL</span>
          </div>

          {/* SVG Map Visualization */}
          <div style={{ position: 'relative', flex: 1, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '24px 0', zIndex: 10 }}>
            
            <Globe size={240} color="var(--border-color)" strokeWidth={1} style={{ position: 'absolute' }} />
            
            {/* SVG Path Tracing Layer */}
            <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
              {NODES.map(node => (
                <motion.line
                  key={`line-${node.id}`}
                  x1="50%"
                  y1="50%"
                  x2={node.left}
                  y2={node.top}
                  stroke={recentThreatNode === node.id ? 'var(--error)' : 'var(--primary)'}
                  strokeWidth="2"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ 
                    pathLength: recentThreatNode === node.id ? 1 : 0, 
                    opacity: recentThreatNode === node.id ? 0.6 : 0 
                  }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              ))}
            </svg>

            {/* Render Nodes */}
            {NODES.map(node => (
              <motion.div 
                key={node.id}
                onMouseEnter={() => setActiveNode(node.id)}
                onMouseLeave={() => setActiveNode(null)}
                whileHover={{ scale: 1.5, transition: { type: 'spring', stiffness: 500 } }}
                style={{ position: 'absolute', top: node.top, left: node.left, cursor: 'pointer', zIndex: 20, padding: '10px', margin: '-10px' }}
              >
                <div 
                  style={{ 
                    width: 8, 
                    height: 8, 
                    background: recentThreatNode === node.id ? 'var(--error)' : 'var(--primary)', 
                    borderRadius: '50%',
                    boxShadow: recentThreatNode === node.id ? '0 0 15px var(--error-glow)' : '0 0 8px var(--primary-glow)',
                    transition: 'all 0.3s ease'
                  }} 
                  className={recentThreatNode === node.id ? '' : 'pulse'} 
                />
              </motion.div>
            ))}

          </div>

          {/* Dynamic Map tooltip */}
          <div style={{ height: '70px', background: 'var(--bg-sidebar)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '12px 16px', zIndex: 5, fontFamily: 'var(--font-mono)', fontSize: '11px', display: 'flex', alignItems: 'center' }}>
            <AnimatePresence mode="wait">
              {activeNode ? (
                <motion.div 
                  key={activeNode}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                  style={{ color: 'var(--text-primary)', display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--primary)', fontWeight: 800, fontSize: '12px' }}><MapPin size={10} style={{display: 'inline', marginRight: 4}}/> NODE: {activeNode}_DATACENTER</span>
                    <span style={{ color: 'var(--text-secondary)' }}>Integrity: <span style={{color: 'var(--text-primary)'}}>100%</span></span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                    <span>Latency: <span style={{color: 'var(--text-primary)'}}>{['NYC','SFO'].includes(activeNode) ? '0.2ms' : '0.5ms'}</span></span>
                    <span>Threats Deflected: <span style={{color: 'var(--text-primary)'}}>2,401</span></span>
                  </div>
                </motion.div>
              ) : (
                <motion.div 
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  style={{ color: 'var(--text-muted)', textAlign: 'center', width: '100%' }}
                >
                  HOVER OVER A DATACENTER NODE TO RESOLVE TELEMETRY
                </motion.div>
              )}
            </AnimatePresence>
          </div>

        </motion.div>

        {/* Right Column: Endpoint Statistics */}
        <motion.div variants={containerVariants} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          <motion.div variants={itemVariants} whileHover={{ scale: 1.02, x: -4, transition: { type: 'spring', stiffness: 400 } }} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '28px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '12px', fontFamily: 'var(--font-mono)', marginBottom: '12px' }}>
              <Activity size={16} /> ACTIVE_ENDPOINTS
            </div>
            <div style={{ fontSize: '40px', fontFamily: 'var(--font-heading)', color: 'var(--text-primary)', fontWeight: 900 }}>
              {endpointCount.toLocaleString()}
            </div>
            <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginTop: '8px' }}>
              +2.4% FROM PREVIOUS HOUR
            </div>
          </motion.div>

          <motion.div variants={itemVariants} whileHover={{ scale: 1.02, x: -4, transition: { type: 'spring', stiffness: 400 } }} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '28px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '12px', fontFamily: 'var(--font-mono)', marginBottom: '12px' }}>
              <ShieldAlert size={16} color="var(--primary)" /> INTEL_BREACHES_PREVENTED
            </div>
            <div style={{ fontSize: '40px', fontFamily: 'var(--font-heading)', color: 'var(--primary)', fontWeight: 900 }}>
              492,028
            </div>
            <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginTop: '8px' }}>
              GLOBAL SHIELD NETWORK
            </div>
          </motion.div>

        </motion.div>

      </motion.div>

    </div>
  );
}
