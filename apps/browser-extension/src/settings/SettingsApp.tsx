import React, { useState, useEffect } from 'react';
import { 
  Shield, ToggleLeft, ToggleRight, Trash2, Search, Plus, Terminal, 
  Key, FileDown, ChevronDown, ChevronUp, Sun, Moon, ShieldCheck
} from 'lucide-react';
import { getActiveTheme, setActiveTheme } from '../shared/theme-utils';
import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';
import { activateLicense, removeStoredLicenseKey, clearLicenseCache } from '../shared/license-client';
import { SCAN_MESSAGE_TYPES } from '../shared/messages';
import type { GetHistoryPageResponse, HistoryPageEntry, PackImportResponse } from '../shared/messages';
import { getUserRules, addUserRule, removeUserRule } from '../storage/user-rules';
import { getCrashReports, clearCrashReports } from '../shared/diagnostics';

interface SettingsAppProps {
  isInline?: boolean;
}

export const SettingsApp: React.FC<SettingsAppProps> = ({ isInline = false }) => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Config State
  const [scanEnabled, setScanEnabled] = useState(true);
  const [autoScanPages, setAutoScanPages] = useState(true);
  const [autoScanLinks, setAutoScanLinks] = useState(true);
  const [recordHistory, setRecordHistory] = useState(true);
  const [enableNotifications, setEnableNotifications] = useState(false);
  const [enableContentScript, setEnableContentScript] = useState(true);

  // User Rules State
  const [userRules, setUserRules] = useState<Array<{ domain: string; type: 'allow' | 'block' }>>([]);
  const [rulesSearch, setRulesSearch] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newRuleType, setNewRuleType] = useState<'allow' | 'block'>('allow');
  const [rulesFeedback, setRulesFeedback] = useState<string | null>(null);

  // History State
  const [historyPage, setHistoryPage] = useState(0);
  const [historyEntries, setHistoryEntries] = useState<ReadonlyArray<HistoryPageEntry>>([]);
  const [historyTotalPages, setHistoryTotalPages] = useState(0);
  const [historySearch, setHistorySearch] = useState('');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Set<string>>(new Set());
  const [historyLoading, setHistoryLoading] = useState(false);

  // Licensing State
  const [licenseResult, setLicenseResult] = useState<LicenseValidationResult | null>(null);
  const [activationKey, setActivationKey] = useState('');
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
    // Load theme
    getActiveTheme().then((t) => {
      setTheme(t);
      applyThemeToBody(t);
    });

    // Load config
    chrome.storage.local.get('phishtra_scanner_config', (res) => {
      const config = res.phishtra_scanner_config || {};
      setScanEnabled(config.scanEnabled !== false);
      setAutoScanPages(config.autoScanPages !== false);
      setAutoScanLinks(config.autoScanLinks !== false);
      setRecordHistory(config.recordHistory !== false);
      setEnableNotifications(!!config.enableNotifications);
      setEnableContentScript(config.enableContentScript !== false);
    });

    // Load user rules
    loadRules();

    // Load license status
    chrome.storage.local.get('pg_license_cache', (res) => {
      const cache = res.pg_license_cache;
      if (cache) {
        setLicenseResult({
          state: cache.state,
          days_remaining: cache.days_remaining,
          product_tier: cache.product_tier,
          message: cache.message,
        });
      } else {
        // Fallback default
        setLicenseResult({
          state: LicenseState.Licensed,
          days_remaining: 365,
          product_tier: 'pro',
          message: 'Active license.',
        });
      }
    });

    // Load history page 0
    fetchHistory(0);

    // Load crashes count
    getCrashReports().then((c) => setCrashLogs(c || []));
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
    chrome.storage.local.get('phishtra_scanner_config', (res) => {
      const current = res.phishtra_scanner_config || {};
      const updated = { ...current, [key]: val };
      chrome.storage.local.set({ phishtra_scanner_config: updated });
    });
  };

  // User rules handlers
  const loadRules = async () => {
    try {
      const rulesMap = await getUserRules();
      const list = Object.entries(rulesMap).map(([domain, ruleType]) => ({
        domain,
        type: ruleType as unknown as 'allow' | 'block'
      }));
      setUserRules(list);
    } catch {
      setUserRules([]);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const domain = newDomain.trim().toLowerCase();
    if (!domain) return;

    try {
      await addUserRule(domain, newRuleType);
      setNewDomain('');
      await loadRules();
      setRulesFeedback(`Successfully added ${newRuleType} rule for ${domain}.`);
    } catch {
      setRulesFeedback('Failed to add rule.');
    }
    setTimeout(() => setRulesFeedback(null), 3000);
  };

  const handleRemoveRule = async (domain: string) => {
    try {
      await removeUserRule(domain);
      await loadRules();
      setRulesFeedback(`Removed rule for ${domain}.`);
    } catch {
      setRulesFeedback('Failed to remove rule.');
    }
    setTimeout(() => setRulesFeedback(null), 3000);
  };

  // History pager
  const fetchHistory = async (page: number) => {
    setHistoryLoading(true);
    chrome.runtime.sendMessage({
      type: SCAN_MESSAGE_TYPES.GET_HISTORY_PAGE,
      version: '1.0',
      page,
      pageSize: 10
    }, (response: GetHistoryPageResponse) => {
      setHistoryLoading(false);
      if (response && response.success) {
        setHistoryEntries(response.entries || []);
        setHistoryTotalPages(response.totalPages);
        setHistoryPage(response.page);
      }
    });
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

  // License handlers
  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activationKey.trim()) return;

    try {
      setLicenseFeedback('Validating key with server...');
      const res = await activateLicense(activationKey.trim());
      if (res.success) {
        setLicenseResult({
          state: res.state,
          days_remaining: res.days_remaining,
          product_tier: res.product_tier,
          message: res.message,
        });
        setLicenseFeedback('License successfully activated!');
        setActivationKey('');
      } else {
        setLicenseFeedback(`Activation failed: ${res.message}`);
      }
    } catch (err) {
      setLicenseFeedback(err instanceof Error ? err.message : 'Activation error');
    }
    setTimeout(() => setLicenseFeedback(null), 5000);
  };

  const handleDeactivate = async () => {
    try {
      setLicenseFeedback('Deactivating device...');
      await removeStoredLicenseKey();
      await clearLicenseCache();
      setLicenseResult({
        state: LicenseState.Unlicensed,
        days_remaining: 0,
        product_tier: 'free',
        message: 'No active license key.',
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
      a.download = `Phishtra-diagnostics-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      
      URL.revokeObjectURL(url);
      setDiagFeedback('Export completed.');
    } catch {
      setDiagFeedback('Export failed.');
    }
    setTimeout(() => setDiagFeedback(null), 3000);
  };

  const handleClearCrashes = async () => {
    await clearCrashReports();
    setCrashLogs([]);
    setDiagFeedback('Crash reports purged.');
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
            setPackFeedback('Pack signature validated successfully. Ready to activate.');
          } else {
            setVerificationSteps(response.verificationSteps || []);
            setPackFeedbackType('error');
            setPackFeedback(response.error || 'Signature check failed. Pack is unsigned or compromised.');
          }
        });
      } catch {
        setPackFeedbackType('error');
        setPackFeedback('Invalid JSON file format.');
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
        setPackFeedback(`Pack "${response.packMetadata?.pack_id}" activated successfully.`);
        setPackMetadata(null);
      } else {
        setPackFeedbackType('error');
        setPackFeedback(response.error || 'Activation failed.');
      }
    });
  };

  const filteredRules = userRules.filter((r) => 
    r.domain.toLowerCase().includes(rulesSearch.toLowerCase())
  );

  const filteredHistory = historyEntries.filter((h) =>
    h.normalizedHost.toLowerCase().includes(historySearch.toLowerCase())
  );

  return (
    <div className={`settings-root ${theme}-theme ${isInline ? 'settings-root--inline' : ''}`}>
      {!isInline && (
        <header className="settings-header-bar">
          <div className="settings-header-bar__left">
            <h1 className="settings-header-bar__title">PHISHTRA</h1>
            <span className="settings-header-bar__badge">System Settings</span>
          </div>
          <button 
            className="settings-header-bar__theme-toggle" 
            onClick={handleToggleTheme}
            aria-label="Toggle Theme"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>
      )}

      <div className="settings-bento-grid">
        <section className="bento-card bento-card--double glass-panel">
          <div className="bento-card__header">
            <Shield className="text-cyan" size={20} />
            <h3>Active Shield Core</h3>
          </div>
          <p className="bento-card__description">
            Main configuration triggers for the local WebAssembly heuristics engine.
          </p>

          <div className="bento-settings-list">
            <div className="bento-settings-row">
              <div>
                <h4>Engine Status</h4>
                <p>Toggle main traffic scanner and local analysis.</p>
              </div>
              <button 
                onClick={() => {
                  const next = !scanEnabled;
                  setScanEnabled(next);
                  updateConfig('scanEnabled', next);
                }}
                className="toggle-button"
              >
                {scanEnabled ? <ToggleRight className="text-cyan" size={32} /> : <ToggleLeft className="text-muted" size={32} />}
              </button>
            </div>

            <div className="bento-settings-row">
              <div>
                <h4>Auto-scan Pages</h4>
                <p>Verify tabs proactively during loading.</p>
              </div>
              <button 
                onClick={() => {
                  const next = !autoScanPages;
                  setAutoScanPages(next);
                  updateConfig('autoScanPages', next);
                }}
                className="toggle-button"
              >
                {autoScanPages ? <ToggleRight className="text-cyan" size={32} /> : <ToggleLeft className="text-muted" size={32} />}
              </button>
            </div>

            <div className="bento-settings-row">
              <div>
                <h4>Auto-scan Links</h4>
                <p>Inspect anchor tags on page visits.</p>
              </div>
              <button 
                onClick={() => {
                  const next = !autoScanLinks;
                  setAutoScanLinks(next);
                  updateConfig('autoScanLinks', next);
                }}
                className="toggle-button"
              >
                {autoScanLinks ? <ToggleRight className="text-cyan" size={32} /> : <ToggleLeft className="text-muted" size={32} />}
              </button>
            </div>

            <div className="bento-settings-row">
              <div>
                <h4>Desktop Notifications</h4>
                <p>Send OS alerts on threat detections.</p>
              </div>
              <button 
                onClick={() => {
                  const next = !enableNotifications;
                  setEnableNotifications(next);
                  updateConfig('enableNotifications', next);
                }}
                className="toggle-button"
              >
                {enableNotifications ? <ToggleRight className="text-cyan" size={32} /> : <ToggleLeft className="text-muted" size={32} />}
              </button>
            </div>

            <div className="bento-settings-row">
              <div>
                <h4>Record Scan History</h4>
                <p>Save diagnostic details of page threats locally.</p>
              </div>
              <button 
                onClick={() => {
                  const next = !recordHistory;
                  setRecordHistory(next);
                  updateConfig('recordHistory', next);
                }}
                className="toggle-button"
              >
                {recordHistory ? <ToggleRight className="text-cyan" size={32} /> : <ToggleLeft className="text-muted" size={32} />}
              </button>
            </div>

            <div className="bento-settings-row">
              <div>
                <h4>Content Verification</h4>
                <p>Inject real-time heuristics inside loaded tabs.</p>
              </div>
              <button 
                onClick={() => {
                  const next = !enableContentScript;
                  setEnableContentScript(next);
                  updateConfig('enableContentScript', next);
                }}
                className="toggle-button"
              >
                {enableContentScript ? <ToggleRight className="text-cyan" size={32} /> : <ToggleLeft className="text-muted" size={32} />}
              </button>
            </div>
          </div>
        </section>

        <section className="bento-card glass-panel">
          <div className="bento-card__header">
            <Key className="text-cyan" size={20} />
            <h3>License Center</h3>
          </div>
          
          {licenseResult && (
            <div className="license-status-panel">
              <div className="license-status-badge">
                <span className="license-status-badge__tier">{(licenseResult.product_tier || 'free').toUpperCase()} TIER</span>
                <span className="license-status-badge__days">{licenseResult.days_remaining} Days Left</span>
              </div>
              <p className="license-status-panel__message">{licenseResult.message}</p>
            </div>
          )}

          <form onSubmit={handleActivate} className="license-form">
            <input 
              type="text" 
              placeholder="Enter validation key" 
              value={activationKey}
              onChange={(e) => setActivationKey(e.target.value)}
              className="license-form__input"
            />
            <button type="submit" className="pg-btn-primary">Activate</button>
          </form>

          <button onClick={handleDeactivate} className="pg-btn-secondary deact-btn">
            Deactivate Device
          </button>

          {licenseFeedback && <p className="bento-card__feedback">{licenseFeedback}</p>}
        </section>

        <section className="bento-card glass-panel">
          <div className="bento-card__header">
            <ShieldCheck className="text-cyan" size={20} />
            <h3>Rule Overrides</h3>
          </div>
          <p className="bento-card__description">
            Force trust or block specific domains manually.
          </p>

          <form onSubmit={handleAddRule} className="rules-add-form">
            <input 
              type="text" 
              placeholder="example.com"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              className="rules-add-form__input"
            />
            <div className="rules-add-form__row">
              <select 
                value={newRuleType}
                onChange={(e) => setNewRuleType(e.target.value as 'allow' | 'block')}
                className="rules-add-form__select"
              >
                <option value="allow">Allow</option>
                <option value="block">Block</option>
              </select>
              <button type="submit" className="pg-btn-primary">Add</button>
            </div>
          </form>

          {rulesFeedback && <p className="bento-card__feedback">{rulesFeedback}</p>}

          <div className="rules-search">
            <Search size={14} className="rules-search__icon" />
            <input 
              type="text" 
              placeholder="Filter rules..."
              value={rulesSearch}
              onChange={(e) => setRulesSearch(e.target.value)}
              className="rules-search__input"
            />
          </div>

          <div className="rules-list scrollable-list">
            {filteredRules.length > 0 ? (
              filteredRules.map((rule, idx) => (
                <div key={`rule-${idx}`} className="rule-item">
                  <span className={`rule-item__badge rule-item__badge--${rule.type}`}>
                    {rule.type.toUpperCase()}
                  </span>
                  <span className="rule-item__domain">{rule.domain}</span>
                  <button onClick={() => handleRemoveRule(rule.domain)} className="rule-item__delete">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            ) : (
              <p className="empty-list-text">No rules match search</p>
            )}
          </div>
        </section>

        <section className="bento-card bento-card--double glass-panel">
          <div className="bento-card__header">
            <Terminal className="text-cyan" size={20} />
            <h3>Heuristic Logs</h3>
          </div>
          <p className="bento-card__description">
            Chronological log of WebAssembly scans.
          </p>

          <div className="history-search">
            <Search size={14} className="history-search__icon" />
            <input 
              type="text" 
              placeholder="Filter history by host..."
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="history-search__input"
            />
          </div>

          {historyLoading ? (
            <div className="history-loading">Fetching logs...</div>
          ) : (
            <div className="history-timeline scrollable-list">
              {filteredHistory.length > 0 ? (
                filteredHistory.map((entry) => {
                  const isExpanded = expandedHistoryIds.has(entry.id);
                  return (
                    <div key={entry.id} className="history-row">
                      <div className="history-row__summary" onClick={() => toggleHistoryRow(entry.id)}>
                        <span className={`history-row__badge history-row__badge--${entry.riskLevel.toLowerCase()}`}>
                          {entry.riskLevel}
                        </span>
                        <span className="history-row__host">{entry.normalizedHost}</span>
                        <span className="history-row__time">
                          {new Date(entry.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </div>
                      
                      {isExpanded && (
                        <div className="history-row__details">
                          <p><strong>Url:</strong> <a href={entry.displayUrl} target="_blank" rel="noopener noreferrer">{entry.displayUrl}</a></p>
                          <p><strong>Scan Duration:</strong> {entry.scanDurationMs}ms</p>
                          {entry.error && <p className="text-crimson"><strong>Error:</strong> {entry.error}</p>}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="empty-list-text">No scans found</p>
              )}
            </div>
          )}

          {/* History Pagination */}
          {historyTotalPages > 1 && (
            <div className="history-pagination">
              <button 
                disabled={historyPage <= 0} 
                onClick={() => fetchHistory(historyPage - 1)}
                className="pg-btn-secondary"
              >
                Prev
              </button>
              <span>Page {historyPage + 1} of {historyTotalPages}</span>
              <button 
                disabled={historyPage >= historyTotalPages - 1} 
                onClick={() => fetchHistory(historyPage + 1)}
                className="pg-btn-secondary"
              >
                Next
              </button>
            </div>
          )}
        </section>

        {/* Card 5: Core Diagnostics */}
        <section className="bento-card glass-panel">
          <div className="bento-card__header">
            <FileDown className="text-cyan" size={20} />
            <h3>Diagnostics</h3>
          </div>
          <p className="bento-card__description">
            Troubleshoot rules integration and telemetry exports.
          </p>

          <div className="diagnostics-info">
            <div className="diagnostics-info__row">
              <span>Local Logs:</span>
              <strong>{crashLogs.length} Crash Report{crashLogs.length !== 1 ? 's' : ''}</strong>
            </div>
          </div>

          <div className="diagnostics-actions">
            <button onClick={handleExportDiagnostics} className="pg-btn-primary">
              Export (JSON)
            </button>
            <button onClick={handleClearCrashes} className="pg-btn-secondary">
              Clear Logs
            </button>
          </div>

          {diagFeedback && <p className="bento-card__feedback">{diagFeedback}</p>}
        </section>

        {/* Card 6: Rule Pack compiler (Dev Only) */}
        <section className="bento-card glass-panel">
          <div className="bento-card__header">
            <Plus className="text-cyan" size={20} />
            <h3>Signature Pack compiler</h3>
          </div>
          <p className="bento-card__description">
            Sign rules database (.signed.pack) locally for development.
          </p>

          <div className="pack-uploader">
            <input 
              type="file" 
              accept=".signed.pack,.pack,.json" 
              onChange={handleFileChange}
              id="pack-file-input"
              className="pack-uploader__input"
            />
            <label htmlFor="pack-file-input" className="pack-uploader__label">
              Choose Pack File
            </label>
            {packFile && <span className="pack-uploader__file-name">{packFile.name}</span>}
          </div>

          {packLoading && <div className="pack-loading">Verifying cryptographic key...</div>}

          {packMetadata && (
            <div className="pack-metadata">
              <p><strong>Id:</strong> {packMetadata.pack_id}</p>
              <p><strong>Version:</strong> {packMetadata.version}</p>
              <p><strong>Author:</strong> {packMetadata.author}</p>
              <button onClick={handleActivatePack} className="pg-btn-primary activate-pack-btn">
                Activate Pack
              </button>
            </div>
          )}

          {packFeedback && (
            <p className={`bento-card__feedback bento-card__feedback--${packFeedbackType}`}>
              {packFeedback}
            </p>
          )}

          {verificationSteps && verificationSteps.length > 0 && (
            <div className="pack-verification-steps">
              <h4>Verification Steps</h4>
              {verificationSteps.map((step, idx) => (
                <div key={idx} className="verification-step">
                  <span className={`verification-step__status verification-step__status--${step.passed ? 'pass' : 'fail'}`}>
                    {step.passed ? 'PASS' : 'FAIL'}
                  </span>
                  <span className="verification-step__title">{step.check}</span>
                </div>
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  );
};
