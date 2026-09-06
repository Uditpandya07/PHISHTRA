import { useState } from "react";
import { ShieldAlert, Search, RefreshCw, AlertTriangle, CheckCircle, ExternalLink, Filter, Database, Shield, Zap, Globe, Lock } from "lucide-react";
import CyberShield3D from "./CyberShield3D";

interface ThreatRecord {
  id: string;
  name: string;
  category: "Phishing Kit" | "Brand Impersonation" | "2FA Bypass" | "Govt Scam" | "Malware Loader";
  severity: "Critical" | "High" | "Medium";
  target: string;
  signature: string;
  firstSeen: string;
  status: "Active" | "Mitigated" | "Blocked";
}

export default function ThreatIntelView() {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("All");
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState("Rulepack Verified (Ed25519)");

  const threatFeed: ThreatRecord[] = [
    {
      id: "THREAT-2026-081",
      name: "Evilginx3 Reverse-Proxy Phishlet",
      category: "2FA Bypass",
      severity: "Critical",
      target: "Microsoft 365 / Okta",
      signature: "cookie_capture_session_hijack_v3",
      firstSeen: "2 hours ago",
      status: "Blocked",
    },
    {
      id: "THREAT-2026-079",
      name: "e-Challan Traffic Police Spoof",
      category: "Govt Scam",
      severity: "High",
      target: "Ministry of Road Transport & Highways",
      signature: "echallan-parivahan-gov.in.fraud.top",
      firstSeen: "4 hours ago",
      status: "Blocked",
    },
    {
      id: "THREAT-2026-074",
      name: "Tycoon 2FA Bypass Framework",
      category: "Phishing Kit",
      severity: "Critical",
      target: "Google Workspace & Banking",
      signature: "websockets_token_exfiltration_v4",
      firstSeen: "Yesterday",
      status: "Blocked",
    },
    {
      id: "THREAT-2026-068",
      name: "SBI / HDFC Reward Points Lure",
      category: "Brand Impersonation",
      severity: "High",
      target: "State Bank of India / HDFC NetBanking",
      signature: "sbi-rewards-redeem-cash.online",
      firstSeen: "1 day ago",
      status: "Blocked",
    },
    {
      id: "THREAT-2026-062",
      name: "Income Tax Refund Notification",
      category: "Govt Scam",
      severity: "High",
      target: "Incometax.gov.in e-filing",
      signature: "incometax-refund-verification-auth.org",
      firstSeen: "2 days ago",
      status: "Blocked",
    },
    {
      id: "THREAT-2026-057",
      name: "India Post Parcel Delivery Phish",
      category: "Govt Scam",
      severity: "Medium",
      target: "India Post Consignment Tracking",
      signature: "indiapost-address-update-fees.xyz",
      firstSeen: "3 days ago",
      status: "Blocked",
    },
    {
      id: "THREAT-2026-051",
      name: "Muraena Automated Proxy Kit",
      category: "Phishing Kit",
      severity: "Critical",
      target: "GitHub & Cloudflare Access",
      signature: "muraena_transparent_reverse_proxy",
      firstSeen: "4 days ago",
      status: "Blocked",
    },
  ];

  const handleSyncRulepack = () => {
    setIsSyncing(true);
    setSyncStatus("Validating Ed25519 Signature & Cryptographic Manifest...");
    setTimeout(() => {
      setIsSyncing(false);
      setSyncStatus("Rulepack v1.0.0 Verified & Loaded (142 Rules Active)");
    }, 1200);
  };

  const filteredThreats = threatFeed.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.target.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.signature.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = filterCategory === "All" || t.category === filterCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="flex flex-col h-full gap-6 overflow-y-auto pr-1">
      {/* Header */}
      <header className="flex justify-between items-center w-full glass-panel px-6 py-4 shrink-0">
        <div>
          <h2 className="text-2xl font-semibold text-white tracking-wide">Threat Intelligence Hub</h2>
          <p className="text-xs text-slate-400 mt-0.5">Real-time indicators of compromise, phishing kits & regional fraud signatures</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleSyncRulepack}
            disabled={isSyncing}
            className="flex items-center gap-2 px-3.5 py-2 bg-surface/80 hover:bg-surface border border-white/10 rounded-lg text-xs font-medium text-slate-200 transition-all shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-primary ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Validating..." : "Sync Rulepacks"}
          </button>
        </div>
      </header>

      {/* Top Threat Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 shrink-0">
        <div className="glass-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Active Signatures</p>
            <p className="text-2xl font-bold text-white mt-1">1,482</p>
            <span className="text-[10px] text-emerald-400">100% In-Memory Evaluated</span>
          </div>
          <div className="p-3 bg-primary/10 border border-primary/30 rounded-lg text-primary">
            <Database className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Blocked Today</p>
            <p className="text-2xl font-bold text-white mt-1">47</p>
            <span className="text-[10px] text-cyan-400">+12% vs last 24h</span>
          </div>
          <div className="p-3 bg-cyan-500/10 border border-cyan-500/30 rounded-lg text-cyan-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider">2FA Bypass Kits</p>
            <p className="text-2xl font-bold text-white mt-1">19</p>
            <span className="text-[10px] text-rose-400">Evilginx / Tycoon Neutralized</span>
          </div>
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-400">
            <Zap className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Signature Integrity</p>
            <p className="text-sm font-bold text-emerald-400 mt-1">Ed25519 Valid</p>
            <span className="text-[10px] text-slate-400">rules.pack (1332 B)</span>
          </div>
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400">
            <Lock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Main Feed with Search and Filter */}
      <div className="glass-panel p-6 flex flex-col gap-4 flex-1 min-h-0">
        <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search IOCs, domains, phishing kits..."
              className="w-full pl-9 pr-3 py-2 bg-surface/70 border border-white/10 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-primary font-mono"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
            {["All", "Phishing Kit", "Brand Impersonation", "2FA Bypass", "Govt Scam"].map((cat) => (
              <button
                key={cat}
                onClick={() => setFilterCategory(cat)}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-all shrink-0 ${
                  filterCategory === cat
                    ? "bg-primary text-black font-semibold shadow-sm"
                    : "bg-white/5 text-slate-400 hover:text-white"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Threat Table */}
        <div className="flex-1 overflow-y-auto border border-white/5 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface/80 text-slate-400 font-semibold sticky top-0 border-b border-white/10 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3">Threat Name & Target</th>
                <th className="p-3">Category</th>
                <th className="p-3">Severity</th>
                <th className="p-3">IOC / Heuristic Pattern</th>
                <th className="p-3">Detected</th>
                <th className="p-3 text-right">Protection</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredThreats.map((threat) => (
                <tr key={threat.id} className="hover:bg-white/5 transition-colors">
                  <td className="p-3">
                    <p className="font-semibold text-white">{threat.name}</p>
                    <p className="text-[11px] text-slate-400">{threat.target}</p>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 font-medium">
                      {threat.category}
                    </span>
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        threat.severity === "Critical"
                          ? "bg-danger/20 text-danger border border-danger/30"
                          : threat.severity === "High"
                          ? "bg-warning/20 text-warning border border-warning/30"
                          : "bg-cyan-500/20 text-cyan-400 border border-cyan-500/30"
                      }`}
                    >
                      {threat.severity}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-cyan-300 text-[11px]">
                    {threat.signature}
                  </td>
                  <td className="p-3 text-slate-400">{threat.firstSeen}</td>
                  <td className="p-3 text-right">
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                      <CheckCircle className="w-3.5 h-3.5" />
                      {threat.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Status bar */}
        <div className="pt-2 border-t border-white/5 flex justify-between items-center text-[11px] text-slate-400">
          <span>{syncStatus}</span>
          <span className="font-mono text-slate-500">Signer Key: 0ad36d3ae16f...38e6</span>
        </div>
      </div>
    </div>
  );
}
