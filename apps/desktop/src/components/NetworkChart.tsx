import { useEffect, useState } from "react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Wifi } from "lucide-react";
import { SystemMetrics } from "./DashboardView";

interface DataPoint {
  time: string;
  rx: number;
  tx: number;
}

export default function NetworkChart({ metrics }: { metrics: SystemMetrics | null }) {
  const [data, setData] = useState<DataPoint[]>([]);

  useEffect(() => {
    if (!metrics) return;
    
    setData(prev => {
      const now = new Date();
      const timeStr = `${now.getHours()}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
      
      const newPoint = {
        time: timeStr,
        rx: metrics.network_rx / 1024, // Convert to KB/s
        tx: metrics.network_tx / 1024,
      };
      
      const next = [...prev, newPoint];
      if (next.length > 20) {
        next.shift();
      }
      return next;
    });
  }, [metrics]);

  return (
    <div className="glass-panel flex-1 p-6 flex flex-col">
      <div className="flex items-center gap-3 mb-6">
        <Wifi className="w-5 h-5 text-primary" />
        <h3 className="text-lg font-medium text-slate-300">Live Network Traffic (KB/s)</h3>
      </div>
      
      <div className="flex-1 w-full min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
            <defs>
              <linearGradient id="colorRx" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.3}/>
                <stop offset="95%" stopColor="#06b6d4" stopOpacity={0}/>
              </linearGradient>
              <linearGradient id="colorTx" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3}/>
                <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
            <XAxis 
              dataKey="time" 
              stroke="#64748b" 
              fontSize={12} 
              tickLine={false}
              axisLine={false}
              minTickGap={20}
              dy={10}
            />
            <YAxis 
              stroke="#64748b" 
              fontSize={12}
              tickLine={false}
              axisLine={false}
              tickFormatter={(val) => val.toFixed(0)}
              allowDecimals={false}
              dx={-10}
            />
            <Tooltip 
              contentStyle={{ backgroundColor: '#0f172a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px' }}
              itemStyle={{ color: '#e2e8f0' }}
            />
            <Area 
              type="monotone" 
              dataKey="rx" 
              name="Download"
              stroke="#06b6d4" 
              strokeWidth={2}
              fillOpacity={1} 
              fill="url(#colorRx)" 
              isAnimationActive={false}
            />
            <Area 
              type="monotone" 
              dataKey="tx" 
              name="Upload"
              stroke="#8b5cf6" 
              strokeWidth={2}
              fillOpacity={1} 
              fill="url(#colorTx)" 
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
