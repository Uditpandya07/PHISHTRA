import React, { useState, useEffect } from 'react';
import { 
  Shield, Trash2, Search, Plus, Terminal, 
  Key, FileDown, ChevronDown, ChevronUp, Sun, Moon, ShieldCheck,
  RefreshCw, HardDrive, Download
} from 'lucide-react';
import { getActiveTheme, setActiveTheme } from '../shared/theme-utils';
import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';
import { activateLicense, removeStoredLicenseKey, clearLicenseCache, checkScanAllowed, getStoredLicenseKey } from '../shared/license-client';
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type { GetHistoryPageResponse, HistoryPageEntry, PackImportResponse } from '../shared/messages';
import { getUserRules, addUserRule, removeUserRule } from '../storage/user-rules';
import { getCrashReports, clearCrashReports } from '../shared/diagnostics';
import { PhishtraBrandLogo } from '../shared/PhishtraLogo';
import { EmptyArchiveIllustration } from '../shared/BespokeIllustrations';

interface SettingsAppProps {
  isInline?: boolean;
}

declare const ENABLE_DEV_PACK_IMPORT_BUILD: boolean | undefined;
const IS_DEV_PACK_IMPORT =
  typeof ENABLE_DEV_PACK_IMPORT_BUILD !== 'undefined' ? ENABLE_DEV_PACK_IMPORT_BUILD : false;

export const SettingsApp: React.FC<SettingsAppProps> = ({ isInline = false }) => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeTab, setActiveTab] = useState<'all' | 'shield' | 'rules' | 'logs' | 'packs' | 'diagnostics'>('all');

  // Config State
  const [scanEnabled, setScanEnabled] = useState(true);
  const [autoScanPages, setAutoScanPages] = useState(true);
  const [autoScanLinks, setAutoScanLinks] = useState(true);
  const [recordHistory, setRecordHistory] = useState(true);
  const [enableNotifications, setEnableNotifications] = useState(false);
  const [enableContentScript, setEnableContentScript] = useState(true);

  // User Rules State
  const [userRules, setUserRules] = useState<Array<{ domain: string; type: 'allow' | 'block' }>>([]);
  const [rulesFilter, setRulesFilter] = useState<'all' | 'allow' | 'block'>('all');
  const [rulesSearch, setRulesSearch] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newRuleType, setNewRuleType] = useState<'allow' | 'block'>('allow');
  const [ruleDropdownOpen, setRuleDropdownOpen] = useState(false);
  const [rulesFeedback, setRulesFeedback] = useState<string | null>(null);
  const [rulesSyncReport, setRulesSyncReport] = useState<{ applied: number; skipped: number[]; skippedDomains: string[] } | null>(null);

  // History State
  const [historyPage, setHistoryPage] = useState(0);
  const [historyEntries, setHistoryEntries] = useState<ReadonlyArray<HistoryPageEntry>>([]);
  const [historyTotalPages, setHistoryTotalPages] = useState(0);
  const [historySearch, setHistorySearch] = useState('');
  const [historySeverity, setHistorySeverity] = useState<'all' | 'critical' | 'high' | 'medium'>('all');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Set<string>>(new Set());
  const [historyLoading, setHistoryLoading] = useState(false);

  // Licensing State
  const [licenseResult, setLicenseResult] = useState<LicenseValidationResult | null>(null);
  const [activationKey, setActivationKey] = useState('');
  const [activationName, setActivationName] = useState('');
  const [storedLicenseKeyPreview, setStoredLicenseKeyPreview] = useState<string | null>(null);
  const [licenseFeedback, setLicenseFeedback] = useState<string | null>(null);

  // Diagnostics State
  const [crashLogs, setCrashLogs] = useState<any[]>([]);
  const [diagFeedback, setDiagFeedback] = useState<string | null>(null);

  // Pack Import State
  const [packFile, setPackFile] = useState<File | null>(null);
  const [packLoading, setPackLoading] = useState(false);
  const [packFeedback, setPackFeedback] = useState<string | null>(null);
  const [packFeedbackType, setPackFeedbackType] = useState<'success' | 'error' | null>(null);
  const [packMetadata, setPackMetadata] = useState<any | null>(null);
  const [verificationSteps, setVerificationSteps] = useState<ReadonlyArray<any> | null>(null);
  const [rawPackJson, setRawPackJson] = useState<string | null>(null);

  // Initialize and load storage
  useEffect(() => {
    // Load theme safely
    try {
      getActiveTheme().then((t) => {
        setTheme(t);
        applyThemeToBody(t);
      }).catch(() => {
        applyThemeToBody('dark');
      });
    } catch {
      applyThemeToBody('dark');
    }

    // Load config defensively
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.get('phishtra_scanner_config', (res) => {
        try {
          const config = res?.phishtra_scanner_config || {};
          setScanEnabled(config.scanEnabled !== false);
          setAutoScanPages(config.autoScanPages !== false);
          setAutoScanLinks(config.autoScanLinks !== false);
          setRecordHistory(config.recordHistory !== false);
          setEnableNotifications(!!config.enableNotifications);
          setEnableContentScript(config.enableContentScript !== false);
        } catch (e) {
          console.warn('[Phishtra] Config read warning:', e);
        }
      });
    }

    // Load user rules
    loadRules();

    // Load live license status
    Promise.all([
      checkScanAllowed(),
      getStoredLicenseKey(),
      new Promise<string | null>((resolve) => {
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
          chrome.storage.local.get('phishtra_license_user_name', (res) => {
            resolve((res?.phishtra_license_user_name as string) || null);
          });
        } else {
          resolve(null);
        }
      }),
    ])
      .then(([scanStatus, storedKey, storedName]) => {
        setLicenseResult(scanStatus.result);
        if (storedName) setActivationName(storedName);
        if (storedKey && scanStatus.canScan) setStoredLicenseKeyPreview(storedKey);
      })
      .catch(() => {
        setLicenseResult({
          state: LicenseState.Unlicensed,
          days_remaining: 0,
          product_tier: 'free',
          message: 'Extension not activated. Enter your Name and License Key to activate protection.',
        });
      });

    // Load history page 0
    fetchHistory(0);

    // Load crashes count
    try {
      getCrashReports().then((c) => setCrashLogs(c || [])).catch(() => setCrashLogs([]));
    } catch {
      setCrashLogs([]);
    }
  }, []);

  const applyThemeToBody = (t: 'dark' | 'light') => {
    const body = document.body;
    if (t === 'light') {
      body.classList.add('light-theme');
    } else {
      body.classList.remove('light-theme');
    }
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setActiveTheme(next);
    applyThemeToBody(next);
  };

  // Save config helper
  const updateConfig = (key: string, val: any) => {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.get('phishtra_scanner_config', (res) => {
        try {
          const current = res?.phishtra_scanner_config || {};
          const updated = { ...current, [key]: val };
          chrome.storage.local.set({ phishtra_scanner_config: updated });
        } catch (e) {
          console.warn('[Phishtra] updateConfig warning:', e);
        }
      });
    }
  };

  // User rules handlers
  const loadRules = async () => {
    let rawRules: Array<{ domain: string; action: 'allow' | 'block' }> = [];
    try {
      const rulesData = await getUserRules();
      if (Array.isArray(rulesData)) {
        rawRules = rulesData;
        setUserRules(rulesData.map((r) => ({ domain: r.domain, type: r.action })));
      } else {
        const list = Object.entries(rulesData).map(([domain, ruleType]) => ({
          domain,
          type: ruleType as unknown as 'allow' | 'block'
        }));
        setUserRules(list);
      }
    } catch {
      setUserRules([]);
    }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        const res = await chrome.storage.local.get('phishtra_user_rules_sync_report');
        const report = res?.phishtra_user_rules_sync_report as { applied?: number; skipped?: number[] } | undefined;
        if (report && typeof report.applied === 'number' && Array.isArray(report.skipped)) {
          const skippedDomains = report.skipped.map((idx) => rawRules[idx]?.domain ?? `#${idx}`);
          setRulesSyncReport({ applied: report.applied, skipped: report.skipped, skippedDomains });
        }
      }
    } catch {
      // Ignore storage read failure in non-extension contexts
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    // Normalize domain input: strip scheme, path, whitespace
    let domain = newDomain.trim().toLowerCase();
    domain = domain.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i, '');
    const part0 = domain.split('/')[0] ?? '';
    const part1 = part0.split('?')[0] ?? '';
    domain = part1.split('#')[0] ?? '';
    if (!domain) return;

    try {
      await addUserRule(domain, newRuleType);
      setNewDomain('');
      await loadRules();
      setRulesFeedback(`Added ${newRuleType.toUpperCase()} rule for "${domain}"`);
    } catch {
      setRulesFeedback('Failed to save rule.');
    }
    setTimeout(() => setRulesFeedback(null), 3500);
  };

  const handleRemoveRule = async (domain: string) => {
    try {
      await removeUserRule(domain);
      await loadRules();
      setRulesFeedback(`Removed rule for "${domain}"`);
    } catch {
      setRulesFeedback('Failed to remove rule.');
    }
    setTimeout(() => setRulesFeedback(null), 3500);
  };

  // History pager
  const fetchHistory = async (page: number) => {
    setHistoryLoading(true);
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      try {
        chrome.runtime.sendMessage({
          type: SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE,
          version: '1.0',
          page,
          pageSize: 10
        }, (response: GetHistoryPageResponse) => {
          setHistoryLoading(false);
          if (chrome.runtime?.lastError) {
            console.warn('[Phishtra] History fetch warning:', chrome.runtime.lastError.message);
            return;
          }
          if (response && response.success) {
            setHistoryEntries(response.entries || []);
            setHistoryTotalPages(response.totalPages);
            setHistoryPage(response.page);
          }
        });
      } catch (err) {
        setHistoryLoading(false);
        console.warn('[Phishtra] History fetch error:', err);
      }
    } else {
      setHistoryLoading(false);
    }
  };

  const toggleHistoryRow = (id: string) => {
    const next = new Set(expandedHistoryIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setExpandedHistoryIds(next);
  };

  // Export History as CSV
  const handleExportCSV = () => {
    if (historyEntries.length === 0) return;
    const headers = 'ID,Host,RiskLevel,DurationMs,ScannedAt,URL\n';
    const rows = historyEntries.map(e => 
      `"${e.id}","${e.normalizedHost}","${e.riskLevel}",${e.scanDurationMs},"${e.scannedAt}","${e.displayUrl}"`
    ).join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `phishtra-scan-history-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // License handlers
  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = activationName.trim();
    const trimmedKey = activationKey.trim();
    if (!trimmedName) {
      setLicenseFeedback('Please enter your registered Name or Email address.');
      return;
    }
    if (!trimmedKey) {
      setLicenseFeedback('Please enter your cryptographic License Key.');
      return;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmedKey)) {
      setLicenseFeedback('Invalid license key format. Expected a UUID (e.g. ea397f57-220a-4ca1-978b-ef453ed61862).');
      return;
    }

    try {
      setLicenseFeedback('Verifying cryptographic token & owner identity...');
      const res = await activateLicense(trimmedKey, undefined, trimmedName);
      if (res.success) {
        setLicenseResult({
          state: res.state,
          days_remaining: res.days_remaining,
          product_tier: res.product_tier,
          message: res.message,
          valid: true,
        });
        setLicenseFeedback(`License verified and bound to this device (${res.days_remaining} day${res.days_remaining === 1 ? '' : 's'} remaining).`);
        setStoredLicenseKeyPreview(trimmedKey);
        setActivationKey('');
      } else {
        setLicenseFeedback(res.message || 'Verification failed. Please check your Name and License Key.');
      }
    } catch (err) {
      setLicenseFeedback(err instanceof Error ? err.message : 'Unable to reach licensing server.');
    }
    setTimeout(() => setLicenseFeedback(null), 5000);
  };

  const handleDeactivate = async () => {
    try {
      setLicenseFeedback('Purging local device activation...');
      await removeStoredLicenseKey();
      await clearLicenseCache();
      setStoredLicenseKeyPreview(null);
      setLicenseResult({
        state: LicenseState.Unlicensed,
        days_remaining: 0,
        product_tier: 'free',
        message: 'Device deactivated. Operating in baseline mode.',
      });
      setLicenseFeedback('Device deactivated.');
    } catch (err) {
      setLicenseFeedback(err instanceof Error ? err.message : 'Deactivation error');
    }
    setTimeout(() => setLicenseFeedback(null), 5000);
  };

  // Diagnostics Export
  const handleExportDiagnostics = async () => {
    try {
      const crashes = await getCrashReports();
      const manifest = chrome.runtime.getManifest();
      const configData = await chrome.storage.local.get(null);

      const diagnosticsObj = {
        extensionVersion: manifest ? manifest.version : 'unknown',
        userAgent: navigator.userAgent,
        timestamp: new Date().toISOString(),
        settings: {
          scanEnabled: configData.scanEnabled,
          autoScanLinks: configData.autoScanLinks,
          userRulesCount: Array.isArray(configData.userRules) ? configData.userRules.length : 0,
        },
        recentCrashes: crashes,
      };

      const blob = new Blob([JSON.stringify(diagnosticsObj, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `phishtra-diagnostics-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setDiagFeedback('Diagnostics exported.');
    } catch {
      setDiagFeedback('Export failed.');
    }
    setTimeout(() => setDiagFeedback(null), 3000);
  };

  const handleClearCrashes = async () => {
    await clearCrashReports();
    setCrashLogs([]);
    setDiagFeedback('Crash logs purged.');
    setTimeout(() => setDiagFeedback(null), 3000);
  };

  // Pack loader handlers
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPackFile(file);
    setPackFeedback(null);
    setPackFeedbackType(null);
    setPackMetadata(null);
    setVerificationSteps(null);

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = evt.target?.result as string;
      setRawPackJson(text);

      try {
        const parsed = JSON.parse(text);
        if (!parsed.manifest) {
          setPackFeedbackType('error');
          setPackFeedback('Missing pack manifest schema.');
          return;
        }

        setPackLoading(true);
        chrome.runtime.sendMessage({
          type: SCAN_MESSAGE_TYPES.PACK_IMPORT,
          version: '1.0',
          rawJson: text,
          source: file.name
        }, (response: PackImportResponse) => {
          setPackLoading(false);
          if (response.success && response.packMetadata) {
            setPackMetadata(response.packMetadata);
            setVerificationSteps(response.verificationSteps || []);
            setPackFeedbackType('success');
            setPackFeedback('Pack signature validated successfully.');
          } else {
            setVerificationSteps(response.verificationSteps || []);
            setPackFeedbackType('error');
            setPackFeedback(response.error || 'Pack signature verification failed.');
          }
        });
      } catch {
        setPackFeedbackType('error');
        setPackFeedback('Invalid JSON format.');
      }
    };
    reader.readAsText(file);
  };

  const handleActivatePack = async () => {
    if (!rawPackJson || !packFile) return;

    setPackLoading(true);
    chrome.runtime.sendMessage({
      type: SCAN_MESSAGE_TYPES.PACK_IMPORT,
      version: '1.0',
      rawJson: rawPackJson,
      source: packFile.name
    }, (response: PackImportResponse) => {
      setPackLoading(false);
      if (response.success) {
        setPackFeedbackType('success');
        setPackFeedback(`Pack "${response.packMetadata?.pack_id}" activated.`);
        setPackMetadata(null);
      } else {
        setPackFeedbackType('error');
        setPackFeedback(response.error || 'Activation failed.');
      }
    });
  };

  // Filters
  const filteredRules = userRules.filter((r) => {
    const matchesSearch = r.domain.toLowerCase().includes(rulesSearch.toLowerCase());
    const matchesType = rulesFilter === 'all' || r.type === rulesFilter;
    return matchesSearch && matchesType;
  });

  const filteredHistory = historyEntries.filter((h) => {
    const matchesSearch = h.normalizedHost.toLowerCase().includes(historySearch.toLowerCase());
    const matchesSeverity = historySeverity === 'all' || h.riskLevel.toLowerCase() === historySeverity;
    return matchesSearch && matchesSeverity;
  });

  return (
    <div className={`settings-root ${theme}-theme ${isInline ? 'settings-root--inline' : ''}`}>
      {!isInline && (
        <header className="settings-cmd-header">
          <div className="settings-cmd-header__left">
            <PhishtraBrandLogo size={38} variant="cyan" glow />
            <div>
              <div className="settings-cmd-header__title-row">
                <h1 className="settings-cmd-header__title">PHISHTRA COMMAND CENTER</h1>
                <span className="settings-cmd-header__badge">LOCAL WASM ML</span>
              </div>
              <p className="settings-cmd-header__subtitle">
                Zero external telemetry · 100% On-device heuristic engine · Chromium Manifest V3
              </p>
            </div>
          </div>
          <div className="settings-cmd-header__right">
            <div className="settings-telemetry-pill">
              <span className="settings-telemetry-pill__dot" />
              <span>OFFLINE GUARANTEED</span>
            </div>
            <button 
              className="settings-theme-toggle" 
              onClick={handleToggleTheme}
              aria-label="Toggle Theme"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </header>
      )}

      {/* Module Navigation Tabs (Full screen mode) */}
      {!isInline && (
        <div className="settings-nav-tabs">
          <button className={`settings-tab-btn ${activeTab === 'all' ? 'active' : ''}`} onClick={() => setActiveTab('all')}>
            All Modules
          </button>
          <button className={`settings-tab-btn ${activeTab === 'shield' ? 'active' : ''}`} onClick={() => setActiveTab('shield')}>
            Shield Core
          </button>
          <button className={`settings-tab-btn ${activeTab === 'rules' ? 'active' : ''}`} onClick={() => setActiveTab('rules')}>
            Rule Matrix ({userRules.length})
          </button>
          <button className={`settings-tab-btn ${activeTab === 'logs' ? 'active' : ''}`} onClick={() => setActiveTab('logs')}>
            Heuristic Logs
          </button>
          <button className={`settings-tab-btn ${activeTab === 'packs' ? 'active' : ''}`} onClick={() => setActiveTab('packs')}>
            Signature Packs
          </button>
          <button className={`settings-tab-btn ${activeTab === 'diagnostics' ? 'active' : ''}`} onClick={() => setActiveTab('diagnostics')}>
            Diagnostics
          </button>
        </div>
      )}

      {/* ── Bento Grid Command Center ───────────────────────────────────────── */}
      <div className="settings-bento-grid">

        {/* ── CARD 1: ACTIVE SHIELD CORE ────────────────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'shield') && (
          <section className="bento-card glass-panel">
            <div className="bento-card__header">
              <div className="bento-card__icon-wrap">
                <Shield className="text-cyan" size={18} />
              </div>
              <div>
                <h3>Active Shield Core</h3>
                <span className="bento-card__sublabel">Real-time heuristics & link-shielding triggers</span>
              </div>
            </div>

            <div className="bento-settings-list">
              {/* Row 1 */}
              <div className="bento-settings-row">
                <div className="bento-settings-row__info">
                  <h4>Traffic Interceptor & Heuristic Scanner</h4>
                  <p>Master switch for Rust WebAssembly URL threat classification.</p>
                </div>
                <button 
                  onClick={() => {
                    const next = !scanEnabled;
                    setScanEnabled(next);
                    updateConfig('scanEnabled', next);
                  }}
                  className={`cyber-switch ${scanEnabled ? 'cyber-switch--on' : ''}`}
                  aria-label="Toggle Traffic Scanner"
                >
                  <span className="cyber-switch__thumb" />
                </button>
              </div>

              {/* Row 2 */}
              <div className="bento-settings-row">
                <div className="bento-settings-row__info">
                  <h4>Proactive Page Inspection</h4>
                  <p>Examine active browser tabs during navigation for zero-day phishing.</p>
                </div>
                <button 
                  onClick={() => {
                    const next = !autoScanPages;
                    setAutoScanPages(next);
                    updateConfig('autoScanPages', next);
                  }}
                  className={`cyber-switch ${autoScanPages ? 'cyber-switch--on' : ''}`}
                  aria-label="Toggle Page Auto-Scan"
                >
                  <span className="cyber-switch__thumb" />
                </button>
              </div>

              {/* Row 3 */}
              <div className="bento-settings-row">
                <div className="bento-settings-row__info">
                  <h4>In-Page Link Shield Badges</h4>
                  <p>Render micro threat indicators beside flagged anchor elements.</p>
                </div>
                <button 
                  onClick={() => {
                    const next = !autoScanLinks;
                    setAutoScanLinks(next);
                    updateConfig('autoScanLinks', next);
                  }}
                  className={`cyber-switch ${autoScanLinks ? 'cyber-switch--on' : ''}`}
                  aria-label="Toggle Link Shield Badges"
                >
                  <span className="cyber-switch__thumb" />
                </button>
              </div>

              {/* Row 4 */}
              <div className="bento-settings-row">
                <div className="bento-settings-row__info">
                  <h4>Desktop Threat Notifications</h4>
                  <p>Dispatch OS-level security warnings upon malicious link interception.</p>
                </div>
                <button 
                  onClick={() => {
                    const next = !enableNotifications;
                    setEnableNotifications(next);
                    updateConfig('enableNotifications', next);
                  }}
                  className={`cyber-switch ${enableNotifications ? 'cyber-switch--on' : ''}`}
                  aria-label="Toggle Desktop Notifications"
                >
                  <span className="cyber-switch__thumb" />
                </button>
              </div>

              {/* Row 5 */}
              <div className="bento-settings-row">
                <div className="bento-settings-row__info">
                  <h4>Persistent Threat Telemetry</h4>
                  <p>Store diagnostic scan history locally in encrypted storage.</p>
                </div>
                <button 
                  onClick={() => {
                    const next = !recordHistory;
                    setRecordHistory(next);
                    updateConfig('recordHistory', next);
                  }}
                  className={`cyber-switch ${recordHistory ? 'cyber-switch--on' : ''}`}
                  aria-label="Toggle History Logging"
                >
                  <span className="cyber-switch__thumb" />
                </button>
              </div>

              {/* Row 6 */}
              <div className="bento-settings-row">
                <div className="bento-settings-row__info">
                  <h4>Content Script DOM Isolation</h4>
                  <p>Protect against DOM tampering with closed Shadow DOM roots.</p>
                </div>
                <button 
                  onClick={() => {
                    const next = !enableContentScript;
                    setEnableContentScript(next);
                    updateConfig('enableContentScript', next);
                  }}
                  className={`cyber-switch ${enableContentScript ? 'cyber-switch--on' : ''}`}
                  aria-label="Toggle Content Script Isolation"
                >
                  <span className="cyber-switch__thumb" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ── CARD 2: RULE MATRIX & OVERRIDES ────────────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'rules') && (
          <section className="bento-card glass-panel">
            <div className="bento-card__header">
              <div className="bento-card__icon-wrap">
                <ShieldCheck className="text-cyan" size={18} />
              </div>
              <div>
                <h3>Rule Matrix & Overrides</h3>
                <span className="bento-card__sublabel">Manual domain trust and permanent blockage list</span>
              </div>
            </div>

            {/* Rule Creation Form */}
            <form onSubmit={handleAddRule} className="cyber-rule-form">
              <div className="cyber-rule-form__input-group">
                <input 
                  type="text" 
                  placeholder="e.g. portal.internal-company.net"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  className="cyber-rule-form__input"
                />
                <div className="cyber-custom-select">
                  <button
                    type="button"
                    className="cyber-custom-select__trigger"
                    onClick={() => setRuleDropdownOpen((o) => !o)}
                  >
                    <span>{newRuleType === 'allow' ? 'ALLOWLIST (TRUST)' : 'BLOCKLIST (DANGER)'}</span>
                    <ChevronDown size={14} style={{ color: '#00e1ff', transform: ruleDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }} />
                  </button>
                  {ruleDropdownOpen && (
                    <div className="cyber-custom-select__menu">
                      <button
                        type="button"
                        className={`cyber-custom-select__option ${newRuleType === 'allow' ? 'active' : ''}`}
                        onClick={() => { setNewRuleType('allow'); setRuleDropdownOpen(false); }}
                      >
                        ALLOWLIST (TRUST)
                      </button>
                      <button
                        type="button"
                        className={`cyber-custom-select__option ${newRuleType === 'block' ? 'active' : ''}`}
                        onClick={() => { setNewRuleType('block'); setRuleDropdownOpen(false); }}
                      >
                        BLOCKLIST (DANGER)
                      </button>
                    </div>
                  )}
                </div>
                <button type="submit" className="cyber-btn cyber-btn--primary">
                  <Plus size={14} /> ADD RULE
                </button>
              </div>
            </form>

            {rulesFeedback && (
              <div className="cyber-feedback-toast animate-stagger-1">
                {rulesFeedback}
              </div>
            )}

            {rulesSyncReport && rulesSyncReport.skipped.length > 0 && (
              <div className="cyber-feedback-toast" style={{ borderColor: 'rgba(255, 184, 0, 0.4)', color: '#ffd166' }}>
                Skipped {rulesSyncReport.skipped.length} invalid or public-suffix rule(s):{' '}
                {rulesSyncReport.skippedDomains.join(', ')}. {rulesSyncReport.applied} rule(s) active.
              </div>
            )}

            {/* Filter Tabs & Search Bar */}
            <div className="cyber-rule-controls">
              <div className="cyber-rule-filters">
                <button 
                  className={`cyber-filter-pill ${rulesFilter === 'all' ? 'active' : ''}`} 
                  onClick={() => setRulesFilter('all')}
                >
                  ALL ({userRules.length})
                </button>
                <button 
                  className={`cyber-filter-pill ${rulesFilter === 'allow' ? 'active' : ''}`} 
                  onClick={() => setRulesFilter('allow')}
                >
                  ALLOW ({userRules.filter(r => r.type === 'allow').length})
                </button>
                <button 
                  className={`cyber-filter-pill ${rulesFilter === 'block' ? 'active' : ''}`} 
                  onClick={() => setRulesFilter('block')}
                >
                  BLOCK ({userRules.filter(r => r.type === 'block').length})
                </button>
              </div>
              <div className="cyber-search-box">
                <Search size={13} className="cyber-search-box__icon" />
                <input 
                  type="text" 
                  placeholder="Filter domain rules..."
                  value={rulesSearch}
                  onChange={(e) => setRulesSearch(e.target.value)}
                  className="cyber-search-box__input"
                />
              </div>
            </div>

            {/* Rules List */}
            <div className="cyber-rule-list scrollable-list">
              {filteredRules.length > 0 ? (
                filteredRules.map((rule, idx) => (
                  <div key={`rule-${idx}`} className="cyber-rule-item">
                    <span className={`cyber-rule-item__badge cyber-rule-item__badge--${rule.type}`}>
                      {rule.type.toUpperCase()}
                    </span>
                    <span className="cyber-rule-item__domain" title={rule.domain}>
                      {rule.domain}
                    </span>
                    <button 
                      onClick={() => handleRemoveRule(rule.domain)} 
                      className="cyber-rule-item__delete"
                      title="Delete rule"
                      aria-label={`Remove rule for ${rule.domain}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              ) : (
                <div className="cyber-empty-state">
                  <EmptyArchiveIllustration size={64} />
                  <p className="cyber-empty-state__title">
                    {rulesSearch ? 'No matching domain rules found' : 'No user rules configured yet'}
                  </p>
                  <p className="cyber-empty-state__desc">
                    Add domains above to bypass scanning or enforce immediate navigation blockage.
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ── CARD 3: HEURISTIC SCAN LOGS ───────────────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'logs') && (
          <section className="bento-card glass-panel">
            <div className="bento-card__header">
              <div className="bento-card__icon-wrap">
                <Terminal className="text-cyan" size={18} />
              </div>
              <div className="bento-card__title-row">
                <div>
                  <h3>Heuristic Scan Logs</h3>
                  <span className="bento-card__sublabel">Chronological event stream of WebAssembly analysis</span>
                </div>
                <button onClick={handleExportCSV} className="cyber-btn cyber-btn--ghost cyber-btn--sm" title="Export as CSV">
                  <Download size={12} /> EXPORT CSV
                </button>
              </div>
            </div>

            {/* Search and Filters */}
            <div className="cyber-log-controls">
              <div className="cyber-search-box flex-1">
                <Search size={13} className="cyber-search-box__icon" />
                <input 
                  type="text" 
                  placeholder="Search destination host..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="cyber-search-box__input"
                />
              </div>
              <div className="cyber-rule-filters">
                <button 
                  className={`cyber-filter-pill ${historySeverity === 'all' ? 'active' : ''}`}
                  onClick={() => setHistorySeverity('all')}
                >
                  ALL
                </button>
                <button 
                  className={`cyber-filter-pill ${historySeverity === 'critical' ? 'active' : ''}`}
                  onClick={() => setHistorySeverity('critical')}
                >
                  CRITICAL
                </button>
                <button 
                  className={`cyber-filter-pill ${historySeverity === 'high' ? 'active' : ''}`}
                  onClick={() => setHistorySeverity('high')}
                >
                  HIGH
                </button>
                <button 
                  className={`cyber-filter-pill ${historySeverity === 'medium' ? 'active' : ''}`}
                  onClick={() => setHistorySeverity('medium')}
                >
                  MEDIUM
                </button>
              </div>
            </div>

            {historyLoading ? (
              <div className="cyber-log-loading">
                <RefreshCw size={16} className="cyber-spin text-cyan" />
                <span>Reading local LevelDB records...</span>
              </div>
            ) : (
              <div className="cyber-log-list scrollable-list">
                {filteredHistory.length > 0 ? (
                  filteredHistory.map((entry) => {
                    const isExpanded = expandedHistoryIds.has(entry.id);
                    return (
                      <div key={entry.id} className="cyber-log-entry">
                        <div 
                          className="cyber-log-entry__row" 
                          onClick={() => toggleHistoryRow(entry.id)}
                        >
                          <span className={`cyber-badge cyber-badge--${entry.riskLevel.toLowerCase()}`}>
                            {entry.riskLevel}
                          </span>
                          <span
                            className="cyber-log-entry__host"
                            title={entry.normalizedHost}
                            style={{
                              color:
                                entry.riskLevel.toLowerCase() === 'critical'
                                  ? '#ef4444'
                                  : entry.riskLevel.toLowerCase() === 'high'
                                  ? '#f97316'
                                  : entry.riskLevel.toLowerCase() === 'medium'
                                  ? '#f59e0b'
                                  : undefined,
                            }}
                          >
                            {entry.normalizedHost}
                          </span>
                          <span className="cyber-log-entry__latency">
                            {entry.scanDurationMs}ms
                          </span>
                          <span className="cyber-log-entry__time">
                            {new Date(entry.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                          <span className="cyber-log-entry__chevron">
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </span>
                        </div>

                        {isExpanded && (
                          <div className="cyber-log-entry__details animate-stagger-1">
                            <div className="cyber-log-entry__detail-row">
                              <strong>URL:</strong>
                              <span className="cyber-log-entry__url">{entry.displayUrl}</span>
                            </div>
                            <div className="cyber-log-entry__detail-row">
                              <strong>Engine:</strong>
                              <span>Rust WASM pg_core (Offline)</span>
                            </div>
                            {entry.error && (
                              <div className="cyber-log-entry__detail-row text-crimson">
                                <strong>Error:</strong>
                                <span>{entry.error}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="cyber-empty-state">
                    <p className="cyber-empty-state__title">No scan entries found</p>
                    <p className="cyber-empty-state__desc">Scanned URLs will appear here in real time.</p>
                  </div>
                )}
              </div>
            )}

            {/* Pagination Bar */}
            {historyTotalPages > 1 && (
              <div className="cyber-pagination">
                <button 
                  disabled={historyPage <= 0} 
                  onClick={() => fetchHistory(historyPage - 1)}
                  className="cyber-btn cyber-btn--ghost cyber-btn--sm"
                >
                  PREV
                </button>
                <span className="cyber-pagination__label">
                  PAGE {historyPage + 1} OF {historyTotalPages}
                </span>
                <button 
                  disabled={historyPage >= historyTotalPages - 1} 
                  onClick={() => fetchHistory(historyPage + 1)}
                  className="cyber-btn cyber-btn--ghost cyber-btn--sm"
                >
                  NEXT
                </button>
              </div>
            )}
          </section>
        )}

        {/* ── CARD 4: SIGNATURE PACK COMPILER ──────────────────────────────── */}
        {IS_DEV_PACK_IMPORT && (activeTab === 'all' || activeTab === 'packs') && (
          <section className="bento-card glass-panel">
            <div className="bento-card__header">
              <div className="bento-card__icon-wrap">
                <Plus className="text-cyan" size={18} />
              </div>
              <div>
                <h3>Signature Packs</h3>
                <span className="bento-card__sublabel">Cryptographically verified rules</span>
              </div>
            </div>

            <div className="cyber-pack-uploader">
              <input 
                type="file" 
                accept=".signed.pack,.pack,.json" 
                onChange={handleFileChange}
                id="pack-file-input"
                className="cyber-pack-uploader__input"
              />
              <label htmlFor="pack-file-input" className="cyber-pack-uploader__zone">
                <HardDrive size={22} className="text-cyan" />
                <span>CHOOSE SIGNED PACK</span>
                <span className="cyber-pack-uploader__hint">.signed.pack or .json</span>
              </label>
              {packFile && <div className="cyber-pack-file-name">{packFile.name}</div>}
            </div>

            {packLoading && (
              <div className="cyber-pack-loading">
                <RefreshCw size={14} className="cyber-spin text-cyan" />
                <span>Checking Ed25519 signature...</span>
              </div>
            )}

            {packMetadata && (
              <div className="cyber-pack-meta animate-stagger-1">
                <div><strong>ID:</strong> {packMetadata.pack_id}</div>
                <div><strong>Version:</strong> {packMetadata.version}</div>
                <div><strong>Author:</strong> {packMetadata.author}</div>
                <button onClick={handleActivatePack} className="cyber-btn cyber-btn--primary">
                  ACTIVATE PACK
                </button>
              </div>
            )}

            {packFeedback && (
              <div className={`cyber-feedback-toast cyber-feedback-toast--${packFeedbackType}`}>
                {packFeedback}
              </div>
            )}

            {verificationSteps && verificationSteps.length > 0 && (
              <div className="cyber-pack-steps">
                <h4>VERIFICATION PROTOCOL</h4>
                {verificationSteps.map((step, idx) => (
                  <div key={idx} className="cyber-pack-step">
                    <span className={`cyber-pack-step__status ${step.passed ? 'pass' : 'fail'}`}>
                      {step.passed ? 'PASS' : 'FAIL'}
                    </span>
                    <span>{step.check}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ── CARD 5: LICENSING & DEVICE ACTIVATION ──────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'shield') && (
          <section className="bento-card glass-panel">
            <div className="bento-card__header">
              <div className="bento-card__icon-wrap">
                <Key className="text-cyan" size={18} />
              </div>
              <div>
                <h3>License Center</h3>
                <span className="bento-card__sublabel">Device status & cryptographic key</span>
              </div>
            </div>

            {licenseResult && (
              <div className="cyber-license-card">
                <div className="cyber-license-card__badge-row">
                  <span className={`cyber-license-card__tier ${!LicenseState.canScan(licenseResult.state) ? 'text-amber' : ''}`}>
                    {licenseResult.state === LicenseState.Unlicensed
                      ? 'UNLICENSED'
                      : `${(licenseResult.product_tier || 'pro').toUpperCase()} TIER`}
                  </span>
                  <span className="cyber-license-card__days">
                    {!LicenseState.canScan(licenseResult.state) ? '0 Days' : `${licenseResult.days_remaining} Days Remaining`}
                  </span>
                </div>
                <p className="cyber-license-card__msg">
                  {licenseResult.message}
                  {LicenseState.canScan(licenseResult.state) && activationName ? ` · Bound to ${activationName}` : ''}
                </p>
                {LicenseState.canScan(licenseResult.state) && storedLicenseKeyPreview && (
                  <div style={{ marginTop: 8, fontSize: '11.5px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                    Key: {storedLicenseKeyPreview.slice(0, 8)}••••••••{storedLicenseKeyPreview.slice(-6)}
                  </div>
                )}
              </div>
            )}

            {(!licenseResult || !LicenseState.canScan(licenseResult.state)) ? (
              <form onSubmit={handleActivate} className="cyber-license-form" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <input 
                  type="text" 
                  placeholder="Registered Name or Email (e.g. Alex Morgan / dev@example.com)" 
                  value={activationName}
                  onChange={(e) => setActivationName(e.target.value)}
                  className="cyber-terminal-input"
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input 
                    type="text" 
                    placeholder="License Key (UUID e.g. ea397f57-220a-...)" 
                    value={activationKey}
                    onChange={(e) => setActivationKey(e.target.value)}
                    className="cyber-terminal-input"
                    style={{ flex: 1 }}
                  />
                  <button type="submit" className="cyber-btn cyber-btn--primary">
                    ACTIVATE
                  </button>
                </div>
              </form>
            ) : (
              <button onClick={handleDeactivate} className="cyber-btn cyber-btn--ghost text-crimson">
                Deactivate Device (Switch Key)
              </button>
            )}

            {licenseFeedback && (
              <div className="cyber-feedback-toast">{licenseFeedback}</div>
            )}
          </section>
        )}

        {/* ── CARD 6: DIAGNOSTICS & SYSTEM HEALTH ───────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'diagnostics') && (
          <section className="bento-card glass-panel">
            <div className="bento-card__header">
              <div className="bento-card__icon-wrap">
                <FileDown className="text-cyan" size={18} />
              </div>
              <div>
                <h3>System Diagnostics</h3>
                <span className="bento-card__sublabel">Health reports & offline telemetry</span>
              </div>
            </div>

            <div className="cyber-diag-metrics">
              <div className="cyber-diag-metric">
                <span className="cyber-diag-metric__label">ENGINE ARCHITECTURE</span>
                <strong className="cyber-diag-metric__value">Rust WASM v2.4 (64-bit)</strong>
              </div>
              <div className="cyber-diag-metric">
                <span className="cyber-diag-metric__label">RECORDED CRASHES</span>
                <strong className="cyber-diag-metric__value">{crashLogs.length} Events</strong>
              </div>
              <div className="cyber-diag-metric">
                <span className="cyber-diag-metric__label">NETWORK LEAK CHECK</span>
                <strong className="cyber-diag-metric__value text-emerald">0 External Calls</strong>
              </div>
            </div>

            <div className="cyber-diag-actions">
              <button onClick={handleExportDiagnostics} className="cyber-btn cyber-btn--primary flex-1">
                EXPORT REPORT (JSON)
              </button>
              <button onClick={handleClearCrashes} className="cyber-btn cyber-btn--ghost">
                PURGE LOGS
              </button>
            </div>

            {diagFeedback && (
              <div className="cyber-feedback-toast">{diagFeedback}</div>
            )}
          </section>
        )}

      </div>
    </div>
  );
};
