import { ScanOutcome } from '../wasm/wasm-types';

let nativePort: chrome.runtime.Port | null = null;
let nativePortConnecting = false;
let messageIdCounter = 0;
const pendingRequests = new Map<number, { resolve: (val: any) => void; reject: (err: any) => void }>();

export async function getNativePort(): Promise<chrome.runtime.Port | null> {
  if (nativePort) {
    return nativePort;
  }
  if (nativePortConnecting) {
    // Return null immediately for simplicity if already trying to connect
    return null;
  }
  
  nativePortConnecting = true;
  try {
    nativePort = chrome.runtime.connectNative('com.phishtra.desktop');
    
    nativePort.onMessage.addListener((msg: any) => {
      if (msg && msg.id !== undefined && pendingRequests.has(msg.id)) {
        const p = pendingRequests.get(msg.id)!;
        pendingRequests.delete(msg.id);
        if (msg.type === 'scan_result') {
          p.resolve(msg.result);
        } else {
          p.reject(new Error('Unknown message type'));
        }
      }
    });

    nativePort.onDisconnect.addListener(() => {
      console.warn('[Phishtra] Native messaging port disconnected', chrome.runtime.lastError?.message);
      nativePort = null;
      nativePortConnecting = false;
      // Reject all pending
      for (const p of pendingRequests.values()) {
        p.reject(new Error('Native messaging disconnected'));
      }
      pendingRequests.clear();
    });

    return nativePort;
  } catch (err) {
    console.warn('[Phishtra] Native messaging not available', err);
    nativePortConnecting = false;
    return null;
  }
}

export async function scanUrlNative(url: string, context: number): Promise<ScanOutcome | null> {
  const port = await getNativePort();
  if (!port) {
    return null; // fallback to WASM
  }

  const id = ++messageIdCounter;
  return new Promise((resolve, reject) => {
    pendingRequests.set(id, { resolve, reject });
    port.postMessage({
      id,
      type: 'scan_url',
      url,
      context
    });
    
    // Timeout
    setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        resolve(null); // Timeout -> fallback to WASM
      }
    }, 2000);
  }).then((result: any) => {
    if (!result) return null;
    return {
      ok: true,
      result: result
    } as ScanOutcome;
  }).catch(() => {
    return null; // On error, fallback to WASM
  });
}

export async function syncRulesNative(rules: { pattern: string, action: string }[]): Promise<boolean> {
  const port = await getNativePort();
  if (!port) {
    return false;
  }

  const id = ++messageIdCounter;
  return new Promise((resolve) => {
    pendingRequests.set(id, { resolve, reject: () => resolve(false) });
    port.postMessage({
      id,
      type: 'sync_rules',
      rules
    });
    
    // We don't strictly need a response, but we can resolve true after a short timeout or successful post
    setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        resolve(true); // Assuming successful delivery
      }
    }, 500);
  });
}
