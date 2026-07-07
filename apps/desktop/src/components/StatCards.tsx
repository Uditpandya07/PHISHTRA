import { SystemMetrics } from "./DashboardView";
import { ShieldAlert, CheckCircle2, FileSearch } from "lucide-react";

export default function StatCards({ metrics }: { metrics: SystemMetrics | null }) {
  const activeThreats = metrics?.active_threats || 0;
  const backgroundScans = metrics?.background_scans || 0;
  const filesScanned = metrics?.files_scanned || 0;

  return (
    <div className="flex flex-col gap-4 w-[280px]">
      <StatCard 
        title="Active Threats" 
        value={activeThreats.toString()} 
        subtitle={activeThreats === 0 ? "Network is secure" : `${activeThreats} threat(s) detected`}
        icon={<ShieldAlert className={`w-6 h-6 ${activeThreats > 0 ? 'text-danger' : 'text-success'}`} />}
        trend={activeThreats > 0 ? "up" : "stable"}
      />
      <StatCard 
        title="Background Scans" 
        value={backgroundScans.toString()} 
        subtitle="Clipboard URLs analyzed"
        icon={<CheckCircle2 className="w-6 h-6 text-primary" />}
      />
      <StatCard 
        title="Files Scanned" 
        value={filesScanned.toLocaleString()} 
        subtitle="Manual deep scans"
        icon={<FileSearch className="w-6 h-6 text-accent" />}
      />
    </div>
  );
}

function StatCard({ 
  title, 
  value, 
  subtitle, 
  icon 
}: { 
  title: string; 
  value: string | number; 
  subtitle: string;
  icon: React.ReactNode;
  trend?: "up" | "down" | "stable";
}) {
  return (
    <div className="glass-panel p-4 flex items-center justify-between flex-1">
      <div>
        <h4 className="text-sm font-medium text-slate-400 mb-1">{title}</h4>
        <div className="text-2xl font-bold text-white mb-1">{value}</div>
        <div className="text-xs text-slate-500">{subtitle}</div>
      </div>
      <div className="bg-surface p-3 rounded-full border border-white/5 shadow-inner">
        {icon}
      </div>
    </div>
  );
}
