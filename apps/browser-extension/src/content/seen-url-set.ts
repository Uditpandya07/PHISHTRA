/**
 * Shared SeenUrlSet — cross-module URL deduplication.
 *
 * Sprint 2 (P9): Provides a single shared SeenUrlSet that is passed to
 * UrlExtractor, ProactiveObserver, SocialAdaptorManager, and all adaptors.
 * This replaces the individual per-instance dedup sets, ensuring a URL is
 * only scanned ONCE per page lifecycle regardless of which module discovers it.
 *
 * # Design
 *
 * - Uses a `Set<string>` internally for O(1) lookups.
 * - `add()` returns boolean indicating whether the URL was newly added.
 * - `has()` checks without modifying the set.
 * - `clear()` resets all tracked URLs (called on destroy).
 * - `size` property for diagnostics.
 *
 * # Privacy
 *
 * - Only URL strings are stored in memory.
 * - Cleared when the page is unloaded or the extension context is invalidated.
 * - No URLs are persisted or logged.
 */

/**
 * Shared URL deduplication set with lifecycle persistence.
 *
 * Ensures a URL is only scanned ONCE per page lifecycle, regardless of
 * how many times it appears in the DOM (multiple anchors pointing to the
 * same URL, text-URL duplicates, cross-module duplicates, etc.).
 *
 * Cleared when the page is unloaded or the extension context is invalidated.
 */
export class SeenUrlSet {
  private readonly _seen = new Set<string>();

  /**
   * Check if a URL has already been seen.
   *
   * @param url - The URL string to check.
   * @returns `true` if the URL was already seen.
   */
  has(url: string): boolean {
    return this._seen.has(url);
  }

  /**
   * Mark a URL as seen.
   *
   * @param url - The URL string to add.
   * @returns `true` if the URL was newly added (was not seen before).
   */
  add(url: string): boolean {
    if (this._seen.has(url)) {
      return false;
    }
    this._seen.add(url);
    return true;
  }

  /**
   * Mark multiple URLs as seen in bulk.
   *
   * @param urls - The URL strings to add.
   * @returns The subset of URLs that were newly added.
   */
  addMany(urls: string[]): string[] {
    const newlyAdded: string[] = [];
    for (const url of urls) {
      if (!this._seen.has(url)) {
        this._seen.add(url);
        newlyAdded.push(url);
      }
    }
    return newlyAdded;
  }

  /**
   * Clear all tracked URLs.
   *
   * Called when the page is unloaded or the extension context is invalidated.
   */
  clear(): void {
    this._seen.clear();
  }

  /**
   * The number of unique URLs tracked.
   */
  get size(): number {
    return this._seen.size;
  }
}
