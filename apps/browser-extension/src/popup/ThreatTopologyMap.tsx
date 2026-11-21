import React, { useEffect, useState } from 'react';

interface ThreatSignal {
  signal_name: string;
  is_high_confidence: boolean;
  description: string;
}

interface ThreatTopologyMapProps {
  domain: string;
  score: number;
  riskLevel: string;
  signals: ThreatSignal[];
}

export const ThreatTopologyMap: React.FC<ThreatTopologyMapProps> = ({
  domain,
  score,
  riskLevel,
  signals,
}) => {
  const [pulse, setPulse] = useState(0);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  useEffect(() => {
    let animId: number;
    let start = performance.now();
    const loop = (now: number) => {
      const elapsed = now - start;
      setPulse((elapsed / 30) % 100);
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, []);

  // Determine threat triggers for nodes
  const hasBrandImpersonation = signals.some((s) =>
    s.signal_name.toLowerCase().includes('brand') || 
    s.signal_name.toLowerCase().includes('impersonation') ||
    s.signal_name.toLowerCase().includes('mimic')
  );

  const hasSuspiciousEntropy = signals.some((s) =>
    s.signal_name.toLowerCase().includes('entropy') ||
    s.signal_name.toLowerCase().includes('random') ||
    s.signal_name.toLowerCase().includes('dga')
  );

  const hasLexicalWarning = signals.some((s) =>
    s.signal_name.toLowerCase().includes('lexical') ||
    s.signal_name.toLowerCase().includes('keyword') ||
    s.signal_name.toLowerCase().includes('subdomain') ||
    s.signal_name.toLowerCase().includes('tld')
  );

  const hasHomoglyph = signals.some((s) =>
    s.signal_name.toLowerCase().includes('homoglyph') ||
    s.signal_name.toLowerCase().includes('punycode') ||
    s.signal_name.toLowerCase().includes('idna')
  );

  const isSevere = riskLevel === 'High' || riskLevel === 'Critical';
  const isSuspicious = riskLevel === 'Medium';

  // Node coordinates in 340x200 viewport
  const cx = 170;
  const cy = 100;
  const nodes = [
    { 
      id: 'lexical', 
      label: 'Lexical', 
      x: 55, 
      y: 45, 
      active: hasLexicalWarning, 
      color: hasLexicalWarning ? '#ff7b72' : '#863bff',
      desc: hasLexicalWarning ? 'Keyword spoofing or irregular URL path patterns' : 'Clean lexical URL structure'
    },
    { 
      id: 'homoglyph', 
      label: 'Homoglyph', 
      x: 285, 
      y: 45, 
      active: hasHomoglyph, 
      color: hasHomoglyph ? '#ff5964' : '#863bff',
      desc: hasHomoglyph ? 'Mixed scripts / punycode lookalike characters' : 'Standard Latin charset'
    },
    { 
      id: 'brand', 
      label: 'Brand Mimic', 
      x: 55, 
      y: 155, 
      active: hasBrandImpersonation, 
      color: '#ff5964',
      desc: hasBrandImpersonation ? 'Target brand identity mimicry detected' : 'No brand trademark collision'
    },
    { 
      id: 'entropy', 
      label: 'Entropy', 
      x: 285, 
      y: 155, 
      active: hasSuspiciousEntropy, 
      color: '#e9dfce',
      desc: hasSuspiciousEntropy ? 'High randomness or algorithmic domain generation' : 'Natural linguistic entropy'
    },
  ];

  const activeNode = nodes.find(n => n.id === selectedNode);

  return (
    <div className="threat-topology-v2">
      <div className="threat-topology-v2__header">
        <div className="threat-topology-v2__title-group">
          <span className="threat-topology-v2__indicator" />
          <span className="threat-topology-v2__title">NEURAL SIGNAL TOPOLOGY</span>
        </div>
        <span className="threat-topology-v2__meta">
          {signals.length} VECTORS CHECKED
        </span>
      </div>

      <div className="threat-topology-v2__canvas-wrap">
        <svg viewBox="0 0 340 200" className="threat-topology-v2__svg" preserveAspectRatio="xMidYMid meet">
          <defs>
            <filter id="neon-glow-purple" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="neon-glow-coral" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="neon-glow-emerald" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="cyber-grid-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(134, 59, 255, 0)" />
              <stop offset="50%" stopColor="rgba(134, 59, 255, 0.3)" />
              <stop offset="100%" stopColor="rgba(134, 59, 255, 0)" />
            </linearGradient>
          </defs>

          {/* Perspective Cyber Grid Base */}
          <g opacity="0.25">
            <line x1="20" y1="100" x2="320" y2="100" stroke="url(#cyber-grid-line)" strokeWidth="0.8" />
            <line x1="170" y1="20" x2="170" y2="180" stroke="url(#cyber-grid-line)" strokeWidth="0.8" />
            <circle cx={cx} cy={cy} r="45" fill="none" stroke="rgba(134, 59, 255, 0.2)" strokeWidth="0.8" strokeDasharray="3 3" />
            <circle cx={cx} cy={cy} r="75" fill="none" stroke="rgba(134, 59, 255, 0.12)" strokeWidth="0.8" />
          </g>

          {/* Bezier Vector Signal Links */}
          {nodes.map((node) => {
            const pathD = `M ${cx} ${cy} Q ${(cx + node.x) / 2} ${cy} ${node.x} ${node.y}`;
            const lineColor = node.active ? node.color : 'rgba(213, 199, 179, 0.2)';
            const t = pulse / 100;
            // Quadratic bezier point calculation: B(t) = (1-t)^2 P0 + 2(1-t)t P1 + t^2 P2
            const qx = (cx + node.x) / 2;
            const qy = cy;
            const px = Math.pow(1 - t, 2) * cx + 2 * (1 - t) * t * qx + Math.pow(t, 2) * node.x;
            const py = Math.pow(1 - t, 2) * cy + 2 * (1 - t) * t * qy + Math.pow(t, 2) * node.y;

            return (
              <g key={`link-${node.id}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={lineColor}
                  strokeWidth={node.active ? "1.8" : "1"}
                  strokeDasharray={node.active ? "4 4" : "none"}
                />
                {/* Moving Data Energy Particle */}
                {node.active && (
                  <circle
                    cx={px}
                    cy={py}
                    r="2.5"
                    fill={node.color}
                    filter={node.color === '#ff5964' || node.color === '#ff7b72' ? 'url(#neon-glow-coral)' : 'url(#neon-glow-purple)'}
                  />
                )}
              </g>
            );
          })}

          {/* Central Domain Node (Isometric Cyber Hexagon) */}
          <g className="cursor-pointer">
            {/* Ambient Pulse Ripple */}
            <circle
              cx={cx}
              cy={cy}
              r={24 + (pulse % 30) * 0.4}
              fill="none"
              stroke={isSevere ? 'rgba(255, 89, 100, 0.35)' : isSuspicious ? 'rgba(233, 223, 206, 0.35)' : 'rgba(82, 183, 136, 0.35)'}
              strokeWidth="1"
              opacity={1 - (pulse % 30) / 30}
            />

            {/* Core Disk */}
            <circle
              cx={cx}
              cy={cy}
              r="22"
              fill="#07150d"
              stroke={isSevere ? '#ff5964' : isSuspicious ? '#e9dfce' : '#52b788'}
              strokeWidth="2"
              filter={isSevere ? 'url(#neon-glow-coral)' : 'url(#neon-glow-emerald)'}
            />

            {/* Inner Ring */}
            <circle
              cx={cx}
              cy={cy}
              r="17"
              fill="rgba(45, 106, 79, 0.15)"
              stroke="rgba(251, 247, 238, 0.18)"
              strokeWidth="0.8"
            />

            {/* Host Text */}
            <text
              x={cx}
              y={cy - 2}
              textAnchor="middle"
              fill="#fbf7ee"
              fontSize="7.5"
              fontWeight="800"
              letterSpacing="0.05em"
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              {domain.length > 9 ? domain.slice(0, 8).toUpperCase() + '…' : domain.toUpperCase()}
            </text>
            <text
              x={cx}
              y={cy + 7}
              textAnchor="middle"
              fill={isSevere ? '#ef4444' : isSuspicious ? '#f59e0b' : '#34d399'}
              fontSize="6"
              fontWeight="700"
              letterSpacing="0.08em"
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              {Math.round(score * 100)}% RISK
            </text>
          </g>

          {/* Surrounding Telemetry Nodes */}
          {nodes.map((node) => {
            const isHovered = selectedNode === node.id;
            return (
              <g 
                key={`node-${node.id}`} 
                className="cursor-pointer"
                onClick={() => setSelectedNode(isHovered ? null : node.id)}
                style={{ cursor: 'pointer' }}
              >
                {/* Node Outer Ring */}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isHovered ? "17" : "14"}
                  fill={node.active ? 'rgba(10, 16, 30, 0.95)' : 'rgba(15, 23, 42, 0.8)'}
                  stroke={node.active ? node.color : 'rgba(148, 163, 184, 0.3)'}
                  strokeWidth={isHovered ? "2.2" : "1.5"}
                  filter={node.active ? (node.color === '#ff0055' || node.color === '#ef4444' ? 'url(#neon-glow-red)' : 'url(#neon-glow-cyan)') : 'none'}
                />

                {/* Status Dot / Glyph */}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r="3.5"
                  fill={node.active ? node.color : 'rgba(148, 163, 184, 0.4)'}
                />

                {/* Node Label */}
                <text
                  x={node.x}
                  y={node.y + (node.y > cy ? 22 : -18)}
                  textAnchor="middle"
                  fill={node.active ? node.color : '#94a3b8'}
                  fontSize="7.5"
                  fontWeight="700"
                  letterSpacing="0.04em"
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  {node.label.toUpperCase()}
                </text>

                {/* Active Indicator Tag */}
                {node.active && (
                  <text
                    x={node.x}
                    y={node.y + (node.y > cy ? 30 : -26)}
                    textAnchor="middle"
                    fill="#f43f5e"
                    fontSize="5.5"
                    fontWeight="800"
                    letterSpacing="0.08em"
                    style={{ pointerEvents: 'none', userSelect: 'none' }}
                  >
                    SIGNAL TRIPPED
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Node Drawer / Info Bar */}
      {activeNode && (
        <div className="threat-topology-v2__detail-card animate-stagger-1">
          <div className="threat-topology-v2__detail-header">
            <span 
              className="threat-topology-v2__detail-badge" 
              style={{ background: activeNode.color + '22', color: activeNode.color, borderColor: activeNode.color + '44' }}
            >
              {activeNode.active ? 'TRIGGERED' : 'CLEAR'}
            </span>
            <strong>{activeNode.label} Analysis</strong>
          </div>
          <p className="threat-topology-v2__detail-desc">{activeNode.desc}</p>
        </div>
      )}
    </div>
  );
};
