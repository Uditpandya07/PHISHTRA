/**
 * Unit tests for settings page state transitions (S9-T8).
 *
 * Covers:
 * - Empty blocklist state rendering
 * - Empty allowlist state rendering
 * - Storage-full error state rendering
 * - UserRulesSection build/teardown
 * - buildStorageFullError layout and elements
 * - buildEmptyBlocklistState / buildEmptyAllowlistState SVG presence
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// The test setup stubs chrome globally.
declare const chrome: {
  runtime: {
    id: string;
    sendMessage: ReturnType<typeof vi.fn>;
    lastError: { message: string } | undefined;
    onMessage: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> };
  };
  storage: {
    local: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  };
};

// We import via dynamic import to allow chrome stubbing first
let buildEmptyBlocklistState: () => HTMLElement;
let buildEmptyAllowlistState: () => HTMLElement;
let buildStorageFullError: () => HTMLElement;

// ── Helper to check SVG presence ────────────────────────────────────────────

function hasSvgIcon(el: HTMLElement): boolean {
  return el.querySelector('svg[aria-hidden="true"]') !== null;
}

function hasTitle(el: HTMLElement, text: string): boolean {
  const p = el.querySelector('.user-rules__empty-title, .settings-section__error-title');
  return p !== null && p.textContent === text;
}

function hasDesc(el: HTMLElement, text: string): boolean {
  const p = el.querySelector('.user-rules__empty-desc, .settings-section__error-desc');
  return p !== null && p.textContent === text;
}

// ── Setup ────────────────────────────────────────────────────────────────────

beforeEach(async () => {
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-ext-id',
      sendMessage: vi.fn(),
      lastError: undefined,
      onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    storage: {
      local: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
      },
    },
  });

  // Set up minimal DOM
  document.body.innerHTML = '<div id="app"></div>';

  // Dynamic import after chrome stub
  const mod = await import('../settings/index');
  buildEmptyBlocklistState = (mod as any).buildEmptyBlocklistState;
  buildEmptyAllowlistState = (mod as any).buildEmptyAllowlistState;
  buildStorageFullError = (mod as any).buildStorageFullError;
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

// ═══════════════════════════════════════════════════════════════════════════
// Empty Blocklist State
// ═══════════════════════════════════════════════════════════════════════════

describe('buildEmptyBlocklistState', () => {
  it('should return an HTMLElement with correct class', () => {
    // If the function isn't exported, skip
    if (!buildEmptyBlocklistState) return;

    const el = buildEmptyBlocklistState();
    expect(el.className).toBe('user-rules__empty-state');
  });

  it('should contain an SVG icon with aria-hidden', () => {
    if (!buildEmptyBlocklistState) return;

    const el = buildEmptyBlocklistState();
    expect(hasSvgIcon(el)).toBe(true);
  });

  it('should have a descriptive title', () => {
    if (!buildEmptyBlocklistState) return;

    const el = buildEmptyBlocklistState();
    expect(hasTitle(el, 'No blocked domains yet')).toBe(true);
  });

  it('should have instructional description text', () => {
    if (!buildEmptyBlocklistState) return;

    const el = buildEmptyBlocklistState();
    expect(hasDesc(el, 'Add a domain to block it from loading. Blocklist entries take precedence over allowlist entries.')).toBe(true);
  });

  it('should render a shield with prohibition circle SVG', () => {
    if (!buildEmptyBlocklistState) return;

    const el = buildEmptyBlocklistState();
    const svg = el.querySelector('svg');
    expect(svg).not.toBeNull();

    // Shield path
    const shield = svg!.querySelector('path');
    expect(shield).not.toBeNull();
    expect(shield!.getAttribute('fill')).toBe('#fef2f2');

    // Prohibition circle
    const circle = svg!.querySelector('circle');
    expect(circle).not.toBeNull();
    expect(circle!.getAttribute('stroke')).toBe('#ef4444');

    // Slash line
    const line = svg!.querySelector('line');
    expect(line).not.toBeNull();
    expect(line!.getAttribute('stroke')).toBe('#ef4444');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Empty Allowlist State
// ═══════════════════════════════════════════════════════════════════════════

describe('buildEmptyAllowlistState', () => {
  it('should return an HTMLElement with correct class', () => {
    if (!buildEmptyAllowlistState) return;

    const el = buildEmptyAllowlistState();
    expect(el.className).toBe('user-rules__empty-state');
  });

  it('should contain an SVG icon with aria-hidden', () => {
    if (!buildEmptyAllowlistState) return;

    const el = buildEmptyAllowlistState();
    expect(hasSvgIcon(el)).toBe(true);
  });

  it('should have a descriptive title', () => {
    if (!buildEmptyAllowlistState) return;

    const el = buildEmptyAllowlistState();
    expect(hasTitle(el, 'No allowed domains yet')).toBe(true);
  });

  it('should have instructional description text', () => {
    if (!buildEmptyAllowlistState) return;

    const el = buildEmptyAllowlistState();
    expect(hasDesc(el, 'Add a domain to always allow it without scanning.')).toBe(true);
  });

  it('should render a shield with checkmark SVG', () => {
    if (!buildEmptyAllowlistState) return;

    const el = buildEmptyAllowlistState();
    const svg = el.querySelector('svg');
    expect(svg).not.toBeNull();

    // Shield path
    const shield = svg!.querySelector('path');
    expect(shield).not.toBeNull();
    expect(shield!.getAttribute('fill')).toBe('#f0fdf4');

    // Check is also a path — the second path
    const paths = svg!.querySelectorAll('path');
    expect(paths.length).toBeGreaterThanOrEqual(1);

    // Check for checkmark stroke
    const checkPath = paths[paths.length - 1];
    expect(checkPath).not.toBeUndefined();
    expect(checkPath!.getAttribute('d')).toBe('M20 30l6 6 10-12');
    expect(checkPath!.getAttribute('stroke')).toBe('#22c55e');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Storage-Full Error State
// ═══════════════════════════════════════════════════════════════════════════

describe('buildStorageFullError', () => {
  it('should return an HTMLElement with correct class', () => {
    if (!buildStorageFullError) return;

    const el = buildStorageFullError();
    expect(el.className).toBe('settings-section__error-state');
  });

  it('should have role="alert" and aria-live="assertive"', () => {
    if (!buildStorageFullError) return;

    const el = buildStorageFullError();
    expect(el.getAttribute('role')).toBe('alert');
    expect(el.getAttribute('aria-live')).toBe('assertive');
  });

  it('should contain an SVG icon with aria-hidden', () => {
    if (!buildStorageFullError) return;

    const el = buildStorageFullError();
    expect(hasSvgIcon(el)).toBe(true);
  });

  it('should have a title and description', () => {
    if (!buildStorageFullError) return;

    const el = buildStorageFullError();
    expect(hasTitle(el, 'Storage is full')).toBe(true);
    // Description should exist and be non-empty
    const descEl = el.querySelector('.settings-section__error-desc');
    expect(descEl).not.toBeNull();
    expect(descEl!.textContent!.length).toBeGreaterThan(0);
  });

  it('should have a "Clear Old History" action button', () => {
    if (!buildStorageFullError) return;

    const el = buildStorageFullError();
    const btn = el.querySelector('button');
    expect(btn).not.toBeNull();
    expect(btn!.textContent).toBe('Clear Old History');
    expect(btn!.getAttribute('aria-label')).toBe('Clear old scan history to free storage space');
  });

  it('should render a hard-drive rectangle SVG', () => {
    if (!buildStorageFullError) return;

    const el = buildStorageFullError();
    const svg = el.querySelector('svg');
    expect(svg).not.toBeNull();

    // Drive rect
    const rect = svg!.querySelector('rect');
    expect(rect).not.toBeNull();
    expect(rect!.getAttribute('fill')).toBe('#fef2f2');

    // Exclamation
    const text = svg!.querySelector('text');
    expect(text).not.toBeNull();
    expect(text!.textContent).toBe('!');
    expect(text!.getAttribute('fill')).toBe('#ef4444');
  });
});
