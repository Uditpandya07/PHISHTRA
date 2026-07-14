import { useState, useEffect, useRef } from 'react';
import { 
  Play, Shield, Database, Zap, RefreshCw, AlertTriangle, CheckCircle, 
  Cpu, Smartphone, Globe, HelpCircle
} from 'lucide-react';
import { api } from '../api';
import { motion, AnimatePresence } from 'framer-motion';
import BentoCard from '../components/BentoCard';

interface ComponentNode {
  id: string;
  name: string;
  type: 'client' | 'gateway' | 'storage' | 'cache' | 'agent' | 'ml';
  status: 'healthy' | 'warning' | 'error' | 'unverified';
  details: string;
  icon: any;
  x: number;
  y: number;
}

interface DiagnosticTest {
  id: string;
  name: string;
  category: string;
  status: 'pending' | 'running' | 'passed' | 'failed';
  errorMsg?: string;
  remediation?: {
    label: string;
    actionId: string;
  };
}

const INITIAL_NODES: ComponentNode[] = [
  { id: 'web', name: 'Web Dashboard', type: 'client', status: 'unverified', details: 'React frontend instance', icon: Shield, x: 50, y: 150 },
  { id: 'api', name: 'FastAPI Gateway', type: 'gateway', status: 'unverified', details: 'Uvicorn ASGI runner', icon: Zap, x: 230, y: 150 },
  { id: 'db', name: 'SQLite DB', type: 'storage', status: 'unverified', details: 'SQLAlchemy ORM', icon: Database, x: 410, y: 70 },
  { id: 'redis', name: 'Redis Cache', type: 'cache', status: 'unverified', details: 'Limiter & Key Cache', icon: Zap, x: 410, y: 230 },
  { id: 'ext', name: 'Browser Ext', type: 'agent', status: 'unverified', details: 'Chrome/Firefox proxies', icon: Globe, x: 590, y: 50 },
  { id: 'mobile', name: 'Android Sync', type: 'agent', status: 'unverified', details: 'Mobile sync gateway', icon: Smartphone, x: 590, y: 150 },
  { id: 'ml', name: 'ML Classifier', type: 'ml', status: 'unverified', details: 'Heuristic Model Engine', icon: Cpu, x: 590, y: 250 }
];

const INITIAL_TESTS: DiagnosticTest[] = [
  { id: 't_db_conn', name: 'Verify Database Engine Connection', category: 'Database', status: 'pending' },
  { id: 't_db_mig', name: 'Check Database Schema Migrations', category: 'Database', status: 'pending', remediation: { label: 'Upgrade Database Schema', actionId: 'fix_db_mig' } },
  { id: 't_redis', name: 'Redis Cache PING Response Latency', category: 'Cache', status: 'pending' },
  { id: 't_redis_sync', name: 'Validate License Cache Integrity', category: 'Cache', status: 'pending', remediation: { label: 'Flush & Rebuild Cache', actionId: 'fix_redis_cache' } },
  { id: 't_ml_hash', name: 'Compare ML Model Weights Signature', category: 'Machine Learning', status: 'pending', remediation: { label: 'Reload Model Weights', actionId: 'fix_ml_weights' } },
  { id: 't_ext_ping', name: 'Test Browser Extension Whitelist Check-in', category: 'Integration', status: 'pending' },
  { id: 't_mobile_ping', name: 'Verify Mobile Device Sync Status', category: 'Integration', status: 'pending' }
];

export default function DiagnosticsHub() {
  const [nodes, setNodes] = useState<ComponentNode[]>(INITIAL_NODES);
  const [tests, setTests] = useState<DiagnosticTest[]>(INITIAL_TESTS);
  const [isRunning, setIsRunning] = useState(false);
  const [activeFix, setActiveFix] = useState<string | null>(null);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    'SYSTEM DIAGNOSTICS CONTROL UNIT v0.2.1-RELEASE',
    'Ready. Awaiting target initialization scan protocol.'
  ]);
  const logContainerRef = useRef<HTMLDivElement>(null);

  const addLog = (msg: string) => {
    setTerminalLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  // Scroll to bottom of console
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [terminalLogs]);

  const runDiagnostics = async () => {
    setIsRunning(true);
    setTerminalLogs([]);
    addLog('INITIALIZING COMPONENT CONNECTIVITY SCAN...');
    
    // Reset statuses
    setNodes(nodes.map(n => ({ ...n, status: 'unverified' })));
    setTests(tests.map(t => ({ ...t, status: 'pending', errorMsg: undefined })));

    try {
      const response = await api.runDiagnostics();
      const updatedTests = [...tests];
      const updatedNodes = [...nodes];
      
      // Assume healthy base for web and api
      updatedNodes.find(n => n.id === 'web')!.status = 'healthy';
      updatedNodes.find(n => n.id === 'api')!.status = 'healthy';

      for (const check of response.checks) {
        addLog(`SCANNING COMPONENT: ${check.id}...`);
        await new Promise(r => setTimeout(r, 300)); // UI delay for scanner aesthetic

        const testIdx = updatedTests.findIndex(t => t.id === check.id);
        if (testIdx >= 0) {
          updatedTests[testIdx] = { 
            ...updatedTests[testIdx], 
            status: (check.status === 'passed' ? 'passed' : 'failed') as any, 
            errorMsg: check.details,
            remediation: check.remediation || updatedTests[testIdx].remediation
          };
        }

        const passes = check.status === 'passed';
        addLog(`${check.name.toUpperCase()} -> ${passes ? 'SECURE' : 'COMPROMISED'}`);

        // Update corresponding nodes based on check ID
        if (check.id === 't_db_conn' || check.id === 't_db_mig') {
           const dbNode = updatedNodes.find(n => n.id === 'db');
           if (dbNode) dbNode.status = passes ? 'healthy' : 'error';
        }
        if (check.id === 't_redis' || check.id === 't_redis_sync') {
           const redisNode = updatedNodes.find(n => n.id === 'redis');
           if (redisNode) redisNode.status = passes ? 'healthy' : 'error';
        }
        if (check.id === 't_ml_hash') {
           const mlNode = updatedNodes.find(n => n.id === 'ml');
           if (mlNode) mlNode.status = passes ? 'healthy' : 'error';
        }
        if (check.id === 't_ext_ping') {
           const extNode = updatedNodes.find(n => n.id === 'ext');
           if (extNode) extNode.status = passes ? 'healthy' : 'warning';
        }
        if (check.id === 't_mobile_ping') {
           const mobileNode = updatedNodes.find(n => n.id === 'mobile');
           if (mobileNode) mobileNode.status = passes ? 'healthy' : 'warning';
        }

        setTests([...updatedTests]);
        setNodes([...updatedNodes]);
      }
      addLog('ALL COMPONENT DIAGNOSTICS COMPLETED.');
    } catch (err: any) {
      addLog(`CRITICAL ERROR DURING SCAN: ${err.message.toUpperCase()}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleApplyFix = async (actionId: string) => {
    setActiveFix(actionId);
    addLog(`INITIATING HOTFIX SEQUENCE: ${actionId.toUpperCase()}...`);

    try {
      const response = await api.fixDiagnostic(actionId);
      if (response.success) {
        response.logs?.forEach(log => addLog(log.toUpperCase()));
        addLog(`HOTFIX COMPLETED: SUCCESSFUL REMEDIATION.`);
        
        // Re-run diagnostics to reflect changes
        await runDiagnostics();
      } else {
        addLog(`HOTFIX SEQUENCE FAILED FOR ${actionId.toUpperCase()}`);
      }
    } catch (err: any) {
      addLog(`HOTFIX INTEGRATION FAULT: ${err.message.toUpperCase()}`);
    } finally {
      setActiveFix(null);
    }
  };

  const getNodeColor = (status: ComponentNode['status']) => {
    switch(status) {
      case 'healthy': return 'var(--success)';
      case 'warning': return 'var(--warning)';
      case 'error': return 'var(--error)';
      default: return 'var(--text-muted)';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }} id="diagnostics-hub-view">
      {/* Top Banner Control */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, margin: 0 }}>Wiring Topography & Diagnostic Suite</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: 4 }}>
            Assess cross-app interfaces, check ML model signatures, and trigger remote remediation procedures.
          </p>
        </div>
        <button 
          className="btn-cyber" 
          onClick={runDiagnostics} 
          disabled={isRunning || !!activeFix}
          id="run-diagnostics-btn"
        >
          <Play size={16} /> {isRunning ? 'EXECUTING SCAN...' : 'RUN INTEGRITY CHECK'}
        </button>
      </div>

      {/* SVG System Map and Diagram */}
      <BentoCard title="Hardware System Map" subtitle="SYS.TOPOLOGY.NET_WIRING" style={{ minHeight: '340px', padding: 20 }}>
        <div style={{ position: 'relative', width: '100%', height: '300px', background: 'rgba(5, 5, 7, 0.4)', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
          
          {/* Diagnostic grid background */}
          <div style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: 'radial-gradient(var(--border-color) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
            opacity: 0.15
          }} />

          {/* Animated SVG Connections */}
          <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
            <defs>
              <linearGradient id="laser-line" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.2"/>
                <stop offset="50%" stopColor="var(--primary)" stopOpacity="1"/>
                <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.2"/>
              </linearGradient>
            </defs>
            
            {/* Web -> API */}
            <path d="M 106 150 L 230 150" stroke={getNodeColor(nodes[1].status)} strokeWidth="1.5" strokeDasharray="6,4" className={isRunning ? "pulse-glow" : ""} />
            
            {/* API -> DB */}
            <path d="M 286 150 L 410 70" stroke={getNodeColor(nodes[2].status)} strokeWidth="1.5" strokeDasharray="6,4" />
            
            {/* API -> Redis */}
            <path d="M 286 150 L 410 230" stroke={getNodeColor(nodes[3].status)} strokeWidth="1.5" strokeDasharray="6,4" />
            
            {/* DB -> Ext */}
            <path d="M 466 70 L 590 50" stroke={getNodeColor(nodes[4].status)} strokeWidth="1.5" strokeDasharray="6,4" />
            
            {/* DB -> Mobile */}
            <path d="M 466 70 L 590 150" stroke={getNodeColor(nodes[5].status)} strokeWidth="1.5" strokeDasharray="6,4" />
            
            {/* Redis -> Mobile */}
            <path d="M 466 230 L 590 150" stroke={getNodeColor(nodes[5].status)} strokeWidth="1.5" strokeDasharray="6,4" />
            
            {/* API -> ML */}
            <path d="M 286 150 L 590 250" stroke={getNodeColor(nodes[6].status)} strokeWidth="1.5" strokeDasharray="6,4" />
          </svg>

          {/* Render Nodes */}
          {nodes.map((node) => {
            const Icon = node.icon;
            const color = getNodeColor(node.status);
            return (
              <motion.div 
                key={node.id}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                whileHover={{ scale: 1.05 }}
                style={{
                  position: 'absolute',
                  left: `${node.x}px`,
                  top: `${node.y - 35}px`,
                  width: '120px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  zIndex: 10,
                  cursor: 'help'
                }}
                id={`node-${node.id}`}
                title={`${node.name}: ${node.details}`}
              >
                <div style={{
                  background: 'var(--bg-surface)',
                  border: `1px solid ${color}`,
                  boxShadow: node.status !== 'unverified' ? `0 0 16px ${color}25` : 'none',
                  width: '52px',
                  height: '52px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: color,
                  position: 'relative'
                }}>
                  <Icon size={20} />
                  {/* Glowing core indicator */}
                  <span style={{
                    position: 'absolute',
                    top: 2,
                    right: 2,
                    width: 6,
                    height: 6,
                    background: color,
                    borderRadius: '50%'
                  }} className={node.status === 'healthy' ? '' : 'pulse-glow'} />
                </div>
                <span style={{ fontSize: '11px', fontWeight: 700, marginTop: 8, color: 'var(--text-primary)', whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)' }}>{node.name.toUpperCase()}</span>
                <span style={{ fontSize: '8px', textTransform: 'uppercase', letterSpacing: '0.5px', color: color, fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{node.status}</span>
              </motion.div>
            );
          })}
        </div>
      </BentoCard>

      {/* Main Checklist & Remediation Panel Grid */}
      <div className="grid-container grid-cols-3">
        {/* Test checklist status */}
        <BentoCard title="Integrity Diagnostics" subtitle="SCAN.PROTOCOL.LIST" style={{ gridColumn: 'span 2' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
            {tests.map((test) => (
              <div 
                key={test.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  background: 'var(--bg-sidebar)',
                  border: '1px solid var(--border-color)',
                  fontSize: '13px'
                }}
                id={`test-row-${test.id}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {test.status === 'passed' && <CheckCircle size={16} style={{ color: 'var(--success)' }} />}
                  {test.status === 'failed' && <AlertTriangle size={16} style={{ color: 'var(--error)' }} />}
                  {test.status === 'running' && <RefreshCw size={16} className="pulse-glow" style={{ color: 'var(--primary)' }} />}
                  {test.status === 'pending' && <HelpCircle size={16} style={{ color: 'var(--text-muted)' }} />}
                  
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{test.name.toUpperCase()}</span>
                    <span style={{ fontSize: '10px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>CAT: {test.category.toUpperCase()}</span>
                  </div>
                </div>

                {test.status === 'failed' && test.remediation && (
                  <button
                    className="btn-cyber"
                    onClick={() => handleApplyFix(test.remediation!.actionId)}
                    disabled={!!activeFix}
                    style={{ padding: '4px 10px', fontSize: '11px' }}
                    id={`fix-btn-${test.id}`}
                  >
                    DEPLOY FIX
                  </button>
                )}
              </div>
            ))}
          </div>
        </BentoCard>

        {/* Failed Issues List & Contextual Debugger Description */}
        <BentoCard title="Active System Anomaly Faults" subtitle="SYS.ALERTS.FAULTS">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8, height: '100%' }}>
            {tests.filter(t => t.status === 'failed').length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, color: 'var(--text-muted)', gap: 12, border: '1px dashed var(--border-color)', padding: 24 }}>
                <CheckCircle size={28} style={{ color: 'var(--success)' }} />
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)' }}>ALL CORE_SYSTEMS OPERATIONAL</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <AnimatePresence>
                  {tests.filter(t => t.status === 'failed').map((test) => (
                    <motion.div 
                      key={test.id}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      style={{
                        border: '1px solid var(--error)',
                        background: 'rgba(255, 0, 0, 0.03)',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--error)', fontWeight: 800, fontSize: '11px', fontFamily: 'var(--font-mono)' }}>
                        <AlertTriangle size={14} />
                        <span>[{test.category.toUpperCase()}_FAULT]</span>
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: 0, fontFamily: 'var(--font-mono)' }}>
                        {test.errorMsg}
                      </p>
                      {test.remediation && (
                        <button
                          className="btn-secondary"
                          onClick={() => handleApplyFix(test.remediation!.actionId)}
                          disabled={!!activeFix}
                          style={{ 
                            alignSelf: 'flex-start',
                            padding: '4px 8px',
                            fontSize: '10px',
                            background: 'var(--bg-base)',
                            borderColor: 'var(--error)',
                            fontFamily: 'var(--font-mono)'
                          }}
                          id={`panel-fix-btn-${test.id}`}
                        >
                          <RefreshCw size={10} style={{ marginRight: 4 }} /> 
                          {activeFix === test.remediation.actionId ? 'EXECUTING...' : test.remediation.label.toUpperCase()}
                        </button>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>
        </BentoCard>
      </div>

      {/* Live Terminal Emulator Console */}
      <BentoCard title="Interactive Debugger Console" subtitle="SYS.SHELL.EXEC_LOGS" style={{ background: '#050507', padding: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', height: '220px', borderTop: '1px solid var(--border-color)' }}>
          <div 
            ref={logContainerRef}
            style={{
              padding: '16px 20px',
              flex: 1,
              overflowY: 'auto',
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              color: 'var(--primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              textAlign: 'left',
              lineHeight: '1.4',
              background: '#030304'
            }} 
            id="terminal-log-output"
          >
            {terminalLogs.map((log, idx) => (
              <div key={idx} style={{ display: 'flex', gap: 8 }}>
                <span style={{ color: 'var(--text-muted)' }}>&gt;</span>
                <span>{log}</span>
              </div>
            ))}
          </div>
        </div>
      </BentoCard>
    </div>
  );
}
