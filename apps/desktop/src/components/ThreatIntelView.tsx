import { ShieldAlert, Search } from "lucide-react";

export default function ThreatIntelView() {
  return (
    <div className="flex flex-col h-full gap-6">
      <header className="flex justify-between items-center w-full glass-panel px-6 py-4">
        <h2 className="text-2xl font-semibold text-white tracking-wide">Global Threat Intelligence</h2>
      </header>

      <div className="glass-panel flex-1 p-10 flex flex-col items-center justify-center relative overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-accent/5 rounded-full blur-[100px] pointer-events-none" />

        <div className="text-center z-10 max-w-xl w-full">
          <ShieldAlert className="w-16 h-16 text-accent mx-auto mb-6 opacity-80" />
          <h3 className="text-3xl font-light text-white mb-4">Threat Intelligence Hub</h3>
          <p className="text-slate-400 mb-8 leading-relaxed">
            Connect to the Phishtra cloud to receive real-time updates on emerging threats, zero-day vulnerabilities, and malicious domains. 
          </p>
          
          <div className="inline-flex items-center gap-3 px-6 py-3 bg-surface/50 border border-white/5 rounded-full text-sm text-slate-300">
            <Search className="w-4 h-4 text-primary animate-pulse" />
            Awaiting Cloud Connection...
          </div>
        </div>
      </div>
    </div>
  );
}
