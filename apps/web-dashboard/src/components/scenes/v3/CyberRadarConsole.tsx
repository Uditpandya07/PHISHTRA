import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldCheck, ShieldAlert, Lock, Radio } from 'lucide-react';

interface ThreatPing {
  id: string;
  name: string;
  type: string;
  angle: number; // in degrees
  distance: number; // percentage from center
  status: 'intercepted' | 'scanning' | 'deflected';
  latency: string;
}

interface CyberRadarConsoleProps {
  isScanning?: boolean;
  activeScanVerdict?: {
    status: 'safe' | 'warning' | 'danger';
    title: string;
    details: string;
    score: number;
  } | null;
  mousePos?: { x: number; y: number };
}

export default function CyberRadarConsole({
  isScanning = false,
  activeScanVerdict = null,
  mousePos = { x: 0, y: 0 },
}: CyberRadarConsoleProps) {
  const [sweepAngle, setSweepAngle] = useState(0);

  // Smooth continuous radar sweep animation
  useEffect(() => {
    let animId: number;
    const updateSweep = () => {
      setSweepAngle((prev) => (prev + 1.2) % 360);
      animId = requestAnimationFrame(updateSweep);
    };
    animId = requestAnimationFrame(updateSweep);
    return () => cancelAnimationFrame(animId);
  }, []);

  // Live Threat Nodes plotted on radar
  const threatNodes: ThreatPing[] = [
    {
      id: 'threat-1',
      name: 'IDN Homoglyph (xn--pple-43d)',
      type: 'Brand Impersonation',
      angle: 42,
      distance: 68,
      status: 'deflected',
      latency: '0.12 ms',
    },
    {
      id: 'threat-2',
      name: 'Evilginx 2FA Proxy (185.220.101.4)',
      type: 'Reverse Proxy Harvester',
      angle: 215,
      distance: 78,
      status: 'intercepted',
      latency: '0.45 ms',
    },
    {
      id: 'threat-3',
      name: 'SBI Rewards Netbanking Lure',
      type: 'Financial Phish Kit',
      angle: 310,
      distance: 55,
      status: 'deflected',
      latency: '0.35 ms',
    },
  ];

  // Perspective 3D rotation based on mouse
  const tiltX = -mousePos.y * 14;
  const tiltY = mousePos.x * 14;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: '520px',
        aspectRatio: '1 / 1',
        margin: '0 auto',
        perspective: '1000px',
      }}
    >
      {/* 3D Tilted Cockpit Container */}
      <motion.div
        animate={{
          rotateX: tiltX,
          rotateY: tiltY,
        }}
        transition={{ type: 'spring', stiffness: 200, damping: 25 }}
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          borderRadius: '50%',
          background: 'radial-gradient(circle at center, #07101e 0%, #030712 70%, #02040a 100%)',
          border: '1px solid rgba(0, 240, 255, 0.25)',
          boxShadow: '0 0 50px rgba(0, 240, 255, 0.12), inset 0 0 40px rgba(0, 240, 255, 0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          userSelect: 'none',
        }}
      >
        {/* Ambient Volumetric Backdrop */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at center, rgba(0, 240, 255, 0.15) 0%, transparent 65%)',
            pointerEvents: 'none',
          }}
        />

        {/* Outer Tech Degree Ring */}
        <div
          style={{
            position: 'absolute',
            inset: '12px',
            borderRadius: '50%',
            border: '1px solid rgba(0, 240, 255, 0.15)',
            pointerEvents: 'none',
          }}
        >
          {/* Compass Cardinals */}
          <span style={{ position: 'absolute', top: '6px', left: '50%', transform: 'translateX(-50%)', fontFamily: 'var(--font-mono)', fontSize: '9px', fontWeight: 700, color: 'var(--primary)', letterSpacing: '1px' }}>000&deg; N</span>
          <span style={{ position: 'absolute', bottom: '6px', left: '50%', transform: 'translateX(-50%)', fontFamily: 'var(--font-mono)', fontSize: '9px', fontWeight: 700, color: 'var(--text-muted)' }}>180&deg; S</span>
          <span style={{ position: 'absolute', top: '50%', right: '6px', transform: 'translateY(-50%)', fontFamily: 'var(--font-mono)', fontSize: '9px', fontWeight: 700, color: 'var(--text-muted)' }}>090&deg; E</span>
          <span style={{ position: 'absolute', top: '50%', left: '6px', transform: 'translateY(-50%)', fontFamily: 'var(--font-mono)', fontSize: '9px', fontWeight: 700, color: 'var(--text-muted)' }}>270&deg; W</span>
        </div>

        {/* Concentric Polar Range Rings */}
        <div style={{ position: 'absolute', width: '82%', height: '82%', borderRadius: '50%', border: '1px dashed rgba(0, 240, 255, 0.2)', pointerEvents: 'none' }}>
          <span style={{ position: 'absolute', top: '4px', right: '28%', fontFamily: 'var(--font-mono)', fontSize: '8px', color: 'rgba(0, 240, 255, 0.4)' }}>RANGE 100KM</span>
        </div>
        <div style={{ position: 'absolute', width: '58%', height: '58%', borderRadius: '50%', border: '1px solid rgba(0, 240, 255, 0.15)', pointerEvents: 'none' }}>
          <span style={{ position: 'absolute', top: '4px', right: '22%', fontFamily: 'var(--font-mono)', fontSize: '8px', color: 'rgba(0, 240, 255, 0.4)' }}>RANGE 50KM</span>
        </div>
        <div style={{ position: 'absolute', width: '34%', height: '34%', borderRadius: '50%', border: '1px dashed rgba(0, 240, 255, 0.2)', pointerEvents: 'none' }}>
          <span style={{ position: 'absolute', top: '2px', right: '15%', fontFamily: 'var(--font-mono)', fontSize: '8px', color: 'rgba(0, 240, 255, 0.4)' }}>CORE 10KM</span>
        </div>

        {/* Polar Crosshair Reticle Lines */}
        <div style={{ position: 'absolute', width: '100%', height: '1px', background: 'linear-gradient(90deg, transparent 5%, rgba(0, 240, 255, 0.25) 30%, rgba(0, 240, 255, 0.25) 70%, transparent 95%)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', height: '100%', width: '1px', background: 'linear-gradient(180deg, transparent 5%, rgba(0, 240, 255, 0.25) 30%, rgba(0, 240, 255, 0.25) 70%, transparent 95%)', pointerEvents: 'none' }} />

        {/* Sweeping 360 Degree Radar Phosphor Beam */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            transform: `rotate(${sweepAngle}deg)`,
            background: 'conic-gradient(from 0deg, rgba(0, 240, 255, 0.45) 0deg, rgba(0, 240, 255, 0.08) 35deg, transparent 65deg)',
            pointerEvents: 'none',
          }}
        />

        {/* Active Scan Laser Surge Effect (When user triggers a test scan) */}
        <AnimatePresence>
          {isScanning && (
            <motion.div
              initial={{ scale: 0.2, opacity: 0 }}
              animate={{ scale: 1.5, opacity: [0, 0.8, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }}
              style={{
                position: 'absolute',
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                border: '2px solid var(--primary)',
                boxShadow: '0 0 40px var(--primary)',
                pointerEvents: 'none',
              }}
            />
          )}
        </AnimatePresence>

        {/* Live Intercepted Threat Markers on Radar Grid */}
        {threatNodes.map((node) => {
          const rad = (node.angle * Math.PI) / 180;
          const radiusPx = (node.distance / 100) * 210;
          const x = Math.cos(rad) * radiusPx;
          const y = Math.sin(rad) * radiusPx;

          return (
            <motion.div
              key={node.id}
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                position: 'absolute',
                transform: `translate(${x}px, ${y}px)`,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                zIndex: 15,
                pointerEvents: 'auto',
                cursor: 'pointer',
              }}
            >
              {/* Pulsing Beacon Dot */}
              <div style={{ position: 'relative', width: '12px', height: '12px' }}>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    backgroundColor: node.status === 'deflected' ? 'var(--success)' : 'var(--error)',
                    boxShadow: `0 0 10px ${node.status === 'deflected' ? 'var(--success)' : 'var(--error)'}`,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: '-4px',
                    borderRadius: '50%',
                    border: `1px solid ${node.status === 'deflected' ? 'var(--success)' : 'var(--error)'}`,
                    animation: 'ping 2s cubic-bezier(0, 0, 0.2, 1) infinite',
                  }}
                />
              </div>

              {/* Tag Label */}
              <div
                style={{
                  padding: '3px 8px',
                  borderRadius: '6px',
                  background: 'rgba(7, 12, 20, 0.88)',
                  border: `1px solid ${node.status === 'deflected' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1px',
                  whiteSpace: 'nowrap',
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '9px',
                    fontWeight: 800,
                    color: node.status === 'deflected' ? 'var(--success)' : 'var(--error)',
                    letterSpacing: '0.04em',
                  }}
                >
                  [{node.status.toUpperCase()}] {node.latency}
                </span>
                <span style={{ fontFamily: 'var(--font-sans)', fontSize: '8px', color: 'var(--text-secondary)' }}>
                  {node.name}
                </span>
              </div>
            </motion.div>
          );
        })}

        {/* Central High-Tech Phishtra Obsidian Core */}
        <div
          style={{
            position: 'relative',
            zIndex: 20,
            width: '120px',
            height: '120px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, rgba(7, 16, 30, 0.95) 0%, rgba(2, 6, 15, 0.98) 100%)',
            border: '2px solid var(--primary)',
            boxShadow: '0 0 35px rgba(0, 240, 255, 0.5), inset 0 0 20px rgba(0, 240, 255, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
          }}
        >
          {/* Breathing Core Halo */}
          <div
            style={{
              position: 'absolute',
              inset: '-8px',
              borderRadius: '50%',
              border: '1px dashed rgba(0, 240, 255, 0.4)',
              transform: `rotate(${sweepAngle * -0.5}deg)`,
              pointerEvents: 'none',
            }}
          />

          {/* Authentic Phishtra Emblem */}
          <img
            src="/phishtra-android-icon.png"
            alt="Phishtra Core"
            width={46}
            height={46}
            style={{
              objectFit: 'contain',
              filter: 'drop-shadow(0 0 12px rgba(0, 240, 255, 0.8))',
            }}
          />

          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '8px',
              fontWeight: 800,
              color: 'var(--primary)',
              letterSpacing: '1px',
              textTransform: 'uppercase',
            }}
          >
            ARMED
          </span>
        </div>

        {/* Threat Deflection Overlay Banner (When active verdict is present) */}
        <AnimatePresence>
          {activeScanVerdict && (
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.9 }}
              style={{
                position: 'absolute',
                bottom: '24px',
                zIndex: 30,
                padding: '8px 16px',
                borderRadius: '999px',
                backgroundColor: activeScanVerdict.status === 'danger' ? 'rgba(239, 68, 68, 0.9)' : 'rgba(16, 185, 129, 0.9)',
                color: '#ffffff',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: `0 0 25px ${activeScanVerdict.status === 'danger' ? 'rgba(239, 68, 68, 0.6)' : 'rgba(16, 185, 129, 0.6)'}`,
              }}
            >
              {activeScanVerdict.status === 'danger' ? <ShieldAlert size={14} /> : <ShieldCheck size={14} />}
              <span>{activeScanVerdict.status === 'danger' ? 'THREAT DEFLECTED: 0.12ms' : 'VERIFIED CLEAN: 0.00ms'}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Floating Tactical Telemetry Badges in 3D Space */}
      <motion.div
        animate={{ y: [0, -5, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        style={{
          position: 'absolute',
          top: '-10px',
          left: '-16px',
          padding: '8px 14px',
          borderRadius: '10px',
          backgroundColor: 'rgba(7, 12, 20, 0.88)',
          border: '1px solid var(--border-color)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '11px',
          zIndex: 25,
        }}
      >
        <Radio size={13} style={{ color: 'var(--primary)', animation: 'pulse 2s infinite' }} />
        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>Live Radar:</span>
        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--primary)' }}>360&deg; Active</span>
      </motion.div>

      <motion.div
        animate={{ y: [0, 6, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        style={{
          position: 'absolute',
          bottom: '-12px',
          right: '-16px',
          padding: '8px 14px',
          borderRadius: '10px',
          backgroundColor: 'rgba(7, 12, 20, 0.88)',
          border: '1px solid var(--border-color)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '11px',
          zIndex: 25,
        }}
      >
        <Lock size={13} style={{ color: 'var(--success)' }} />
        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>Zero Data Egress:</span>
        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--success)' }}>100% Local</span>
      </motion.div>
    </div>
  );
}
