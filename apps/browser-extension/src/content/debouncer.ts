/**
 * Debounce utility for the content script.
 *
 * S7-T6: Content-script URL extraction — debounce rapid URL events.
 *
 * Provides a configurable debounced collector that accumulates items over
 * a sliding time window and fires a callback with the accumulated items
 * when the window expires.
 *
 * # Privacy
 *
 * - Items are held in memory only for the duration of the debounce window.
 * - No items are persisted, logged, or transmitted outside the callback.
 * - The callback must ensure privacy-safe handling of the collected items.
 */

/**
 * A debounced collector that buffers items and fires a callback
 * after `delayMs` of inactivity.
 *
 * P3 Task 3.2: Supports `maxBatchSize` — when the buffer exceeds this
 * threshold, the callback fires immediately instead of waiting for the
 * debounce delay. This prevents unbounded buffer growth on pages with
 * thousands of links while still batching small numbers of URLs.
 */
export interface DebouncedCollector<T> {
  /** Add a single item to the collection buffer. */
  add(item: T): void;

  /** Add multiple items to the collection buffer at once. */
  addMany(items: T[]): void;

  /**
   * Flush the buffer immediately, firing the callback with all
   * currently buffered items. Safe to call multiple times.
   */
  flush(): void;

  /**
   * Cancel any pending flush and clear the buffer.
   * Subsequent adds will start a new debounce cycle.
   */
  cancel(): void;

  /**
   * Get the current buffer size.
   * Useful for diagnostics and testing.
   */
  size(): number;
}

// ── Factory ────────────────────────────────────────────────────────────────

/**
 * Create a debounced collector.
 *
 * The collector accumulates items added via `add()` / `addMany()`.  After
 * `delayMs` milliseconds of inactivity (no new items added), the callback
 * is called with a copy of all accumulated items.
 *
 * If `add()` or `addMany()` is called again before the delay expires, the
 * timer is reset — extending the window.  This prevents rapid-fire events
 * from triggering the callback until activity settles.
 *
 * P3 Task 3.2: Supports `maxBatchSize` — when the buffer exceeds this
 * threshold, the callback fires immediately instead of waiting for the
 * debounce delay. This prevents unbounded buffer growth on pages with
 * thousands of links while still batching small numbers of URLs.
 *
 * @param delayMs - Debounce delay in milliseconds.
 * @param callback - Called with the collected items when the window expires.
 * @param maxBatchSize - Optional maximum batch size. When the buffer exceeds
 *                       this size, the callback fires immediately. Defaults to
 *                       `Infinity` (no immediate flush based on size).
 * @returns A `DebouncedCollector<T>` instance.
 *
 * @example
 * ```ts
 * const collector = createDebouncedCollector<string>(300, (urls) => {
 *   sendUrlsToBackground(urls);
 * }, 50); // Flush immediately when buffer exceeds 50 items
 *
 * collector.add('https://example.com/1');
 * collector.add('https://example.com/2');
 * // After 300ms of inactivity → callback(['https://example.com/1', 'https://example.com/2'])
 * ```
 */
export function createDebouncedCollector<T>(
  delayMs: number,
  callback: (items: T[]) => void,
  maxBatchSize?: number,
): DebouncedCollector<T> {
  let buffer: T[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function fire(): void {
    clearTimer();
    if (buffer.length > 0) {
      // Copy the buffer before clearing it
      const items = buffer;
      buffer = [];
      callback(items);
    }
  }

  function schedule(): void {
    clearTimer();
    timer = setTimeout(fire, delayMs);
  }

  /**
   * Check if the buffer has exceeded maxBatchSize and flush immediately if so.
   * P3 Task 3.2: Prevents unbounded buffer growth.
   */
  function checkMaxBatchSize(): void {
    if (maxBatchSize !== undefined && buffer.length >= maxBatchSize) {
      fire();
    }
  }

  return {
    add(item: T): void {
      buffer.push(item);
      schedule();
      checkMaxBatchSize();
    },

    addMany(items: T[]): void {
      if (items.length === 0) return;
      // Uniquefy via Set to avoid duplicate items within the same batch
      const existing = new Set(buffer);
      for (const item of items) {
        if (!existing.has(item)) {
          existing.add(item);
          buffer.push(item);
        }
      }
      schedule();
      checkMaxBatchSize();
    },

    flush(): void {
      fire();
    },

    cancel(): void {
      clearTimer();
      buffer = [];
    },

    size(): number {
      return buffer.length;
    },
  };
}
