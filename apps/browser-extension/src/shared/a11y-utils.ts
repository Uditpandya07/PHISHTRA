/**
 * Shared accessibility (a11y) utilities for the browser extension.
 *
 * S9-T7: Accessibility labels and keyboard navigation.
 *
 * Provides:
 * - `announce()` – Screen reader announcement via aria-live region
 * - `srOnly()` – Creates visually hidden but screen-reader-accessible text
 * - `moveFocus()` – Safely moves focus to an element
 * - `createAnnouncer()` – Creates a singleton live region for announcements
 *
 * # Usage
 *
 * ```ts
 * import { announce, srOnly } from '../shared/a11y-utils';
 *
 * // Announce a risk level change to screen readers
 * announce('Risk level: High. Navigation blocked.', 'assertive');
 *
 * // Create visually hidden descriptive text
 * button.appendChild(srOnly('Closes the settings dialog'));
 * ```
 */

// ── Singleton Announcer ────────────────────────────────────────────────────

let _announcerEl: HTMLDivElement | null = null;

/**
 * Create or return the singleton screen-reader announcer element.
 *
 * The announcer is a visually hidden <div> with `aria-live` that screen
 * readers will announce when its content changes. It is appended to
 * `document.body` on first use.
 *
 * @param priority - The politeness level: 'polite' (default) waits for
 *   the screen reader to finish current speech; 'assertive' interrupts.
 * @returns The announcer element.
 */
export function createAnnouncer(
  priority: 'polite' | 'assertive' = 'polite',
): HTMLDivElement {
  if (_announcerEl && _announcerEl.parentNode) {
    // Update the priority if needed
    _announcerEl.setAttribute('aria-live', priority);
    return _announcerEl;
  }

  const el = document.createElement('div');
  el.setAttribute('aria-live', priority);
  el.setAttribute('aria-atomic', 'true');
  el.className = 'sr-only';
  el.style.cssText =
    'position:absolute;width:1px;height:1px;padding:0;margin:-1px;' +
    'overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;';

  document.body.appendChild(el);
  _announcerEl = el;
  return el;
}

/**
 * Announce a message to screen readers.
 *
 * Clears and resets the content to ensure re-announcement of the same
 * message, then sets the new text. The announcer is created lazily.
 *
 * @param message - The message to announce.
 * @param priority - 'polite' (default) or 'assertive'.
 */
export function announce(
  message: string,
  priority: 'polite' | 'assertive' = 'polite',
): void {
  const announcer = createAnnouncer(priority);

  // Clear and reset to ensure re-announcement of identical text
  announcer.textContent = '';
  requestAnimationFrame(() => {
    announcer.textContent = message;
  });
}

// ── Sr-Only Element ─────────────────────────────────────────────────────────

/**
 * Create a visually hidden <span> that is still accessible to screen readers.
 *
 * Use this to add descriptive text that sighted users don't need to see
 * but screen reader users will hear.
 *
 * @param text - The text content.
 * @returns A <span> element with sr-only styling.
 */
export function srOnly(text: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'sr-only';
  span.textContent = text;
  return span;
}

// ── Focus Management ───────────────────────────────────────────────────────

/**
 * Safely move keyboard focus to an element.
 *
 * Uses `requestAnimationFrame` to wait for DOM paint, then calls
 * `element.focus()`. Falls back silently if the element is not focusable
 * or doesn't exist.
 *
 * @param elementOrId - The element or its ID to focus.
 */
export function moveFocus(elementOrId: HTMLElement | string | null): void {
  if (!elementOrId) return;

  const el =
    typeof elementOrId === 'string'
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) return;

  requestAnimationFrame(() => {
    // Ensure the element has a tabindex if it's not naturally focusable
    const tag = el.tagName.toLowerCase();
    if (
      tag !== 'a' &&
      tag !== 'button' &&
      tag !== 'input' &&
      tag !== 'select' &&
      tag !== 'textarea' &&
      !el.hasAttribute('tabindex')
    ) {
      el.setAttribute('tabindex', '-1');
    }
    el.focus({ preventScroll: false });
  });
}

/**
 * Trap focus within a container (for modals/dialogs).
 *
 * When Tab is pressed on the last focusable element, focus wraps to the
 * first. When Shift+Tab is pressed on the first, focus wraps to the last.
 *
 * Returns a cleanup function that removes the event listener.
 *
 * @param container - The container element that should trap focus.
 * @returns A cleanup function.
 */
export function trapFocus(container: HTMLElement): () => void {
  const focusableSelector =
    'a[href], button:not([disabled]), input:not([disabled]), ' +
    'select:not([disabled]), textarea:not([disabled]), ' +
    '[tabindex]:not([tabindex="-1"])';

  function handleKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'Tab') return;

    const focusable = container.querySelectorAll<HTMLElement>(focusableSelector);
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last!.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first!.focus();
      }
    }
  }

  container.addEventListener('keydown', handleKeyDown);

  // Focus the first element when trap is activated
  requestAnimationFrame(() => {
    const firstFocusable =
      container.querySelector<HTMLElement>(focusableSelector);
    if (firstFocusable) {
      firstFocusable.focus();
    }
  });

  return () => {
    container.removeEventListener('keydown', handleKeyDown);
  };
}
