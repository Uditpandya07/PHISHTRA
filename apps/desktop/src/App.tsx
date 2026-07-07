import { useState } from "react";
import { LayoutDashboard, Shield, Search, Settings } from "lucide-react";
import DashboardView from "./components/DashboardView";
import ScannerView from "./components/ScannerView";
import SettingsView from "./components/SettingsView";
import ThreatIntelView from "./components/ThreatIntelView";

function App() {
  const [activeTab, setActiveTab] = useState("Dashboard");

  const renderContent = () => {
    switch (activeTab) {
      case "Dashboard":
        return <DashboardView />;
      case "Manual Scanner":
        return <ScannerView />;
      case "Threat Intel":
        return <ThreatIntelView />;
      case "Settings":
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="flex h-screen bg-background text-slate-200">
      {/* Sidebar */}
      <aside className="w-64 bg-surface/50 border-r border-white/5 flex flex-col items-center py-8">
        <div className="flex items-center gap-3 mb-12 w-full justify-center">
          <img 
            src="/phishtra-logo-wordmark.png" 
            alt="Phishtra Logo" 
            className="h-28 w-auto max-w-[220px] object-contain origin-center mix-blend-screen contrast-150" 
            onError={(e) => e.currentTarget.src = "/phishtra-logo-full.png"} 
          />
        </div>
        <nav className="flex-1 w-full px-4 space-y-2">
          <NavItem icon={<LayoutDashboard />} label="Dashboard" active={activeTab === "Dashboard"} onClick={() => setActiveTab("Dashboard")} />
          <NavItem icon={<Search />} label="Manual Scanner" active={activeTab === "Manual Scanner"} onClick={() => setActiveTab("Manual Scanner")} />
          <NavItem icon={<Shield />} label="Threat Intel" active={activeTab === "Threat Intel"} onClick={() => setActiveTab("Threat Intel")} />
        </nav>
        <div className="w-full px-4 mt-auto">
          <NavItem icon={<Settings />} label="Settings" active={activeTab === "Settings"} onClick={() => setActiveTab("Settings")} />
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-full overflow-hidden p-8 gap-6 bg-[#030712]">
        {renderContent()}
      </main>
    </div>
  );
}

function NavItem({ icon, label, active = false, onClick }: { icon: React.ReactNode; label: string; active?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-300 ${
        active
          ? "bg-primary/10 text-primary border border-primary/20 shadow-[0_0_15px_rgba(6,182,212,0.15)]"
          : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
      }`}
    >
      <div className={active ? "text-primary" : ""}>{icon}</div>
      <span className="font-medium">{label}</span>
    </button>
  );
}

export default App;
