import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import MetricsGauges from "./MetricsGauges";
import NetworkChart from "./NetworkChart";
import AlertsTable from "./AlertsTable";
import StatCards from "./StatCards";

export interface SystemMetrics {
  cpu_load: number;
  memory_used: number;
  total_memory: number;
  disk_used: number;
  total_disk: number;
  network_rx: number;
  network_tx: number;
  active_threats: number;
  background_scans: number;
  files_scanned: number;
}

export default function DashboardView() {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);

  useEffect(() => {
    // Initial fetch
    invoke<SystemMetrics>("get_system_metrics").then(setMetrics).catch(console.error);

    // Poll every 1.5s
    const interval = setInterval(() => {
      invoke<SystemMetrics>("get_system_metrics").then(setMetrics).catch(console.error);
    }, 1500);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-col h-full overflow-hidden gap-6">
      <header className="flex justify-between items-center w-full glass-panel px-6 py-4 shrink-0">
        <h2 className="text-2xl font-semibold text-white tracking-wide">System Overview</h2>
        <div className="flex items-center gap-3 bg-surface/80 px-4 py-2 rounded-full border border-white/5">
          <div className="w-2.5 h-2.5 rounded-full bg-success shadow-[0_0_8px_rgba(16,185,129,0.8)] animate-pulse" />
          <span className="text-sm font-medium tracking-wide text-success">ONLINE</span>
        </div>
      </header>

      <div className="flex gap-6 w-full shrink-0">
        <MetricsGauges metrics={metrics} />
        <StatCards metrics={metrics} />
      </div>

      <div className="flex gap-6 w-full flex-1 min-h-0">
        <NetworkChart metrics={metrics} />
        <AlertsTable />
      </div>
    </div>
  );
}
