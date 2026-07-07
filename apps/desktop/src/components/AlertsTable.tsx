import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle, Info } from "lucide-react";
import { listen } from "@tauri-apps/api/event";

interface AlertEvent {
  id: number;
  time: string;
  event: string;
  target: string;
  severity: "critical" | "high" | "low" | "info";
}

export default function AlertsTable() {
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);

  useEffect(() => {
    // Listen for clipboard scanning alerts
    const unlistenClipboard = listen("clipboard-url-detected", (event: any) => {
      const payload = event.payload as { url: string };
      setAlerts(prev => {
        const newAlert: AlertEvent = {
          id: Date.now(),
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          event: "Background Clipboard Scan",
          target: payload.url,
          severity: "info",
        };
        return [newAlert, ...prev].slice(0, 50); // Keep last 50
      });
    });

    // Listen for manual scanner threats
    const unlistenThreat = listen("threat-detected", (event: any) => {
      const payload = event.payload as { target: string, reasons: string[] };
      setAlerts(prev => {
        const newAlert: AlertEvent = {
          id: Date.now() + 1,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          event: "Malicious File Blocked",
          target: payload.target,
          severity: "critical",
        };
        return [newAlert, ...prev].slice(0, 50);
      });
    });

    return () => {
      unlistenClipboard.then(f => f());
      unlistenThreat.then(f => f());
    };
  }, []);

  return (
    <div className="glass-panel w-96 p-6 flex flex-col">
      <h3 className="text-lg font-medium text-slate-300 mb-4">Recent Alerts</h3>
      
      <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
        {alerts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-3">
            <CheckCircle className="w-8 h-8 opacity-50" />
            <p className="text-sm">No recent alerts.</p>
          </div>
        ) : (
          alerts.map((alert) => (
            <div key={alert.id} className="bg-white/5 border border-white/5 rounded-lg p-3 hover:bg-white/10 transition-colors animate-in fade-in slide-in-from-top-2">
              <div className="flex justify-between items-start mb-1">
                <span className="text-sm font-medium text-slate-200">{alert.event}</span>
                <SeverityBadge severity={alert.severity} />
              </div>
              <div className="flex justify-between items-center mt-2">
                <span className="text-xs text-slate-400 truncate max-w-[200px]">{alert.target}</span>
                <span className="text-xs text-slate-500">{alert.time}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  if (severity === "critical") {
    return (
      <div className="flex items-center gap-1 bg-danger/20 text-danger border border-danger/30 px-2 py-0.5 rounded text-xs font-semibold">
        <AlertTriangle className="w-3 h-3" /> CRITICAL
      </div>
    );
  }
  if (severity === "high") {
    return (
      <div className="flex items-center gap-1 bg-warning/20 text-warning border border-warning/30 px-2 py-0.5 rounded text-xs font-semibold">
        <AlertTriangle className="w-3 h-3" /> HIGH
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1 bg-slate-500/20 text-slate-300 border border-slate-500/30 px-2 py-0.5 rounded text-xs font-semibold">
      <Info className="w-3 h-3" /> INFO
    </div>
  );
}
