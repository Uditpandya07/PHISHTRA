/**
 * WASM detection core barrel export.
 *
 * S7-T3: Load WASM detection core
 *
 * Re-exports all public types and functions from the WASM loader module.
 */

export type {
  ScanResult,
  ScanOutcome,
  WasmStatus,
  RiskDecision,
  RiskLevel,
  RiskAction,
  RiskSignal,
  DecisionReason,
  OverrideRequirement,
  NormalizedUrl,
  ParsedUrl,
  WasmScanError,
  BatchScanEntry,
  BatchScanInput,
  BatchScanEntryResult,
  BatchScanResult,
} from './wasm-types';

export {
  WasmModuleStatus,
  WasmErrorType,
  SCAN_CONTEXT,
  ConfirmationType,
  SignalSource,
} from './wasm-types';

export {
  initWasm,
  resetWasmState,
  scanUrl,
  batchScanUrl,
  getWasmStatus,
  isWasmReady,
  getWasmVersion,
  getDegradationMessage,
  loadPackWasm,
  loadRulesJsonWasm,
  setUserRulesWasm,
  applySignedPackWasm,
  seedPackVersionsWasm,
  getPackVersionsWasm,
  type UserRulesReport,
} from './wasm-loader';


