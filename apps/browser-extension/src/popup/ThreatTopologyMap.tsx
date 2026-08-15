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

  useEffect(() => {
    const interval = setInterval(() => {
      setPulse((prev) => (prev + 1) % 100);
    }, 50);
    return () => clearInterval(interval);
  }, []);

  // Determine threat triggers for nodes
  const hasBrandImpersonation = signals.some((s) =>
    s.signal_name.toLowerCase().includes('brand') || 
    s.signal_name.toLowerCase().includes('impersonation')
  );

  const hasSuspiciousEntropy = signals.some((s) =>
    s.signal_name.toLowerCase().includes('entropy') ||
    s.signal_name.toLowerCase().includes('random')
  );

  const hasLexicalWarning = signals.some((s) =>
    s.signal_name.toLowerCase().includes('lexical') ||
    s.signal_name.toLowerCase().includes('keyword') ||
    s.signal_name.toLowerCase().includes('subdomain')
  );

  const isSevere = riskLevel === 'High' || riskLevel === 'Critical';

  // Coordinates
  const cx = 160;
  const cy = 90;
  const nodes = [
    { id: 'lexical', label: 'Lexical', x: 60, y: 40, active: hasLexicalWarning, color: '#f59e0b' },
    { id: 'entropy', label: 'Entropy', x: 260, y: 40, active: hasSuspiciousEntropy, color: '#f59e0b' },
    { id: 'brand', label: 'Brand Mimic', x: 60, y: 140, active: hasBrandImpersonation, color: '#ef4444' },
    { id: 'score', label: 'Risk Score', x: 260, y: 140, active: isSevere, color: isSevere ? '#ef4444' : '#10b981' },
  ];

  return (
    <div className="threat-topology">
      <div className="threat-topology__header">
        <h4>Threat Signal Topology</h4>
        <span className="threat-topology__pulse">LIVE SCANNER GRAPH</span>
      </div>
      <div className="threat-topology__svg-wrapper">
        <svg viewBox="0 0 320 180" className="threat-topology__svg">
          {/* Connection Lines with Pulsing Glow */}
          {nodes.map((node) => {
            const lineStroke = node.active ? node.color : 'rgba(148, 163, 184, 0.2)';
            const dashOffset = (pulse * 0.5) % 20;

            return (
              <g key={`line-${node.id}`}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={node.x}
                  y2={node.y}
                  stroke={lineStroke}
                  strokeWidth="1.5"
                  strokeDasharray={node.active ? '5,5' : 'none'}
                  strokeDashoffset={node.active ? -dashOffset : undefined}
                />
                {node.active && (
                  <circle
                    cx={cx + (node.x - cx) * (pulse / 100)}
                    cy={cy + (node.y - cy) * (pulse / 100)}
                    r="3"
                    fill={node.color}
                    filter="drop-shadow(0 0 4px var(--node-color))"
                    style={{ '--node-color': node.color } as React.CSSProperties}
                  />
                )}
              </g>
            );
          })}

          {/* Central Domain Node */}
          <g>
            <circle
              cx={cx}
              cy={cy}
              r="24"
              fill="rgba(15, 23, 42, 0.9)"
              stroke={isSevere ? '#ef4444' : '#06b6d4'}
              strokeWidth="2"
              className="threat-topology__node-pulse"
              style={{
                animation: 'topology-glow 3s infinite alternate',
                filter: `drop-shadow(0 0 8px ${isSevere ? 'rgba(239, 68, 68, 0.4)' : 'rgba(6, 182, 212, 0.4)'})`
              }}
            />
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fill="#fff"
              fontSize="7"
              fontWeight="bold"
              style={{ pointerEvents: 'none' }}
            >
              {domain.length > 8 ? domain.split('.')[0]?.slice(0, 7).toUpperCase() + '..' : domain.toUpperCase()}
            </text>
          </g>

          {/* Surrounding Telemetry Nodes */}
          {nodes.map((node) => {
            const nodeColor = node.active ? node.color : '#64748b';
            const nodeFill = node.active ? 'rgba(15, 23, 42, 0.9)' : 'rgba(30, 41, 59, 0.5)';

            return (
              <g key={`node-${node.id}`}>
                <circle
                  cx={node.x}
                  cy={node.y}
                  r="16"
                  fill={nodeFill}
                  stroke={nodeColor}
                  strokeWidth="1.5"
                  style={{
                    filter: node.active ? `drop-shadow(0 0 6px ${node.color})` : 'none'
                  }}
                />
                <text
                  x={node.x}
                  y={node.y + 3}
                  textAnchor="middle"
                  fill={node.active ? '#fff' : '#64748b'}
                  fontSize="7"
                  fontWeight="bold"
                  style={{ pointerEvents: 'none' }}
                >
                  {node.id === 'score' ? `${Math.round(score * 100)}%` : node.label.slice(0, 5)}
                </text>
                <text
                  x={node.x}
                  y={node.y + (node.y > cy ? 25 : -20)}
                  textAnchor="middle"
                  fill={node.active ? node.color : '#64748b'}
                  fontSize="7.5"
                  fontWeight="600"
                >
                  {node.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
