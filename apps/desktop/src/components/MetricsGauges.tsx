import { SystemMetrics } from "./DashboardView";
import { PieChart, Pie, Cell, ResponsiveContainer, Label } from "recharts";
import { Cpu, HardDrive, ShieldCheck } from "lucide-react";

const COLORS = {
  safe: "#10b981",
  warning: "#f59e0b",
  danger: "#ef4444",
  background: "#1e293b",
};

export default function MetricsGauges({ metrics }: { metrics: SystemMetrics | null }) {
  const cpuValue = metrics?.cpu_load || 0;
  
  let memPercent = 0;
  if (metrics && metrics.total_memory > 0) {
    memPercent = (metrics.memory_used / metrics.total_memory) * 100;
  }

  // Disk usage calculation
  let diskPercent = 0;
  if (metrics && metrics.total_disk > 0) {
    diskPercent = (metrics.disk_used / metrics.total_disk) * 100;
  }

  return (
    <div className="glass-panel flex-1 p-6 flex flex-col justify-between">
      <h3 className="text-lg font-medium text-slate-300 mb-4">Core Telemetry</h3>
      <div className="flex justify-around items-center h-full">
        <Gauge 
          title="CPU Load" 
          value={cpuValue} 
          icon={<Cpu className="w-5 h-5" />} 
          format={(v) => `${v.toFixed(1)}%`} 
        />
        <Gauge 
          title="Memory" 
          value={memPercent} 
          icon={<HardDrive className="w-5 h-5" />} 
          format={(v) => `${v.toFixed(1)}%`} 
        />
        <Gauge 
          title="Disk Usage" 
          value={diskPercent} 
          icon={<HardDrive className="w-5 h-5 text-slate-400" />} 
          format={(v) => `${v.toFixed(1)}%`} 
        />
      </div>
    </div>
  );
}

function Gauge({ 
  title, 
  value, 
  icon, 
  format,
  invertColor = false
}: { 
  title: string; 
  value: number; 
  icon: React.ReactNode; 
  format: (v: number) => string;
  invertColor?: boolean;
}) {
  let color = COLORS.safe;
  if (invertColor) {
    if (value < 90) color = COLORS.warning;
    if (value < 70) color = COLORS.danger;
  } else {
    if (value > 70) color = COLORS.warning;
    if (value > 90) color = COLORS.danger;
  }

  const data = [
    { name: "Value", value: value },
    { name: "Empty", value: Math.max(0, 100 - value) },
  ];

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="w-[120px] h-[120px] relative">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={42}
              outerRadius={55}
              startAngle={210}
              endAngle={-30}
              dataKey="value"
              stroke="none"
              isAnimationActive={false} // Disable animation for real-time smoothness
            >
              <Cell fill={color} style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
              <Cell fill={COLORS.background} />
              <Label
                content={({ viewBox }) => {
                  const { cx, cy } = viewBox as any;
                  return (
                    <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central">
                      <tspan x={cx} y={cy - 4} className="fill-white text-lg font-bold">
                        {format(value)}
                      </tspan>
                    </text>
                  );
                }}
              />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-2 text-slate-400 mt-1">
        {icon}
        <span className="text-sm font-medium">{title}</span>
      </div>
    </div>
  );
}
