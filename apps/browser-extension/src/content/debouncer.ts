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
 * @param delayMs - Debounce delay in milliseconds.
 * @param callback - Called with the collected items when the window expires.
 * @returns A `DebouncedCollector<T>` instance.
 *
 * @example
 * ```ts
 * const collector = createDebouncedCollector<string>(300, (urls) => {
 *   sendUrlsToBackground(urls);
 * });
 *
 * collector.add('https://example.com/1');
 * collector.add('https://example.com/2');
 * // After 300ms of inactivity → callback(['https://example.com/1', 'https://example.com/2'])
 * ```
 */
export function createDebouncedCollector<T>(
  delayMs: number,
  callback: (items: T[]) => void,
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

  return {
    add(item: T): void {
      buffer.push(item);
      schedule();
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
    },

    flush(): void {
      fire();
    },

    cancel(): void {
      clearTimer();
      buffer = [];
    },
  };
}
