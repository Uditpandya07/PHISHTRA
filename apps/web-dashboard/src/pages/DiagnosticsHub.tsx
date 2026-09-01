import { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import { motion, AnimatePresence } from 'framer-motion';
import ScrambleText from '../components/animations/ScrambleText';
import FadeIn from '../components/animations/FadeIn';

interface DiagnosticTest {
  id: string;
  name: string;
  category: string;
  status: 'pending' | 'running' | 'passed' | 'failed' | 'warning';
  errorMsg?: string;
  remediation?: {
    label: string;
    actionId: string;
  };
}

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
  const [tests, setTests] = useState<DiagnosticTest[]>(INITIAL_TESTS);
  const [isRunning, setIsRunning] = useState(false);
  const [activeFix, setActiveFix] = useState<string | null>(null);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    'SYSTEM DIAGNOSTICS CONTROL UNIT v0.2.1-RELEASE',
    'Ready. Awaiting target initialization scan protocol.'
  ]);
  const logContainerRef = useRef<HTMLDivElement>(null);

  const addLog = (msg: string) => {
    setTerminalLogs(prev => [...prev, `[${new Date().toISOString()}] ${msg}`]);
  };

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [terminalLogs]);

  const runDiagnostics = async () => {
    setIsRunning(true);
    setTerminalLogs([]);
    addLog('INITIALIZING COMPONENT CONNECTIVITY SCAN...');
    
    setTests(tests.map(t => ({ ...t, status: 'pending', errorMsg: undefined })));

    try {
      const response = await api.runDiagnostics();
      const updatedTests = [...tests];
      
      for (const check of response.checks) {
        addLog(`SCANNING COMPONENT: ${check.id}...`);
        await new Promise(r => setTimeout(r, 400)); // Cinematic delay

        const testIdx = updatedTests.findIndex(t => t.id === check.id);
        if (testIdx >= 0) {
          updatedTests[testIdx] = { 
            ...updatedTests[testIdx], 
            status: (['passed', 'failed', 'warning'].includes(check.status) ? check.status : 'failed') as any, 
            errorMsg: check.details,
            remediation: check.remediation || updatedTests[testIdx].remediation
          };
        }

        const passes = check.status === 'passed' || check.status === 'warning';
        addLog(`${check.name.toUpperCase()} -> ${check.status === 'passed' ? 'SECURE' : check.status === 'warning' ? 'WARNING' : 'COMPROMISED'}`);

        setTests([...updatedTests]);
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

  return (
    <div style={{
      position: 'absolute',
      inset: 0,
      background: 'rgba(0,0,0,0.85)',
      backdropFilter: 'blur(10px)',
      display: 'flex',
      flexDirection: 'column',
      padding: '40px',
      fontFamily: 'var(--font-mono)',
      color: 'var(--primary)',
      overflow: 'hidden',
      zIndex: 20
    }}>
      {/* CRT Overlay Effects */}
            <div style={{
        position: 'absolute',
        inset: 0,
        background: 'radial-gradient(circle, transparent 50%, rgba(0, 0, 0, 0.4) 100%)',
        pointerEvents: 'none',
        zIndex: 49
      }} />

      <FadeIn style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 32, maxWidth: '1200px', margin: '0 auto', width: '100%', position: 'relative', zIndex: 10 }}>
        
        {/* Terminal Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid rgba(0,255,255,0.2)', paddingBottom: '20px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, textTransform: 'uppercase', textShadow: '0 0 10px var(--primary)', letterSpacing: '4px' }}>
              <ScrambleText triggerOnMount>SYS.DIAGNOSTICS_CORE</ScrambleText>
            </h1>
            <div style={{ fontSize: '11px', marginTop: 8, opacity: 0.7, letterSpacing: '1px' }}>
              RUNTIME_ENVIRONMENT: PRODUCTION | KERNEL: SECURE_ENCLAVE
            </div>
          </div>
          
          <button 
            onClick={runDiagnostics}
            disabled={isRunning || !!activeFix}
            style={{
              background: isRunning ? 'transparent' : 'var(--primary)',
              border: '1px solid var(--primary)',
              color: isRunning ? 'var(--primary)' : '#000',
              padding: '12px 24px',
              fontFamily: 'var(--font-mono)',
              fontWeight: 800,
              fontSize: '14px',
              textTransform: 'uppercase',
              cursor: isRunning ? 'default' : 'pointer',
              boxShadow: isRunning ? 'none' : '0 0 20px rgba(0,255,255,0.4)',
              transition: 'all 0.3s'
            }}
          >
            <ScrambleText triggerOnMount speed={20}>
              {isRunning ? 'EXEC_SEQ_RUNNING' : 'INIT_FULL_SCAN'}
            </ScrambleText>
          </button>
        </div>

        {/* Matrix View of Tests */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '1px', background: 'rgba(0,255,255,0.1)', border: '1px solid rgba(0,255,255,0.2)' }}>
          {tests.map(test => (
            <motion.div 
              key={test.id}
              layout
              style={{
                background: 'rgba(0,0,0,0.8)',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10px', opacity: 0.6, letterSpacing: '1px' }}>{test.category.toUpperCase()}</span>
                <span style={{ 
                  fontSize: '10px', 
                  fontWeight: 800,
                  letterSpacing: '1px',
                  color: test.status === 'passed' ? 'var(--success)' : 
                         test.status === 'warning' ? '#ffaa00' :
                         test.status === 'failed' ? 'var(--error)' : 
                         test.status === 'running' ? 'var(--primary)' : 'var(--text-muted)'
                }}>
                  [{test.status.toUpperCase()}]
                </span>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 600, lineHeight: 1.4 }}>
                {test.name}
              </div>

              {(test.status === 'failed' || test.status === 'warning') && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} style={{ marginTop: 'auto' }}>
                  <div style={{ fontSize: '11px', color: test.status === 'warning' ? '#ffaa00' : 'var(--error)', marginBottom: 12, borderLeft: `2px solid ${test.status === 'warning' ? '#ffaa00' : 'var(--error)'}`, paddingLeft: 8 }}>
                    {test.errorMsg}
                  </div>
                  {test.remediation && (
                    <button
                      onClick={() => handleApplyFix(test.remediation!.actionId)}
                      disabled={!!activeFix}
                      style={{
                        background: 'transparent',
                        border: '1px solid var(--error)',
                        color: 'var(--error)',
                        padding: '6px 12px',
                        fontSize: '10px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        cursor: 'pointer',
                        width: '100%'
                      }}
                    >
                      {activeFix === test.remediation.actionId ? 'DEPLOYING_FIX...' : test.remediation.label}
                    </button>
                  )}
                </motion.div>
              )}
            </motion.div>
          ))}
        </div>

        {/* Live Logs Terminal Bottom */}
        <div 
          ref={logContainerRef}
          style={{
            flex: 1,
            border: '1px solid rgba(0,255,255,0.2)',
            background: 'rgba(0,0,0,0.6)',
            padding: '24px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: '12px',
            lineHeight: 1.6,
            textShadow: '0 0 2px var(--primary)'
          }}
        >
          <AnimatePresence>
            {terminalLogs.map((log, idx) => (
              <motion.div 
                key={idx}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                style={{ display: 'flex', gap: 12 }}
              >
                <span style={{ opacity: 0.5 }}>{'>'}</span>
                <span>{log}</span>
              </motion.div>
            ))}
            {isRunning && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 1, 0] }}
                transition={{ repeat: Infinity, duration: 0.8 }}
                style={{ display: 'flex', gap: 12 }}
              >
                <span style={{ opacity: 0.5 }}>{'>'}</span>
                <span style={{ background: 'var(--primary)', width: '8px', height: '14px', display: 'inline-block' }} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

      </FadeIn>
    </div>
  );
}
