import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Search, File as FileIcon, AlertTriangle, CheckCircle, Shield, Loader2, Globe, ShieldAlert, Zap, Lock, ShieldCheck } from "lucide-react";
import CyberShield3D from "./CyberShield3D";

interface FileScanResult {
  file_path: string;
  hash: string;
  size: number;
  entropy: number;
  suspicious: boolean;
  reasons: string[];
}

interface UrlScanResult {
  url: string;
  risk_level: string;
  risk_score: number;
  action: string;
  reasons: string[];
  matched_rules: string[];
  features: Record<string, string>;
}

export default function ScannerView() {
  const [activeTab, setActiveTab] = useState<"url" | "file">("url");

  // URL Scan state
  const [urlInput, setUrlInput] = useState("");
  const [urlResult, setUrlResult] = useState<UrlScanResult | null>(null);
  const [isUrlScanning, setIsUrlScanning] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // File Scan state
  const [fileResult, setFileResult] = useState<FileScanResult | null>(null);
  const [isFileScanning, setIsFileScanning] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const sampleUrls = [
    { label: "Legitimate (Google)", url: "https://www.google.com/search?q=phishtra" },
    { label: "IP Literal Attack", url: "http://192.168.1.100/login/bank" },
    { label: "IDN Homograph Scam", url: "https://xn--pple-43d.com/secure-login" },
    { label: "Credential Phish", url: "http://admin:password@verify-account-sbi.net/auth" },
    { label: "Suspicious Subdomain", url: "https://secure-login.paypal.com.verify-billing.xyz/signin" },
  ];

  const handleScanUrl = async (targetUrl?: string) => {
    const toScan = targetUrl || urlInput.trim();
    if (!toScan) return;
    try {
      setIsUrlScanning(true);
      setUrlError(null);
      setUrlResult(null);

      const res = await invoke<UrlScanResult>("scan_url_cmd", { url: toScan });
      setUrlResult(res);
      setUrlInput(toScan);
    } catch (err: any) {
      setUrlError(err.toString());
    } finally {
      setIsUrlScanning(false);
    }
  };

  const handleSelectFile = async () => {
    try {
      const selectedPath = await open({
        multiple: false,
        title: "Select Suspicious File to Inspect",
      });

      if (selectedPath) {
        setIsFileScanning(true);
        setFileError(null);
        setFileResult(null);

        const res = await invoke<FileScanResult>("scan_file_cmd", { path: selectedPath });
        setFileResult(res);
      }
    } catch (err: any) {
      setFileError(err.toString());
    } finally {
      setIsFileScanning(false);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const getShieldStatus = () => {
    if (isUrlScanning || isFileScanning) return "scanning";
    if (urlResult) {
      if (urlResult.risk_level === "Critical" || urlResult.risk_level === "High") return "danger";
      if (urlResult.risk_level === "Medium") return "warning";
      return "safe";
    }
    if (fileResult) {
      return fileResult.suspicious ? "danger" : "safe";
    }
    return "safe";
  };

  return (
    <div className="flex flex-col h-full gap-6 overflow-y-auto pr-1">
      {/* Header */}
      <header className="flex justify-between items-center w-full glass-panel px-6 py-4 shrink-0">
        <div>
          <h2 className="text-2xl font-semibold text-white tracking-wide">Deep Security Inspector</h2>
          <p className="text-xs text-slate-400 mt-0.5">Real-time local deterministic zero-trust scanning engine</p>
        </div>
        <div className="flex items-center gap-2 bg-surface/80 p-1 rounded-lg border border-white/10">
          <button
            onClick={() => setActiveTab("url")}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
              activeTab === "url"
                ? "bg-primary text-black font-semibold shadow-[0_0_12px_rgba(6,182,212,0.4)]"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Globe className="w-4 h-4" />
            URL & Domain
          </button>
          <button
            onClick={() => setActiveTab("file")}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${
              activeTab === "file"
                ? "bg-primary text-black font-semibold shadow-[0_0_12px_rgba(6,182,212,0.4)]"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <FileIcon className="w-4 h-4" />
            Binary & Entropy
          </button>
        </div>
      </header>

      {/* Main Inspection Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 min-h-0">
        {/* Left 2 Cols: Interactive Scanner */}
        <div className="lg:col-span-2 glass-panel p-6 flex flex-col gap-6 overflow-y-auto">
          {activeTab === "url" ? (
            <>
              <div>
                <h3 className="text-lg font-medium text-white mb-1">Zero-Trust URL & Domain Analyzer</h3>
                <p className="text-xs text-slate-400">
                  Inspects lexical patterns, homoglyphs, DNS tunneling markers, credential stuffing, and brand impersonation using the 9-crate core engine.
                </p>
              </div>

              {/* Input Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleScanUrl();
                }}
                className="flex gap-3"
              >
                <div className="relative flex-1">
                  <Globe className="w-5 h-5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Enter suspicious URL (e.g. https://verify-bank.com/login)..."
                    className="w-full pl-10 pr-4 py-3 bg-surface/70 border border-white/10 rounded-lg text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isUrlScanning || !urlInput.trim()}
                  className="px-6 py-3 bg-primary text-black font-semibold text-sm rounded-lg hover:bg-cyan-400 transition-all disabled:opacity-50 flex items-center gap-2 shrink-0 shadow-[0_0_15px_rgba(6,182,212,0.3)]"
                >
                  {isUrlScanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Scan Target
                </button>
              </form>

              {/* Sample Quick Targets */}
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-xs text-slate-400 font-medium">Test Presets:</span>
                {sampleUrls.map((preset, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleScanUrl(preset.url)}
                    className="text-xs px-2.5 py-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-slate-300 transition-all font-mono"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* URL Error */}
              {urlError && (
                <div className="p-4 bg-danger/10 border border-danger/30 rounded-lg flex items-center gap-3 text-danger text-sm">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <span>{urlError}</span>
                </div>
              )}

              {/* URL Result Card */}
              {urlResult && (
                <div className="flex-1 bg-surface/50 border border-white/10 rounded-xl p-5 flex flex-col gap-4 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between pb-3 border-b border-white/10">
                    <div className="flex items-center gap-3">
                      {urlResult.risk_level === "Critical" || urlResult.risk_level === "High" ? (
                        <div className="p-2 bg-danger/20 border border-danger/40 rounded-lg text-danger">
                          <ShieldAlert className="w-6 h-6" />
                        </div>
                      ) : urlResult.risk_level === "Medium" ? (
                        <div className="p-2 bg-warning/20 border border-warning/40 rounded-lg text-warning">
                          <AlertTriangle className="w-6 h-6" />
                        </div>
                      ) : (
                        <div className="p-2 bg-success/20 border border-success/40 rounded-lg text-success">
                          <ShieldCheck className="w-6 h-6" />
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-bold text-white uppercase tracking-wider">{urlResult.risk_level} RISK</span>
                          <span className="text-xs px-2 py-0.5 rounded bg-white/10 text-slate-300 font-mono">
                            Action: {urlResult.action}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-400 truncate max-w-md">{urlResult.url}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-2xl font-bold text-primary font-mono">
                        {(urlResult.risk_score * 100).toFixed(0)}%
                      </span>
                      <p className="text-[10px] text-slate-400 uppercase">Threat Confidence</p>
                    </div>
                  </div>

                  {/* Signals / Reasons */}
                  <div>
                    <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">Detection Signals</h4>
                    {urlResult.reasons.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {urlResult.reasons.map((r, i) => (
                          <span key={i} className="text-xs px-2 py-1 bg-danger/10 border border-danger/30 text-rose-300 rounded font-mono">
                            {r}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-success flex items-center gap-1.5">
                        <CheckCircle className="w-3.5 h-3.5" /> No malicious heuristics triggered.
                      </p>
                    )}
                  </div>

                  {/* Extracted Features */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/5">
                    {Object.entries(urlResult.features).map(([k, v]) => (
                      <div key={k} className="bg-black/30 p-2 rounded border border-white/5">
                        <p className="text-[10px] text-slate-400 uppercase tracking-wider">{k.replace("_", " ")}</p>
                        <p className="text-xs font-mono text-white font-semibold">{v}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <h3 className="text-lg font-medium text-white mb-1">Cryptographic & Binary Entropy Inspector</h3>
                <p className="text-xs text-slate-400">
                  Calculates Shannon entropy, Blake3 cryptographic digest, and detects obfuscated/packed binary payloads locally.
                </p>
              </div>

              <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-white/10 rounded-xl bg-surface/30 hover:bg-surface/50 transition-all">
                <FileIcon className="w-12 h-12 text-primary/70 mb-3" />
                <p className="text-sm font-medium text-white mb-1">Select an executable, installer, or document</p>
                <p className="text-xs text-slate-400 mb-4">Executes 100% offline with zero data upload</p>
                <button
                  onClick={handleSelectFile}
                  disabled={isFileScanning}
                  className="px-6 py-2.5 bg-primary text-black font-semibold text-sm rounded-lg hover:bg-cyan-400 transition-all flex items-center gap-2 shadow-[0_0_15px_rgba(6,182,212,0.3)]"
                >
                  {isFileScanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Browse File
                </button>
              </div>

              {fileError && (
                <div className="p-4 bg-danger/10 border border-danger/30 rounded-lg flex items-center gap-3 text-danger text-sm">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <span>{fileError}</span>
                </div>
              )}

              {fileResult && (
                <div className="bg-surface/50 border border-white/10 rounded-xl p-5 flex flex-col gap-4 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between pb-3 border-b border-white/10">
                    <div>
                      <h4 className="text-base font-bold text-white">{fileResult.suspicious ? "SUSPICIOUS BINARY" : "CLEAN FILE"}</h4>
                      <p className="text-xs font-mono text-slate-400 truncate max-w-md">{fileResult.file_path}</p>
                    </div>
                    <span className={`px-3 py-1 text-xs font-bold rounded-full ${fileResult.suspicious ? "bg-danger/20 text-danger border border-danger/40" : "bg-success/20 text-success border border-success/40"}`}>
                      {fileResult.suspicious ? "FLAGGED" : "VERIFIED"}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-black/30 p-2.5 rounded border border-white/5">
                      <p className="text-[10px] text-slate-400 uppercase">Entropy</p>
                      <p className="text-sm font-mono text-white font-bold">{fileResult.entropy.toFixed(3)} / 8.0</p>
                    </div>
                    <div className="bg-black/30 p-2.5 rounded border border-white/5">
                      <p className="text-[10px] text-slate-400 uppercase">Size</p>
                      <p className="text-sm font-mono text-white font-bold">{formatSize(fileResult.size)}</p>
                    </div>
                    <div className="bg-black/30 p-2.5 rounded border border-white/5">
                      <p className="text-[10px] text-slate-400 uppercase">Blake3 Hash</p>
                      <p className="text-xs font-mono text-white truncate font-bold">{fileResult.hash.substring(0, 12)}...</p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right 1 Col: 3D Shield & Core Engine Status */}
        <div className="glass-panel p-6 flex flex-col items-center justify-between text-center">
          <div className="w-full">
            <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-1">Defense Shield Engine</h3>
            <p className="text-xs text-slate-400">Deterministic Offline Rule Evaluation</p>
          </div>

          <div className="my-auto py-4">
            <CyberShield3D status={getShieldStatus()} size={220} />
            <div className="mt-4">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                getShieldStatus() === "danger"
                  ? "bg-danger/20 text-danger border border-danger/40"
                  : getShieldStatus() === "warning"
                  ? "bg-warning/20 text-warning border border-warning/40"
                  : "bg-success/20 text-success border border-success/40"
              }`}>
                <Zap className="w-3.5 h-3.5" />
                {getShieldStatus() === "danger" ? "Threat Block Active" : getShieldStatus() === "scanning" ? "Inspecting Target" : "Real-Time Guard Enabled"}
              </span>
            </div>
          </div>

          <div className="w-full pt-4 border-t border-white/5 text-left text-xs space-y-2">
            <div className="flex justify-between text-slate-400">
              <span>Rulepack Version</span>
              <span className="font-mono text-white">v1.0.0 (Ed25519)</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Zero-Network Isolation</span>
              <span className="font-mono text-emerald-400 flex items-center gap-1">
                <Lock className="w-3 h-3" /> Enforced (100% Offline)
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>In-Memory Latency</span>
              <span className="font-mono text-cyan-400">&lt; 0.85 ms</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
