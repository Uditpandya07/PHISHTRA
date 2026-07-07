import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Search, File as FileIcon, AlertTriangle, CheckCircle, Shield, Loader2 } from "lucide-react";

interface ScanResult {
  file_path: string;
  hash: string;
  size: number;
  entropy: number;
  suspicious: boolean;
  reasons: string[];
}

export default function ScannerView() {
  const [result, setResult] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectFile = async () => {
    try {
      const selectedPath = await open({
        multiple: false,
        title: "Select File to Scan"
      });

      if (selectedPath) {
        setIsScanning(true);
        setError(null);
        setResult(null);

        // Call our Rust scanner
        const res = await invoke<ScanResult>("scan_file_cmd", { path: selectedPath });
        setResult(res);
      }
    } catch (err: any) {
      setError(err.toString());
    } finally {
      setIsScanning(false);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  return (
    <div className="flex flex-col h-full gap-6">
      <header className="flex justify-between items-center w-full glass-panel px-6 py-4">
        <h2 className="text-2xl font-semibold text-white tracking-wide">Manual Scanner</h2>
        <Shield className="w-6 h-6 text-primary opacity-80" />
      </header>

      <div className="glass-panel flex-1 p-10 flex flex-col items-center justify-center relative overflow-hidden">
        {/* Background ambient glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-primary/5 rounded-full blur-[100px] pointer-events-none" />

        <div className="text-center z-10 max-w-xl w-full">
          <div className="mb-8">
            <h3 className="text-3xl font-light text-white mb-2">Deep File Analysis</h3>
            <p className="text-slate-400">
              Select a suspicious file to natively analyze its cryptographic hash and structural entropy. High entropy indicates packed or encrypted executables.
            </p>
          </div>

          {!result && !isScanning && (
            <button
              onClick={handleSelectFile}
              className="group relative inline-flex items-center justify-center px-8 py-4 font-semibold text-white transition-all duration-200 bg-primary/20 border border-primary/50 rounded-lg hover:bg-primary/30 hover:shadow-[0_0_20px_rgba(6,182,212,0.3)] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary"
            >
              <Search className="w-5 h-5 mr-3 group-hover:scale-110 transition-transform" />
              Select File to Scan
            </button>
          )}

          {isScanning && (
            <div className="flex flex-col items-center p-8 bg-surface/50 border border-white/5 rounded-xl">
              <Loader2 className="w-12 h-12 text-primary animate-spin mb-4" />
              <p className="text-lg text-white font-medium">Analyzing file structure...</p>
              <p className="text-sm text-slate-400 mt-1">Calculating Blake3 Hash & Shannon Entropy</p>
            </div>
          )}

          {error && (
            <div className="flex items-center justify-center gap-3 p-4 mt-6 text-danger bg-danger/10 border border-danger/20 rounded-lg">
              <AlertTriangle className="w-5 h-5" />
              <p>{error}</p>
            </div>
          )}

          {result && !isScanning && (
            <div className="w-full text-left bg-surface/60 border border-white/10 rounded-xl overflow-hidden shadow-2xl transition-all duration-500 animate-in fade-in slide-in-from-bottom-4">
              <div className={`p-6 border-b ${result.suspicious ? 'border-danger/30 bg-danger/5' : 'border-success/30 bg-success/5'} flex justify-between items-start`}>
                <div>
                  <h4 className="text-xl font-bold text-white mb-1 flex items-center gap-2">
                    {result.suspicious ? (
                      <><AlertTriangle className="text-danger w-6 h-6" /> Suspicious File Detected</>
                    ) : (
                      <><CheckCircle className="text-success w-6 h-6" /> No Threats Detected</>
                    )}
                  </h4>
                  <p className="text-sm text-slate-300 font-mono break-all">{result.file_path}</p>
                </div>
                <button onClick={() => setResult(null)} className="text-sm text-slate-400 hover:text-white transition-colors underline">Scan Another</button>
              </div>
              
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-background/50 p-4 rounded-lg border border-white/5">
                    <span className="text-xs text-slate-500 uppercase font-bold tracking-wider">File Size</span>
                    <p className="text-lg text-slate-200 mt-1 flex items-center gap-2">
                      <FileIcon className="w-4 h-4 text-slate-400" />
                      {formatSize(result.size)}
                    </p>
                  </div>
                  <div className={`bg-background/50 p-4 rounded-lg border ${result.suspicious ? 'border-danger/30' : 'border-white/5'}`}>
                    <span className="text-xs text-slate-500 uppercase font-bold tracking-wider">Shannon Entropy</span>
                    <p className={`text-lg mt-1 font-mono ${result.suspicious ? 'text-danger' : 'text-slate-200'}`}>
                      {result.entropy.toFixed(3)}
                    </p>
                  </div>
                </div>
                
                {result.suspicious && result.reasons && result.reasons.length > 0 && (
                  <div className="bg-danger/10 p-4 rounded-lg border border-danger/20">
                    <span className="text-xs text-danger uppercase font-bold tracking-wider">Threat Details</span>
                    <ul className="mt-2 space-y-1">
                      {result.reasons.map((reason, idx) => (
                        <li key={idx} className="text-sm text-danger/90 flex items-start gap-2">
                          <span className="mt-1 w-1.5 h-1.5 rounded-full bg-danger shrink-0" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                
                <div className="bg-background/50 p-4 rounded-lg border border-white/5">
                  <span className="text-xs text-slate-500 uppercase font-bold tracking-wider">Blake3 Cryptographic Hash</span>
                  <p className="text-sm text-primary font-mono mt-1 break-all bg-primary/5 p-2 rounded border border-primary/10">
                    {result.hash}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
