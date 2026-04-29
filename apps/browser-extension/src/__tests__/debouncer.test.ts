/**
 * Unit tests for the debounced collector.
 *
 * S7-T6: Content-script URL extraction — debounce rapid URL events.
 *
 * Covers:
 * - Basic debounce delay
 * - Debounce reset on rapid adds
 * - addMany() with deduplication
 * - flush() immediate dispatch
 * - cancel() clears buffer
 * - Empty addMany() is a no-op
 * - TypeScript generic typing
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createDebouncedCollector } from '../content/debouncer';
// @ts-ignore
import type { DebouncedCollector } from '../content/debouncer';

describe('createDebouncedCollector', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── Basic Debounce ──────────────────────────────────────────────────

  it('should invoke callback after the delay when a single item is added', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');

    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(['url1']);
  });

  it('should collect multiple items from sequential adds', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');
    collector.add('url2');
    collector.add('url3');

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(['url1', 'url2', 'url3']);
  });

  // ── Debounce Reset ──────────────────────────────────────────────────

  it('should reset the timer when add() is called again before the delay expires', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');

    // Advance only 50ms — not enough to fire
    vi.advanceTimersByTime(50);
    expect(callback).not.toHaveBeenCalled();

    // Add another — timer resets
    collector.add('url2');

    // Advance 99ms — still not enough from the reset
    vi.advanceTimersByTime(99);
    expect(callback).not.toHaveBeenCalled();

    // Advance 1 more ms — now 100ms from the last add
    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(['url1', 'url2']);
  });

  // ── addMany ─────────────────────────────────────────────────────────

  it('should handle addMany with multiple items', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.addMany(['url1', 'url2', 'url3']);

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(['url1', 'url2', 'url3']);
  });

  it('should deduplicate items in addMany', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    // Duplicates in the same batch
    collector.addMany(['url1', 'url2', 'url1', 'url3', 'url2']);

    vi.advanceTimersByTime(100);

    // Should only contain unique items, in order of first occurrence
    expect(callback).toHaveBeenCalledWith(['url1', 'url2', 'url3']);
  });

  it('should deduplicate when addMany includes items already in the buffer', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');
    collector.addMany(['url1', 'url2']);

    vi.advanceTimersByTime(100);

    // url1 should not appear twice
    expect(callback).toHaveBeenCalledWith(['url1', 'url2']);
  });

  it('should not call callback when addMany is called with an empty array', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.addMany([]);

    vi.advanceTimersByTime(200);

    expect(callback).not.toHaveBeenCalled();
  });

  // ── Flush ───────────────────────────────────────────────────────────

  it('should flush buffered items immediately', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');
    collector.add('url2');

    // Flush before timer expires
    collector.flush();

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(['url1', 'url2']);
  });

  it('should not call callback on flush when buffer is empty', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.flush();

    expect(callback).not.toHaveBeenCalled();
  });

  it('should clear the pending timer after flush', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');
    collector.flush(); // fires immediately
    expect(callback).toHaveBeenCalledTimes(1);

    // Advance past remaining time — should NOT fire again
    vi.advanceTimersByTime(200);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  // ── Cancel ──────────────────────────────────────────────────────────

  it('should cancel pending flush and clear buffer', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');
    collector.cancel();

    // Advance past the delay
    vi.advanceTimersByTime(200);

    expect(callback).not.toHaveBeenCalled();
  });

  it('should reset after cancel — subsequent adds start a new cycle', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<string>(100, callback);

    collector.add('url1');
    collector.cancel();

    // New adds should work
    collector.add('url2');

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(['url2']);
  });

  // ── TypeScript Generics ─────────────────────────────────────────────

  it('should work with numeric items', () => {
    const callback = vi.fn();
    const collector = createDebouncedCollector<number>(100, callback);

    collector.add(42);
    collector.add(100);

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledWith([42, 100]);
  });

  it('should work with object items', () => {
    const callback = vi.fn();
    interface TestItem { id: number; value: string; }
    const collector = createDebouncedCollector<TestItem>(100, callback);

    collector.add({ id: 1, value: 'test' });

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledWith([{ id: 1, value: 'test' }]);
  });
});
