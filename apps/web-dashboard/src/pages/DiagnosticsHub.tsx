import { useState } from 'react';
import { 
  Play, Shield, Database, Zap, RefreshCw, AlertTriangle, CheckCircle, 
  Terminal, Cpu, Smartphone, Globe, HelpCircle
} from 'lucide-react';
import { api } from '../api';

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
  { id: 'api', name: 'FastAPI Gateway', type: 'gateway', status: 'unverified', details: 'Uvicorn ASGI runner', icon: Zap, x: 250, y: 150 },
  { id: 'db', name: 'SQLite DB', type: 'storage', status: 'unverified', details: 'SQLAlchemy ORM', icon: Database, x: 450, y: 70 },
  { id: 'redis', name: 'Redis Cache', type: 'cache', status: 'unverified', details: 'Limiter & Key Cache', icon: Zap, x: 450, y: 230 },
  { id: 'ext', name: 'Browser Ext', type: 'agent', status: 'unverified', details: 'Chrome/Firefox proxies', icon: Globe, x: 650, y: 50 },
  { id: 'mobile', name: 'Android Sync', type: 'agent', status: 'unverified', details: 'Mobile sync gateway', icon: Smartphone, x: 650, y: 150 },
  { id: 'ml', name: 'ML Classifier', type: 'ml', status: 'unverified', details: 'Heuristic Model Engine', icon: Cpu, x: 650, y: 250 }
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
    'System Diagnostic Hub v0.1.0',
    'Ready. Click "Run Diagnostics" to verify project configurations.'
  ]);

  const addLog = (msg: string) => {
    setTerminalLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const runDiagnostics = async () => {
    setIsRunning(true);
    setTerminalLogs([]);
    addLog('Initializing diagnostics suite...');
    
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
        addLog(`Running test: ${check.id}...`);
        await new Promise(r => setTimeout(r, 400)); // UI delay

        const testIdx = updatedTests.findIndex(t => t.id === check.id);
        if (testIdx >= 0) {
          updatedTests[testIdx] = { 
            ...updatedTests[testIdx], 
            status: check.status as any, 
            errorMsg: check.details,
            remediation: check.remediation || updatedTests[testIdx].remediation
          };
        }

        addLog(`${check.name} - Status: ${check.status.toUpperCase()} ${check.details ? `(${check.details})` : ''}`);

        // Update corresponding nodes based on check ID
        if (check.id === 't_db_conn' || check.id === 't_db_mig') {
           const dbNode = updatedNodes.find(n => n.id === 'db');
           if (dbNode) dbNode.status = check.status === 'passed' ? 'healthy' : 'error';
        }
        if (check.id === 't_redis' || check.id === 't_redis_sync') {
           const redisNode = updatedNodes.find(n => n.id === 'redis');
           if (redisNode) redisNode.status = check.status === 'passed' ? 'healthy' : 'error';
        }
        if (check.id === 't_ml_hash') {
           const mlNode = updatedNodes.find(n => n.id === 'ml');
           if (mlNode) mlNode.status = check.status === 'passed' ? 'healthy' : 'error';
        }
        if (check.id === 't_ext_ping') {
           const extNode = updatedNodes.find(n => n.id === 'ext');
           if (extNode) extNode.status = check.status === 'passed' ? 'healthy' : 'error';
        }
        if (check.id === 't_mobile_ping') {
           const mobileNode = updatedNodes.find(n => n.id === 'mobile');
           if (mobileNode) mobileNode.status = check.status === 'passed' ? 'healthy' : 'error';
        }

        setTests([...updatedTests]);
        setNodes([...updatedNodes]);
      }
      addLog('System Diagnostics completed.');
    } catch (err: any) {
      addLog(`ERROR running diagnostics: ${err.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleApplyFix = async (actionId: string) => {
    setActiveFix(actionId);
    addLog(`Initiating quick-fix debugger: ${actionId}...`);

    try {
      const response = await api.fixDiagnostic(actionId);
      if (response.success) {
        response.logs?.forEach(log => addLog(log));
        addLog(`Debugger fixed: ${actionId} successfully remediated system state.`);
        
        // Re-run diagnostics to reflect changes
        await runDiagnostics();
      } else {
        addLog(`Fix failed for ${actionId}`);
      }
    } catch (err: any) {
      addLog(`ERROR applying fix: ${err.message}`);
    } finally {
      setActiveFix(null);
    }
  };

  // Node color helper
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
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, margin: 0 }}>System Diagnostics & Debuggers</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginTop: 4 }}>
            Monitor wiring connectivity, run automated configuration checkers, and trigger embedded hotfixes.
          </p>
        </div>
        <button 
          className="btn-gradient" 
          onClick={runDiagnostics} 
          disabled={isRunning || !!activeFix}
          id="run-diagnostics-btn"
        >
          <Play size={18} /> {isRunning ? 'Running checks...' : 'Run Diagnostics'}
        </button>
      </div>

      {/* SVG System Map and Diagram */}
      <div className="card-glass" style={{ padding: '20px', minHeight: '340px', position: 'relative', overflow: 'hidden' }}>
        <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '16px', fontWeight: 700, marginBottom: 16 }}>System Wiring Topography</h3>

        <div style={{ position: 'relative', width: '100%', height: '300px' }}>
          {/* Animated SVG Connections */}
          <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
            {/* Web -> API */}
            <path d="M 170 150 L 250 150" stroke={getNodeColor(nodes[1].status)} strokeWidth="2" strokeDasharray={isRunning ? "5,5" : "none"} />
            
            {/* API -> DB */}
            <path d="M 370 150 L 450 70" stroke={getNodeColor(nodes[2].status)} strokeWidth="2" strokeDasharray={isRunning ? "5,5" : "none"} />
            
            {/* API -> Redis */}
            <path d="M 370 150 L 450 230" stroke={getNodeColor(nodes[3].status)} strokeWidth="2" strokeDasharray={isRunning ? "5,5" : "none"} />
            
            {/* DB -> Ext */}
            <path d="M 570 70 L 650 50" stroke={getNodeColor(nodes[4].status)} strokeWidth="2" strokeDasharray={isRunning ? "5,5" : "none"} />
            
            {/* DB -> Mobile */}
            <path d="M 570 70 L 650 150" stroke={getNodeColor(nodes[5].status)} strokeWidth="2" strokeDasharray={isRunning ? "5,5" : "none"} />
            
            {/* Redis -> Mobile */}
            <path d="M 570 230 L 650 150" stroke={getNodeColor(nodes[5].status)} strokeWidth="2" strokeDasharray={isRunning ? "5,5" : "none"} />
            
            {/* API -> ML */}
            <path d="M 370 150 L 650 250" stroke={getNodeColor(nodes[6].status)} strokeWidth="2" strokeDasharray={isRunning ? "5,5" : "none"} />
          </svg>

          {/* Render Nodes */}
          {nodes.map((node) => {
            const Icon = node.icon;
            const color = getNodeColor(node.status);
            return (
              <div 
                key={node.id}
                style={{
                  position: 'absolute',
                  left: `${node.x}px`,
                  top: `${node.y - 35}px`,
                  width: '120px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  zIndex: 10
                }}
                id={`node-${node.id}`}
              >
                <div style={{
                  background: 'var(--glass-bg)',
                  border: `2px solid ${color}`,
                  boxShadow: `0 0 12px ${color}33`,
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: color,
                  transition: 'var(--transition-smooth)',
                  cursor: 'help'
                }} title={`${node.name}: ${node.details}`}>
                  <Icon size={24} />
                </div>
                <span style={{ fontSize: '12px', fontWeight: 600, marginTop: 8, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>{node.name}</span>
                <span style={{ fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.5px', color: color, fontWeight: 700 }}>{node.status}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Checklist & Remediation Panel Grid */}
      <div className="grid-container grid-cols-3">
        {/* Test checklist status */}
        <div className="card-glass" style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700 }}>Diagnostic Verification List</h3>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {tests.map((test) => (
              <div 
                key={test.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  background: 'var(--bg-sidebar)',
                  border: '1px solid var(--border-color)',
                  fontSize: '14px'
                }}
                id={`test-row-${test.id}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {test.status === 'passed' && <CheckCircle size={18} style={{ color: 'var(--success)' }} />}
                  {test.status === 'failed' && <AlertTriangle size={18} style={{ color: 'var(--error)' }} />}
                  {test.status === 'running' && <RefreshCw size={18} className="pulse-glow" style={{ color: 'var(--primary)' }} />}
                  {test.status === 'pending' && <HelpCircle size={18} style={{ color: 'var(--text-muted)' }} />}
                  
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 600 }}>{test.name}</span>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Category: {test.category}</span>
                  </div>
                </div>

                {test.status === 'failed' && test.remediation && (
                  <button
                    className="btn-gradient"
                    onClick={() => handleApplyFix(test.remediation!.actionId)}
                    disabled={!!activeFix}
                    style={{ padding: '6px 12px', fontSize: '12px', borderRadius: '8px' }}
                    id={`fix-btn-${test.id}`}
                  >
                    Fix Issue
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Failed Issues List & Contextual Debugger Description */}
        <div className="card-glass" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', fontWeight: 700 }}>Active Failures</h3>
          
          {tests.filter(t => t.status === 'failed').length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, color: 'var(--text-muted)', gap: 10 }}>
              <CheckCircle size={36} style={{ color: 'var(--success)' }} />
              <p style={{ fontSize: '14px' }}>All systems operational.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {tests.filter(t => t.status === 'failed').map((test) => (
                <div key={test.id} style={{
                  border: '1px solid var(--error-glow)',
                  background: 'var(--error-glow)',
                  borderRadius: '12px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--error)', fontWeight: 700, fontSize: '14px' }}>
                    <AlertTriangle size={16} />
                    <span>{test.category} Issue</span>
                  </div>
                  <p style={{ fontSize: '13px', color: 'var(--text-primary)', margin: 0 }}>
                    {test.errorMsg}
                  </p>
                  {test.remediation && (
                    <button
                      className="btn-secondary"
                      onClick={() => handleApplyFix(test.remediation!.actionId)}
                      disabled={!!activeFix}
                      style={{ 
                        alignSelf: 'flex-start',
                        padding: '6px 12px',
                        fontSize: '12px',
                        background: 'var(--bg-base)',
                        borderColor: 'var(--error)'
                      }}
                      id={`panel-fix-btn-${test.id}`}
                    >
                      <RefreshCw size={12} style={{ marginRight: 6 }} /> 
                      {activeFix === test.remediation.actionId ? 'Remediating...' : test.remediation.label}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Terminal Emulator Console */}
      <div className="card-glass" style={{ background: '#09080d', border: '1px solid #1a1725', padding: 0 }}>
        <div style={{
          background: '#151322',
          padding: '10px 20px',
          borderBottom: '1px solid #242036',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          borderTopLeftRadius: '15px',
          borderTopRightRadius: '15px'
        }}>
          <Terminal size={16} style={{ color: 'var(--primary)' }} />
          <span style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', fontWeight: 600 }}>
            Interactive Debugger Terminal Output
          </span>
        </div>

        <div style={{
          padding: '16px 20px',
          height: '180px',
          overflowY: 'auto',
          fontFamily: 'var(--font-mono)',
          fontSize: '13px',
          color: '#a5a1b8',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          textAlign: 'left',
          lineHeight: '1.4'
        }} id="terminal-log-output">
          {terminalLogs.map((log, idx) => (
            <div key={idx}>{log}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
