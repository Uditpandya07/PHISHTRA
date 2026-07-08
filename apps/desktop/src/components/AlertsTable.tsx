import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle, Info } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { message } from "@tauri-apps/plugin-dialog";

interface AlertEvent {
  id: number;
  time: string;
  event: string;
  target: string;
  severity: "critical" | "high" | "low" | "info";
  reasons?: string[];
}

export default function AlertsTable() {
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<AlertEvent | null>(null);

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
          event: payload.target === "Clipboard Text" ? "Malicious Clipboard Blocked" : "Malicious File Blocked",
          target: payload.target,
          severity: "critical",
          reasons: payload.reasons,
        };
        return [newAlert, ...prev].slice(0, 50);
      });
    });

    return () => {
      unlistenClipboard.then(f => f());
      unlistenThreat.then(f => f());
    };
  }, []);

  const handleAlertClick = (alert: AlertEvent) => {
    setSelectedAlert(alert);
  };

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
            <div 
              key={alert.id} 
              onClick={() => handleAlertClick(alert)}
              className="bg-white/5 border border-white/5 rounded-lg p-3 hover:bg-white/10 transition-colors animate-in fade-in slide-in-from-top-2 cursor-pointer"
            >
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

      {selectedAlert && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-[#0f172a]/90 border border-slate-700/50 rounded-xl p-6 max-w-lg w-full shadow-2xl animate-in zoom-in-95 mx-4">
            <div className="flex justify-between items-start mb-4">
              <h2 className="text-xl font-semibold text-white">Alert Details</h2>
              <button onClick={() => setSelectedAlert(null)} className="text-slate-400 hover:text-white transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
            
            <div className="space-y-4">
              <div>
                <div className="text-sm text-slate-400 mb-1">Event Type</div>
                <div className="text-slate-200 font-medium">{selectedAlert.event}</div>
              </div>
              
              <div>
                <div className="text-sm text-slate-400 mb-1">Target</div>
                <div className="text-slate-200 break-all bg-black/30 p-3 rounded-lg border border-white/5 font-mono text-sm max-h-40 overflow-y-auto custom-scrollbar shadow-inner">
                  {selectedAlert.target}
                </div>
              </div>

              <div>
                <div className="text-sm text-slate-400 mb-1">Severity & Time</div>
                <div className="flex items-center gap-3">
                  <SeverityBadge severity={selectedAlert.severity} />
                  <span className="text-sm text-slate-400">{selectedAlert.time}</span>
                </div>
              </div>

              {selectedAlert.reasons && selectedAlert.reasons.length > 0 ? (
                <div className="mt-4 p-4 rounded-lg bg-danger/10 border border-danger/20">
                  <div className="flex items-center gap-2 text-danger font-semibold mb-2">
                    <AlertTriangle className="w-4 h-4" />
                    Threat Explanation
                  </div>
                  <ul className="list-disc list-inside text-sm text-slate-300 space-y-2">
                    {selectedAlert.reasons.map((reason, i) => (
                      <li key={i} className="leading-relaxed">{reason}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="mt-4 p-4 rounded-lg bg-slate-800/50 border border-slate-700/50">
                  <div className="flex items-center gap-2 text-slate-300 font-semibold mb-2">
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    Analysis Result
                  </div>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    This item was scanned by the master algorithm and no threats were found. It has been marked as benign and safe to proceed.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <button 
                onClick={() => setSelectedAlert(null)}
                className="px-5 py-2.5 bg-primary/20 hover:bg-primary/30 text-primary border border-primary/30 rounded-lg transition-colors font-medium text-sm flex items-center gap-2"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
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
