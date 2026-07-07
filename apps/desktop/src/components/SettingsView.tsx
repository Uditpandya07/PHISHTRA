import { useState } from "react";
import { Shield, HardDrive, Bell, User, Clock, Lock } from "lucide-react";

export default function SettingsView() {
  const [telemetryEnabled, setTelemetryEnabled] = useState(true);
  const [clipboardScannerEnabled, setClipboardScannerEnabled] = useState(true);

  return (
    <div className="flex flex-col h-full gap-6 overflow-y-auto pr-2 custom-scrollbar">
      <header className="flex justify-between items-center w-full glass-panel px-6 py-4 shrink-0">
        <h2 className="text-2xl font-semibold text-white tracking-wide">Security Settings</h2>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-6">
        {/* Protection Module */}
        <div className="glass-panel p-6 flex flex-col gap-6">
          <div className="flex items-center gap-3 border-b border-white/5 pb-4">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Shield className="w-5 h-5 text-primary" />
            </div>
            <h3 className="text-xl font-medium text-white">Active Protection</h3>
          </div>
          
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-slate-200 font-medium">Real-time Telemetry</h4>
                <p className="text-sm text-slate-400">Continuous monitoring of hardware metrics</p>
              </div>
              <div 
                onClick={() => setTelemetryEnabled(!telemetryEnabled)}
                className={`w-12 h-6 rounded-full relative cursor-pointer transition-colors duration-300 ${telemetryEnabled ? 'bg-primary' : 'bg-slate-600'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-all duration-300 shadow-sm ${telemetryEnabled ? 'right-1' : 'left-1'}`} />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-slate-200 font-medium">Background Clipboard Scanner</h4>
                <p className="text-sm text-slate-400">Detects malicious URLs in clipboard</p>
              </div>
              <div 
                onClick={() => setClipboardScannerEnabled(!clipboardScannerEnabled)}
                className={`w-12 h-6 rounded-full relative cursor-pointer transition-colors duration-300 ${clipboardScannerEnabled ? 'bg-primary' : 'bg-slate-600'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-all duration-300 shadow-sm ${clipboardScannerEnabled ? 'right-1' : 'left-1'}`} />
              </div>
            </div>
          </div>
        </div>

        {/* License & Account Module */}
        <div className="glass-panel p-6 flex flex-col gap-6">
          <div className="flex items-center gap-3 border-b border-white/5 pb-4">
            <div className="p-2 bg-accent/10 rounded-lg">
              <Lock className="w-5 h-5 text-accent" />
            </div>
            <h3 className="text-xl font-medium text-white">License & Identity</h3>
          </div>
          
          <div className="space-y-6">
            <div className="flex items-center gap-4 bg-surface/50 p-4 rounded-xl border border-white/5">
              <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center border border-accent/30">
                <User className="w-6 h-6 text-accent" />
              </div>
              <div className="flex-1">
                <h4 className="text-white font-medium">Administrator</h4>
                <p className="text-sm text-success">Local System Account</p>
              </div>
            </div>
            
            <div className="flex items-center gap-4 p-4 rounded-xl border border-white/5 bg-gradient-to-r from-success/5 to-transparent">
              <Clock className="w-6 h-6 text-success" />
              <div>
                <h4 className="text-slate-200 font-medium">Trial License Active</h4>
                <p className="text-sm text-slate-400">30 days remaining in your free trial.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
