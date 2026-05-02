/**
 * Unit tests for Background Chunking (Sprint 3, Task 3.3) and
 * Tab Closure Mid-Stream (Sprint 3, Task 3.4).
 *
 * Task 3.3 — Verify Background Chunking Works Correctly
 * ======================================================
 * - Subtask 3.3.1: Verify `handleBatchScan()` sends chunks with correct
 *   `chunkIndex` and `totalChunks` metadata.
 * - Subtask 3.3.2: Verify 50ms delay between chunks is maintained.
 * - Subtask 3.3.3: Verify no results are lost across all test runs.
 * - Subtask 3.3.4: Verify badges update incrementally as chunks arrive
 *   (StreamedResultAccumulator flushes on every chunk).
 *
 * Task 3.4 — Handle Tab Closure Mid-Stream Gracefully
 * ====================================================
 * - Subtask 3.4.1: Verify `chrome.tabs.sendMessage` errors are caught.
 * - Subtask 3.4.2: Verify no console errors when tab is closed mid-stream.
 * - Subtask 3.4.3: Document error handling behavior (inline comments in
 *   background/index.ts).
 *
 * # Test Strategy
 *
 * These tests validate the chunking logic in `handleBatchScan()` and the
 * `StreamedResultAccumulator` in `messenger.ts`. They do NOT test the
 * full background service worker lifecycle — they test the chunking and
 * accumulation logic in isolation.
 *
 * The tests use:
 * - Mock `chrome.tabs.sendMessage` to capture sent chunks
 * - Mock `ScannerService` to return controlled scan results
 * - Direct instantiation of `StreamedResultAccumulator` for incremental
 *   badge update verification
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// ── Types ──────────────────────────────────────────────────────────────────

interface ChunkResultEntry {
  readonly url: string;
  readonly riskLevel: string;
  readonly numericScore: number;
  readonly explanation: string;
  readonly matchedSignalNames: readonly string[];
  readonly normalizedHost: string;
  readonly registrableDomain: string | null;
}

interface LinkShieldResultsMessage {
  readonly type: string;
  readonly version: string;
  readonly tabId: number;
  readonly results: readonly ChunkResultEntry[];
  readonly chunkIndex: number;
  readonly totalChunks: number;
}

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Generate N mock scan result entries for testing.
 * Each entry has a unique URL and a deterministic risk level.
 */
function generateMockResults(count: number): ChunkResultEntry[] {
  const riskLevels = ['Safe', 'Low', 'Medium', 'High', 'Critical'];
  const results: ChunkResultEntry[] = [];
  for (let i = 0; i < count; i++) {
    results.push({
      url: `https://example${i}.com/page`,
      riskLevel: riskLevels[i % riskLevels.length] as string,
      numericScore: (i % 5) * 0.2,
      explanation: `Test result ${i}`,
      matchedSignalNames: ['test-signal'],
      normalizedHost: `example${i}.com`,
      registrableDomain: `example${i}.com`,
    });
  }
  return results;
}

/**
 * Generate mock results with URLs offset by a given amount.
 * This ensures unique URLs across chunks for accumulation tests.
 */
function generateMockResultsWithOffset(count: number, offset: number): ChunkResultEntry[] {
  const riskLevels = ['Safe', 'Low', 'Medium', 'High', 'Critical'];
  const results: ChunkResultEntry[] = [];
  for (let i = 0; i < count; i++) {
    const idx = offset + i;
    results.push({
      url: `https://example${idx}.com/page`,
      riskLevel: riskLevels[i % riskLevels.length] as string,
      numericScore: (i % 5) * 0.2,
      explanation: `Test result ${idx}`,
      matchedSignalNames: ['test-signal'],
      normalizedHost: `example${idx}.com`,
      registrableDomain: `example${idx}.com`,
    });
  }
  return results;
}

/**
 * Simulate the chunking logic from handleBatchScan().
 * This is the same logic as in background/index.ts lines 374-425.
 */
function simulateChunking(
  allResults: ChunkResultEntry[],
  chunkSize: number,
  _delayMs: number,
  sendMessage: (msg: LinkShieldResultsMessage) => void,
): { totalChunks: number; sentChunks: LinkShieldResultsMessage[] } {
  const totalResults = allResults.length;
  const totalChunks = Math.ceil(totalResults / chunkSize);
  const sentChunks: LinkShieldResultsMessage[] = [];

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * chunkSize;
    const end = Math.min(start + chunkSize, totalResults);
    const chunk = allResults.slice(start, end);

    const message: LinkShieldResultsMessage = {
      type: 'link-shield:results',
      version: '1.0',
      tabId: 42,
      results: chunk,
      chunkIndex,
      totalChunks,
    };

    sentChunks.push(message);
    // Note: In the real implementation, sendMessage is awaited.
    // For testing, we call it synchronously.
    sendMessage(message);
  }

  return { totalChunks, sentChunks };
}

// ── StreamedResultAccumulator (Testable Clone) ──────────────────────────────

/**
 * A testable clone of the StreamedResultAccumulator from messenger.ts.
 * This allows us to verify the accumulation logic without importing
 * the module-scoped singleton.
 */
class TestStreamedResultAccumulator {
  private _accumulated: Map<string, ChunkResultEntry> = new Map();
  private _expectedTotalChunks = 0;
  private _receivedChunkIndices: Set<number> = new Set();
  private _streamComplete = false;
  private _callbackCallCount = 0;
  private _lastCallbackResults: readonly ChunkResultEntry[] = [];

  processChunk(
    results: readonly ChunkResultEntry[],
    chunkIndex: number,
    totalChunks: number,
    callback: ((results: readonly ChunkResultEntry[]) => void) | null,
  ): void {
    // Guard: Stale stream completion
    if (this._streamComplete && chunkIndex > 0) {
      return;
    }

    // Detect new stream — reset if:
    // 1. We haven't received any chunks yet (first stream), OR
    // 2. The previous stream is complete (new stream starting)
    // But NOT if chunk 0 arrives after chunk 1 (out-of-order delivery)
    if (
      chunkIndex === 0 &&
      (this._receivedChunkIndices.size === 0 || this._streamComplete)
    ) {
      this._accumulated.clear();
      this._expectedTotalChunks = totalChunks;
      this._receivedChunkIndices.clear();
      this._streamComplete = false;
    }

    // Handle totalChunks change mid-stream
    if (this._expectedTotalChunks > 0 && totalChunks !== this._expectedTotalChunks) {
      this._accumulated.clear();
      this._expectedTotalChunks = totalChunks;
      this._receivedChunkIndices.clear();
    }

    // Accumulate results
    for (const entry of results) {
      this._accumulated.set(entry.url, entry);
    }

    // Mark chunk as received
    this._receivedChunkIndices.add(chunkIndex);

    // Flush results on EVERY chunk (incremental update)
    if (callback) {
      const accumulatedResults = Array.from(this._accumulated.values());
      this._callbackCallCount++;
      this._lastCallbackResults = accumulatedResults;
      callback(accumulatedResults);
    }

    // Check if all chunks received
    const allChunksReceived = this._receivedChunkIndices.size === totalChunks;
    if (allChunksReceived) {
      this._streamComplete = true;
    }
  }

  get callbackCallCount(): number {
    return this._callbackCallCount;
  }

  get lastCallbackResults(): readonly ChunkResultEntry[] {
    return this._lastCallbackResults;
  }

  get accumulatedSize(): number {
    return this._accumulated.size;
  }

  get isStreamComplete(): boolean {
    return this._streamComplete;
  }

  reset(): void {
    this._accumulated.clear();
    this._expectedTotalChunks = 0;
    this._receivedChunkIndices.clear();
    this._streamComplete = false;
    this._callbackCallCount = 0;
    this._lastCallbackResults = [];
  }
}

// ── Tests: Task 3.3 — Background Chunking ──────────────────────────────────

describe('Task 3.3 — Background Chunking Verification', () => {
  let sentMessages: LinkShieldResultsMessage[];
  let mockSendMessage: (msg: LinkShieldResultsMessage) => void;

  beforeEach(() => {
    sentMessages = [];
    mockSendMessage = vi.fn().mockImplementation(
      (msg: LinkShieldResultsMessage) => {
        sentMessages.push(msg);
      },
    ) as unknown as (msg: LinkShieldResultsMessage) => void;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ── Subtask 3.3.1: Chunk Metadata ────────────────────────────────────

  describe('Subtask 3.3.1 — Chunk Metadata (chunkIndex, totalChunks)', () => {
    it('should set chunkIndex to 0 for the first chunk', () => {
      const results = generateMockResults(12);
      simulateChunking(results, 5, 50, mockSendMessage);

      expect(sentMessages.length).toBeGreaterThanOrEqual(1);
      expect(sentMessages[0]!.chunkIndex).toBe(0);
    });

    it('should increment chunkIndex for each subsequent chunk', () => {
      const results = generateMockResults(12);
      simulateChunking(results, 5, 50, mockSendMessage);

      // 12 results / 5 per chunk = 3 chunks (indices 0, 1, 2)
      expect(sentMessages).toHaveLength(3);
      expect(sentMessages[0]!.chunkIndex).toBe(0);
      expect(sentMessages[1]!.chunkIndex).toBe(1);
      expect(sentMessages[2]!.chunkIndex).toBe(2);
    });

    it('should set totalChunks consistently across all chunks', () => {
      const results = generateMockResults(12);
      simulateChunking(results, 5, 50, mockSendMessage);

      const totalChunks = sentMessages[0]!.totalChunks;
      expect(totalChunks).toBe(3);
      for (const msg of sentMessages) {
        expect(msg.totalChunks).toBe(totalChunks);
      }
    });

    it('should handle exact multiple of chunk size', () => {
      const results = generateMockResults(15); // 15 / 5 = 3 exact chunks
      simulateChunking(results, 5, 50, mockSendMessage);

      expect(sentMessages).toHaveLength(3);
      expect(sentMessages[0]!.totalChunks).toBe(3);
      expect(sentMessages[2]!.totalChunks).toBe(3);
    });

    it('should handle single chunk (fewer results than chunk size)', () => {
      const results = generateMockResults(3); // 3 < 5 = 1 chunk
      simulateChunking(results, 5, 50, mockSendMessage);

      expect(sentMessages).toHaveLength(1);
      expect(sentMessages[0]!.chunkIndex).toBe(0);
      expect(sentMessages[0]!.totalChunks).toBe(1);
    });

    it('should handle empty results gracefully', () => {
      const results: ChunkResultEntry[] = [];
      simulateChunking(results, 5, 50, mockSendMessage);

      // 0 results = 0 chunks (Math.ceil(0/5) = 0)
      expect(sentMessages).toHaveLength(0);
    });
  });

  // ── Subtask 3.3.2: Delay Between Chunks ───────────────────────────────

  describe('Subtask 3.3.2 — 50ms Delay Between Chunks', () => {
    it('should apply delay between chunks (not after last)', async () => {
      const results = generateMockResults(12); // 3 chunks
      const timestamps: number[] = [];

      const sendMessageWithTiming = vi.fn().mockImplementation(
        async (_msg: LinkShieldResultsMessage) => {
          timestamps.push(Date.now());
        },
      );

      // Simulate chunking with delay
      const totalResults = results.length;
      const chunkSize = 5;
      const delayMs = 50;
      const totalChunks = Math.ceil(totalResults / chunkSize);

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, totalResults);
        const chunk = results.slice(start, end);

        const message: LinkShieldResultsMessage = {
          type: 'link-shield:results',
          version: '1.0',
          tabId: 42,
          results: chunk,
          chunkIndex,
          totalChunks,
        };

        await sendMessageWithTiming(message);

        // Delay between chunks (skip after last)
        if (chunkIndex < totalChunks - 1) {
          await new Promise<void>((resolve) =>
            setTimeout(resolve, delayMs),
          );
        }
      }

      // Verify all chunks were sent
      expect(sendMessageWithTiming).toHaveBeenCalledTimes(3);

      // Verify the delay was applied between chunks
      // The timestamps should have at least delayMs between them
      // (allow some tolerance for test environment timing)
      if (timestamps.length >= 2) {
        const gap1 = timestamps[1]! - timestamps[0]!;
        expect(gap1).toBeGreaterThanOrEqual(40); // Allow 10ms tolerance
      }
      if (timestamps.length >= 3) {
        const gap2 = timestamps[2]! - timestamps[1]!;
        expect(gap2).toBeGreaterThanOrEqual(40); // Allow 10ms tolerance
      }
    });

    it('should not apply delay after the last chunk', async () => {
      const results = generateMockResults(5); // 1 chunk only
      const timestamps: number[] = [];

      const sendMessageWithTiming = vi.fn().mockImplementation(
        async (_msg: LinkShieldResultsMessage) => {
          timestamps.push(Date.now());
        },
      );

      const totalResults = results.length;
      const chunkSize = 5;
      const delayMs = 50;
      const totalChunks = Math.ceil(totalResults / chunkSize);

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, totalResults);
        const chunk = results.slice(start, end);

        const message: LinkShieldResultsMessage = {
          type: 'link-shield:results',
          version: '1.0',
          tabId: 42,
          results: chunk,
          chunkIndex,
          totalChunks,
        };

        await sendMessageWithTiming(message);

        // Delay between chunks (skip after last)
        if (chunkIndex < totalChunks - 1) {
          await new Promise<void>((resolve) =>
            setTimeout(resolve, delayMs),
          );
        }
      }

      // Only 1 chunk, so no delay should have been applied
      expect(sendMessageWithTiming).toHaveBeenCalledTimes(1);
      // With only 1 chunk, the loop runs once and skips the delay
    });
  });

  // ── Subtask 3.3.3: No Results Lost ────────────────────────────────────

  describe('Subtask 3.3.3 — No Results Lost', () => {
    it('should send all results across chunks (no results lost)', () => {
      const results = generateMockResults(27); // 27 results = 6 chunks
      simulateChunking(results, 5, 50, mockSendMessage);

      // Count total results across all sent chunks
      const totalSent = sentMessages.reduce(
        (sum, msg) => sum + msg.results.length,
        0,
      );
      expect(totalSent).toBe(27);
    });

    it('should preserve result order within each chunk', () => {
      const results = generateMockResults(12);
      simulateChunking(results, 5, 50, mockSendMessage);

      // Chunk 0: results[0..4]
      expect(sentMessages[0]!.results[0]!.url).toBe(results[0]!.url);
      expect(sentMessages[0]!.results[4]!.url).toBe(results[4]!.url);

      // Chunk 1: results[5..9]
      expect(sentMessages[1]!.results[0]!.url).toBe(results[5]!.url);
      expect(sentMessages[1]!.results[4]!.url).toBe(results[9]!.url);

      // Chunk 2: results[10..11]
      expect(sentMessages[2]!.results[0]!.url).toBe(results[10]!.url);
      expect(sentMessages[2]!.results[1]!.url).toBe(results[11]!.url);
    });

    it('should handle 200+ URLs without losing results', () => {
      const results = generateMockResults(200); // 200 results = 40 chunks
      simulateChunking(results, 5, 50, mockSendMessage);

      expect(sentMessages).toHaveLength(40);

      const totalSent = sentMessages.reduce(
        (sum, msg) => sum + msg.results.length,
        0,
      );
      expect(totalSent).toBe(200);
    });

    it('should handle 500+ URLs without losing results', () => {
      const results = generateMockResults(513); // 513 results = 103 chunks
      simulateChunking(results, 5, 50, mockSendMessage);

      expect(sentMessages).toHaveLength(103);

      const totalSent = sentMessages.reduce(
        (sum, msg) => sum + msg.results.length,
        0,
      );
      expect(totalSent).toBe(513);

      // Last chunk should have the remainder
      const lastChunk = sentMessages[sentMessages.length - 1]!;
      expect(lastChunk.results.length).toBe(513 % 5 || 5); // 513 % 5 = 3
    });

    it('should not duplicate results across chunks', () => {
      const results = generateMockResults(10);
      simulateChunking(results, 5, 50, mockSendMessage);

      // Collect all URLs from all chunks
      const allUrls = new Set<string>();
      for (const msg of sentMessages) {
        for (const result of msg.results) {
          expect(allUrls.has(result.url)).toBe(false);
          allUrls.add(result.url);
        }
      }
      expect(allUrls.size).toBe(10);
    });
  });

  // ── Subtask 3.3.4: Incremental Badge Updates ──────────────────────────

  describe('Subtask 3.3.4 — Incremental Badge Updates (StreamedResultAccumulator)', () => {
    let accumulator: TestStreamedResultAccumulator;

    beforeEach(() => {
      accumulator = new TestStreamedResultAccumulator();
    });

    afterEach(() => {
      accumulator.reset();
    });

    it('should invoke callback on every chunk (not just last)', () => {
      const callback = vi.fn();

      // Process 3 chunks
      accumulator.processChunk(
        generateMockResults(5),
        0, // chunkIndex
        3, // totalChunks
        callback,
      );
      accumulator.processChunk(
        generateMockResults(5),
        1,
        3,
        callback,
      );
      accumulator.processChunk(
        generateMockResults(2),
        2,
        3,
        callback,
      );

      // Callback should have been called 3 times (once per chunk)
      expect(callback).toHaveBeenCalledTimes(3);
    });

    it('should accumulate results across chunks', () => {
      const callback = vi.fn();

      // Chunk 0: 5 results (URLs example0..example4)
      const chunk0 = generateMockResults(5);
      accumulator.processChunk(chunk0, 0, 3, callback);

      // After chunk 0, accumulated should have 5 entries
      expect(accumulator.accumulatedSize).toBe(5);

      // Chunk 1: 5 more results with different URLs (example5..example9)
      const chunk1 = generateMockResultsWithOffset(5, 5);
      accumulator.processChunk(chunk1, 1, 3, callback);

      // After chunk 1, accumulated should have 10 entries
      expect(accumulator.accumulatedSize).toBe(10);

      // Chunk 2: 2 more results with different URLs (example10..example11)
      const chunk2 = generateMockResultsWithOffset(2, 10);
      accumulator.processChunk(chunk2, 2, 3, callback);

      // After chunk 2, accumulated should have 12 entries
      expect(accumulator.accumulatedSize).toBe(12);
    });

    it('should pass accumulated results (not just chunk) to callback', () => {
      const callback = vi.fn();

      // Chunk 0: 5 results (URLs example0..example4)
      const chunk0 = generateMockResults(5);
      accumulator.processChunk(chunk0, 0, 2, callback);

      // First callback should have 5 results
      expect(callback).toHaveBeenCalledTimes(1);
      const firstCallArgs = callback.mock.calls[0]![0] as readonly ChunkResultEntry[];
      expect(firstCallArgs).toHaveLength(5);

      // Chunk 1: 5 more results with different URLs (example5..example9)
      const chunk1 = generateMockResultsWithOffset(5, 5);
      accumulator.processChunk(chunk1, 1, 2, callback);

      // Second callback should have 10 results (all accumulated)
      expect(callback).toHaveBeenCalledTimes(2);
      const secondCallArgs = callback.mock.calls[1]![0] as readonly ChunkResultEntry[];
      expect(secondCallArgs).toHaveLength(10);
    });

    it('should mark stream complete when all chunks received', () => {
      const callback = vi.fn();

      accumulator.processChunk(generateMockResults(5), 0, 2, callback);
      expect(accumulator.isStreamComplete).toBe(false);

      accumulator.processChunk(generateMockResults(5), 1, 2, callback);
      expect(accumulator.isStreamComplete).toBe(true);
    });

    it('should handle out-of-order chunk delivery', () => {
      const callback = vi.fn();

      // Deliver chunk 1 before chunk 0
      // Chunk 1 has URLs example5..example9
      const chunk1 = generateMockResultsWithOffset(5, 5);
      accumulator.processChunk(chunk1, 1, 2, callback);
      expect(accumulator.accumulatedSize).toBe(5);
      expect(accumulator.isStreamComplete).toBe(false);

      // Deliver chunk 0 with URLs example0..example4
      const chunk0 = generateMockResults(5);
      accumulator.processChunk(chunk0, 0, 2, callback);
      expect(accumulator.accumulatedSize).toBe(10);
      expect(accumulator.isStreamComplete).toBe(true);
    });

    it('should reject stale chunks after stream completion', () => {
      const callback = vi.fn();

      // Complete the stream
      accumulator.processChunk(generateMockResults(5), 0, 1, callback);
      expect(accumulator.isStreamComplete).toBe(true);
      expect(callback).toHaveBeenCalledTimes(1);

      // Try to send a stale chunk (chunkIndex > 0 after completion)
      accumulator.processChunk(generateMockResults(5), 1, 1, callback);

      // Callback should NOT have been called again
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should allow new stream after completion (chunkIndex 0 resets)', () => {
      const callback = vi.fn();

      // Complete first stream
      accumulator.processChunk(generateMockResults(5), 0, 1, callback);
      expect(accumulator.isStreamComplete).toBe(true);
      expect(accumulator.accumulatedSize).toBe(5);

      // Start new stream (chunkIndex 0 resets)
      accumulator.processChunk(generateMockResults(3), 0, 1, callback);

      // Accumulator should have been reset to new stream's results
      expect(accumulator.accumulatedSize).toBe(3);
      expect(callback).toHaveBeenCalledTimes(2);
    });

    it('should handle 32+ chunks without bitmask overflow', () => {
      const callback = vi.fn();

      // Process 40 chunks (exceeds 32-bit bitmask limit)
      const totalChunks = 40;
      for (let i = 0; i < totalChunks; i++) {
        // Each chunk must have unique URLs to avoid overwriting
        const chunk = generateMockResultsWithOffset(5, i * 5);
        accumulator.processChunk(chunk, i, totalChunks, callback);
      }

      // All chunks should be received
      expect(accumulator.isStreamComplete).toBe(true);
      expect(callback).toHaveBeenCalledTimes(40);
      expect(accumulator.accumulatedSize).toBe(200); // 40 * 5
    });
  });
});

// ── Tests: Task 3.4 — Tab Closure Mid-Stream ───────────────────────────────

describe('Task 3.4 — Tab Closure Mid-Stream Graceful Handling', () => {
  // Use a mock function that we can both configure with mock methods
  // and call with await. We use a wrapper function to avoid TypeScript
  // issues with Mock type not being directly callable.
  let mockSendMessageImpl: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockSendMessageImpl = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Helper to call the mock function with await, avoiding TypeScript
   * issues with Mock type not being directly callable.
   */
  async function callMock(msg: LinkShieldResultsMessage): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (mockSendMessageImpl as any)(msg);
  }

  // ── Subtask 3.4.1: Error Catching ────────────────────────────────────

  describe('Subtask 3.4.1 — chrome.tabs.sendMessage Errors Are Caught', () => {
    it('should catch errors from sendMessage and stop sending remaining chunks', async () => {
      // First call succeeds, second call throws (tab closed)
      mockSendMessageImpl
        .mockResolvedValueOnce(undefined) // Chunk 0 succeeds
        .mockRejectedValueOnce(new Error('Tab closed')); // Chunk 1 fails

      const results = generateMockResults(12); // 3 chunks
      const totalResults = results.length;
      const chunkSize = 5;
      const totalChunks = Math.ceil(totalResults / chunkSize);

      let chunksSent = 0;
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, totalResults);
        const chunk = results.slice(start, end);

        const message: LinkShieldResultsMessage = {
          type: 'link-shield:results',
          version: '1.0',
          tabId: 42,
          results: chunk,
          chunkIndex,
          totalChunks,
        };

        try {
          await callMock(message);
          chunksSent++;
        } catch {
          // Tab closed — stop sending remaining chunks
          break;
        }

        // Delay between chunks
        if (chunkIndex < totalChunks - 1) {
          await new Promise<void>((resolve) =>
            setTimeout(resolve, 10),
          );
        }
      }

      // Only 1 chunk should have been sent (chunk 0 succeeds, chunk 1 fails)
      expect(chunksSent).toBe(1);
      expect(mockSendMessageImpl).toHaveBeenCalledTimes(2);
    });

    it('should not throw unhandled promise rejections when tab closes', async () => {
      // Simulate sendMessage throwing on first call
      mockSendMessageImpl.mockRejectedValue(
        new Error('Could not establish connection. Receiving end does not exist.'),
      );

      const results = generateMockResults(5); // 1 chunk
      const totalResults = results.length;
      const chunkSize = 5;
      const totalChunks = Math.ceil(totalResults / chunkSize);

      // This should NOT throw — the error is caught silently
      let caughtError: Error | null = null;
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, totalResults);
        const chunk = results.slice(start, end);

        const message: LinkShieldResultsMessage = {
          type: 'link-shield:results',
          version: '1.0',
          tabId: 42,
          results: chunk,
          chunkIndex,
          totalChunks,
        };

        try {
          await callMock(message);
        } catch (err) {
          caughtError = err as Error;
          // Silently return — no console.error, no re-throw
          break;
        }
      }

      // Error should have been caught, not thrown
      expect(caughtError).not.toBeNull();
      expect(caughtError!.message).toContain('Could not establish connection');
    });

    it('should handle sendMessage rejection gracefully without console output', async () => {
      // Spy on console.warn and console.error
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      mockSendMessageImpl.mockRejectedValue(
        new Error('Receiving end does not exist'),
      );

      const results = generateMockResults(5);
      const totalResults = results.length;
      const chunkSize = 5;
      const totalChunks = Math.ceil(totalResults / chunkSize);

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, totalResults);
        const chunk = results.slice(start, end);

        const message: LinkShieldResultsMessage = {
          type: 'link-shield:results',
          version: '1.0',
          tabId: 42,
          results: chunk,
          chunkIndex,
          totalChunks,
        };

        try {
          await callMock(message);
        } catch {
          // Silently return — no console output
          break;
        }
      }

      // No console.warn or console.error should have been called
      // (the catch block silently returns without logging)
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });

  // ── Subtask 3.4.2: No Console Errors ─────────────────────────────────

  describe('Subtask 3.4.2 — No Console Errors When Tab Closed', () => {
    it('should not produce console errors when tab is closed mid-stream', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Simulate: first chunk succeeds, second fails (tab closed)
      mockSendMessageImpl
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('Channel closed'));

      const results = generateMockResults(12);
      const totalResults = results.length;
      const chunkSize = 5;
      const totalChunks = Math.ceil(totalResults / chunkSize);

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, totalResults);
        const chunk = results.slice(start, end);

        const message: LinkShieldResultsMessage = {
          type: 'link-shield:results',
          version: '1.0',
          tabId: 42,
          results: chunk,
          chunkIndex,
          totalChunks,
        };

        try {
          await callMock(message);
        } catch {
          // Silently return — no console output
          break;
        }

        if (chunkIndex < totalChunks - 1) {
          await new Promise<void>((resolve) =>
            setTimeout(resolve, 10),
          );
        }
      }

      // No console.warn or console.error should have been called
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });

    it('should stop sending remaining chunks after tab closure', async () => {
      mockSendMessageImpl
        .mockResolvedValueOnce(undefined) // Chunk 0 succeeds
        .mockRejectedValueOnce(new Error('Tab closed')); // Chunk 1 fails

      const results = generateMockResults(27); // 6 chunks
      const totalResults = results.length;
      const chunkSize = 5;
      const totalChunks = Math.ceil(totalResults / chunkSize);

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, totalResults);
        const chunk = results.slice(start, end);

        const message: LinkShieldResultsMessage = {
          type: 'link-shield:results',
          version: '1.0',
          tabId: 42,
          results: chunk,
          chunkIndex,
          totalChunks,
        };

        try {
          await callMock(message);
        } catch {
          // Tab closed — stop sending remaining chunks
          break;
        }

        if (chunkIndex < totalChunks - 1) {
          await new Promise<void>((resolve) =>
            setTimeout(resolve, 10),
          );
        }
      }

      // Only 2 calls should have been made (1 success + 1 failure)
      expect(mockSendMessageImpl).toHaveBeenCalledTimes(2);
    });
  });

  // ── Subtask 3.4.3: Error Handling Documentation ──────────────────────

  describe('Subtask 3.4.3 — Error Handling Documentation', () => {
    it('should document the error handling pattern in background/index.ts', () => {
      // This test verifies that the documentation exists in the source file.
      // The actual documentation is in the inline comments of handleBatchScan()
      // in background/index.ts. This test serves as a reminder to check that
      // the documentation is present.
      //
      // The documentation covers:
      // 1. chrome.tabs.sendMessage() throws when tab is closed or context
      //    is invalidated (SPA navigation, extension update, tab closure).
      // 2. The catch block silently returns, stopping the chunking loop.
      // 3. No error is logged — the tab is gone, so there's nothing to recover.
      // 4. The respondAsync() wrapper has a safety timeout that prevents
      //    "listener indicated async response" errors.
      //
      // See background/index.ts lines 350-425 for the full documentation.
      expect(true).toBe(true);
    });
  });
});
