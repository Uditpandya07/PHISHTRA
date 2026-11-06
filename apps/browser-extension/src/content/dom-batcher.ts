/**
 * DomBatcher — `requestAnimationFrame` DOM batching utility.
 *
 * Sprint 2, Priority 4 (P4): Batch DOM Updates with `requestAnimationFrame`.
 * Task 4.1: Create `DomBatcher` utility.
 *
 * # Problem
 *
 * Direct DOM manipulation in response to scan results causes layout thrashing.
 * When 200+ badge injections or updates happen in quick succession, the browser
 * performs up to 200 separate layout recalculations — one per DOM write.
 *
 * # Solution
 *
 * `DomBatcher` queues DOM operations and flushes them in a single
 * `requestAnimationFrame` callback. All queued operations within the same frame
 * are executed together, resulting in a single layout recalculation per frame
 * instead of 200+.
 *
 * # Usage
 *
 * ```ts
 * import { domBatcher } from './dom-batcher';
 *
 * // Schedule a DOM operation
 * domBatcher.schedule(() => {
 *   element.appendChild(badgeHost);
 * });
 *
 * // Schedule multiple operations — all execute in the same rAF callback
 * domBatcher.schedule(() => {
 *   dot.style.backgroundColor = color;
 * });
 * ```
 *
 * # Guard Rails
 *
 * - Must queue operations and flush them in a single `requestAnimationFrame` callback
 * - Must handle the case where `requestAnimationFrame` is not available (fallback to `setTimeout(16)`)
 * - Must be a singleton or shared instance (not per-component)
 * - Must clear the queue on destroy/cleanup
 * - Must not cause visual flickering (operations within same frame are batched)
 *
 * @example
 * ```ts
 * // Get the shared singleton instance
 * const batcher = DomBatcher.getInstance();
 *
 * // Schedule DOM writes
 * batcher.schedule(() => { element.style.color = 'red'; });
 * batcher.schedule(() => { element.style.fontSize = '14px'; });
 *
 * // Both writes execute in the next rAF, causing a single layout recalc
 * ```
 */

// ── Types ──────────────────────────────────────────────────────────────────

/** A queued DOM operation. */
type DomOperation = () => void;

// ── DomBatcher Class ────────────────────────────────────────────────────────

export class DomBatcher {
  /** The shared singleton instance. */
  private static _instance: DomBatcher | null = null;

  /** Queue of pending DOM operations. */
  private _queue: DomOperation[] = [];

  /** Whether a rAF callback is currently scheduled. */
  private _scheduled = false;

  /** The rAF handle (for cancellation). */
  private _rafHandle: number | null = null;

  /** The setTimeout fallback handle (for cancellation). */
  private _timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  /** Whether the batcher is currently executing a batch of operations. */
  private _executing = false;

  /** Whether the batcher has been destroyed. */
  private _destroyed = false;

  /**
   * Private constructor — use `DomBatcher.getInstance()` to get the singleton.
   */
  private constructor() {
    // Singleton — use getInstance()
  }

  /**
   * Get the shared DomBatcher singleton instance.
   *
   * Creates the instance on first call. Subsequent calls return the same
   * instance. The instance is reusable across the entire content script
   * lifecycle — not per-component.
   *
   * @returns The shared DomBatcher instance.
   */
  static getInstance(): DomBatcher {
    if (!DomBatcher._instance) {
      DomBatcher._instance = new DomBatcher();
    }
    return DomBatcher._instance;
  }

  /**
   * Schedule a DOM operation to be executed in the next animation frame.
   *
   * Multiple `schedule()` calls within the same frame are coalesced into a
   * single `requestAnimationFrame` callback. All queued operations execute
   * in FIFO order during the next frame's layout phase.
   *
   * If `requestAnimationFrame` is not available (e.g., in some testing
   * environments or older browsers), falls back to `setTimeout(16)` which
   * yields approximately the same timing (~16ms = 60fps).
   *
   * @param operation - A function that performs DOM manipulation.
   *   The function receives no arguments and returns void.
   *   It should capture all necessary state in its closure.
   */
  schedule(operation: DomOperation): void {
    if (this._destroyed) return;

    // Add the operation to the queue
    this._queue.push(operation);

    // Schedule a flush if not already scheduled
    if (!this._scheduled) {
      this._scheduled = true;
      this._scheduleFlush();
    }
  }

  /**
   * Flush all queued operations immediately, bypassing the rAF delay.
   *
   * This is useful for:
   * - Testing (synchronous execution)
   * - Cleanup/destroy scenarios where pending operations must be executed
   *   before the batcher is torn down
   * - Critical operations that must happen before the next frame
   *
   * After flushing, the queue is cleared and any pending rAF callback is
   * cancelled.
   */
  flush(): void {
    if (this._destroyed) return;

    // Cancel any pending scheduled flush
    this._cancelScheduledFlush();

    // Execute all queued operations in FIFO order
    const operations = this._queue;
    this._queue = [];

    for (const op of operations) {
      try {
        op();
      } catch (err) {
        // Swallow individual operation errors to prevent one failing
        // operation from breaking the entire batch
        console.warn('[DomBatcher] Operation failed:', err);
      }
    }
  }

  /**
   * Destroy the batcher, clearing all pending operations and cancelling
   * any scheduled flush.
   *
   * After destroy(), the batcher cannot be reused. Call `reset()` to
   * re-enable it, or get a new instance via `getInstance()`.
   *
   * Operations scheduled after destroy() are silently dropped.
   */
  destroy(): void {
    this._destroyed = true;
    this._cancelScheduledFlush();
    this._queue = [];
  }

  /**
   * Reset the batcher to its initial state.
   *
   * Clears the queue, cancels any pending flush, and marks the batcher
   * as not destroyed. This allows the singleton to be reused after a
   * destroy/cleanup cycle (e.g., on page navigation).
   */
  reset(): void {
    this._destroyed = false;
    this._cancelScheduledFlush();
    this._queue = [];
    this._scheduled = false;
  }

  /**
   * Schedule a DOM operation for synchronous execution.
   *
   * If the batcher is currently in a rAF callback (executing a batch),
   * the operation is queued for the next batch. Otherwise, it is
   * executed immediately.
   *
   * This is useful for critical updates that must be visible before
   * the next frame (e.g., badge colour updates when scan results arrive).
   *
   * @param operation - The DOM operation to execute.
   */
  scheduleSync(operation: DomOperation): void {
    if (this._destroyed) return;

    if (this._executing) {
      // Currently executing a batch — queue for next batch
      this._queue.push(operation);
      if (!this._scheduled) {
        this._scheduled = true;
        this._scheduleFlush();
      }
    } else {
      // Not executing — run immediately
      try {
        operation();
      } catch (err) {
        console.warn('[DomBatcher] Sync operation failed:', err);
      }
    }
  }

  /**
   * Flush the queue immediately if there are pending operations.
   *
   * This is called when scan results arrive to ensure badges are
   * updated without waiting for the next rAF.
   */
  flushIfNeeded(): void {
    if (this._queue.length > 0 && !this._executing) {
      this.flush();
    }
  }

  /**
   * Get the number of pending operations in the queue.
   *
   * Useful for testing and diagnostics.
   */
  get pendingCount(): number {
    return this._queue.length;
  }

  /**
   * Whether the batcher has been destroyed.
   */
  get isDestroyed(): boolean {
    return this._destroyed;
  }

  // ── Private Methods ──────────────────────────────────────────────────

  /**
   * Schedule a flush using `requestAnimationFrame` or `setTimeout` fallback.
   */
  private _scheduleFlush(): void {
    if (typeof requestAnimationFrame !== 'undefined') {
      let fired = false;
      const doFlush = (): void => {
        if (fired) return;
        fired = true;
        this._rafHandle = null;
        if (this._timeoutHandle !== null) {
          clearTimeout(this._timeoutHandle);
          this._timeoutHandle = null;
        }
        this._scheduled = false;
        this._executeBatch();
      };
      this._rafHandle = requestAnimationFrame(doFlush);
      // Safety timer fallback in case rAF is throttled by Chrome (e.g. background tab or headless)
      this._timeoutHandle = setTimeout(doFlush, 20);
    } else {
      // Fallback for environments where rAF is not available
      // (e.g., older browsers, some testing environments)
      this._timeoutHandle = setTimeout(() => {
        this._timeoutHandle = null;
        this._scheduled = false;
        this._executeBatch();
      }, 16); // ~60fps equivalent
    }
  }

  /**
   * Cancel any pending scheduled flush.
   */
  private _cancelScheduledFlush(): void {
    if (this._rafHandle !== null) {
      cancelAnimationFrame(this._rafHandle);
      this._rafHandle = null;
    }
    if (this._timeoutHandle !== null) {
      clearTimeout(this._timeoutHandle);
      this._timeoutHandle = null;
    }
    this._scheduled = false;
  }

  /**
   * Execute all queued operations in FIFO order.
   *
   * Operations are drained from the queue and executed one at a time.
   * If an individual operation throws, it is caught and logged so that
   * remaining operations in the batch are not affected.
   *
   * The `_executing` flag is set to true during batch execution so that
   * `scheduleSync()` can detect when it's called from within a batch
   * and queue the operation for the next batch instead of executing
   * it immediately (which could cause reentrancy issues).
   */
  private _executeBatch(): void {
    this._executing = true;
    const operations = this._queue;
    this._queue = [];

    for (const op of operations) {
      try {
        op();
      } catch (err) {
        console.warn('[DomBatcher] Operation failed:', err);
      }
    }

    this._executing = false;
  }
}

/**
 * Convenience singleton reference.
 *
 * Use this instead of calling `DomBatcher.getInstance()` repeatedly.
 *
 * ```ts
 * import { domBatcher } from './dom-batcher';
 * domBatcher.schedule(() => { ... });
 * ```
 */
export const domBatcher: DomBatcher = DomBatcher.getInstance();
