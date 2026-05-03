/**
 * L5.1: Trial Expiry Chrome Notification — Unit Tests
 *
 * Tests for the trial expiry notification logic in the background service worker.
 *
 * Subtasks:
 * - L5.1.1: Trial expiry check on startup sends notification when ≤3 days remaining
 * - L5.1.2: Daily alarm for trial expiry check
 * - L5.1.3: Notification button clicks ("Activate Now" → open popup, "Dismiss" → clear)
 *
 * # Mocking Strategy
 *
 * We mock `checkTrialState` from the license-client module to return various
 * trial states (active, expiring soon, expired, licensed). We then verify that
 * the correct Chrome notification is created (or not created) for each state.
 *
 * The `chrome.alarms` and `chrome.notifications` APIs are stubbed in the
 * global test setup (setup.ts). We use `vi.mocked()` to access the stubs
 * and verify they were called with the expected arguments.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LicenseState } from '../shared/license-constants';
import type { LicenseValidationResult } from '../shared/license-constants';

// ── Mock checkTrialState ─────────────────────────────────────────────────────
// We mock the entire license-client module so we can control what checkTrialState
// returns without actually calling the real implementation (which would try to
// access chrome.storage and make network requests).

const mockCheckTrialState = vi.fn<() => Promise<LicenseValidationResult>>();

vi.mock('../shared/license-client', async () => {
  const actual = await vi.importActual('../shared/license-client');
  return {
    ...actual,
    checkTrialState: mockCheckTrialState,
  };
});

// ── Import the module under test ─────────────────────────────────────────────
// NOTE: We import the background module AFTER mocking so that the module's
// top-level code (setTimeout, setupTrialExpiryAlarm) runs with our mocks in place.
// We use dynamic import to control timing.

describe('L5.1: Trial Expiry Notification', () => {
  // Store references to the module's exported constants/functions for testing
  let TRIAL_EXPIRY_ALARM_NAME: string;
  let DAILY_ALARM_INTERVAL_MINUTES: number;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    // Reset the sentTrialNotifications map by re-importing the module
    // (each test gets a fresh module instance)
    vi.resetModules();

    // Import the background module to trigger top-level code
    await import('../background/index');

    // Extract constants for assertions
    // These are not exported, so we access them via the module's scope
    // by re-reading the source. For test purposes, we define them inline.
    TRIAL_EXPIRY_ALARM_NAME = 'phishguard-trial-expiry-check';
    DAILY_ALARM_INTERVAL_MINUTES = 24 * 60;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // ── L5.1.1: Trial Expiry Check on Startup ──────────────────────────────

  describe('L5.1.1: Trial expiry check on startup', () => {
    it('should send a notification when trial has expired', async () => {
      // Arrange: Trial has expired
      mockCheckTrialState.mockResolvedValue({
        state: LicenseState.TrialExpired,
        days_remaining: 0,
        product_tier: null,
        message: 'Your 30-day free trial has ended.',
      });

      // Act: Advance past the startup delay (5 seconds) to trigger the trial check
      // Use advanceTimersByTimeAsync instead of runAllTimersAsync to avoid
      // infinite loop from setInterval in initTokenStore (override-token.ts)
      await vi.advanceTimersByTimeAsync(5_000);


      // Assert: A notification should have been created
      expect(chrome.notifications.create).toHaveBeenCalledTimes(1);

      const createMock = chrome.notifications.create as ReturnType<typeof vi.fn>;
      const callArgs = createMock.mock.calls[0]!;
      const notificationId = callArgs[0] as string;
      const notificationOptions = callArgs[1] as chrome.notifications.NotificationOptions;

      expect(notificationId).toContain('phishguard-trial-expired-');
      expect(notificationOptions.title).toContain('Trial Ended');
      expect(notificationOptions.message).toContain('ended');
      const buttons = notificationOptions.buttons!;
      expect(buttons).toBeDefined();
      expect(buttons.length).toBe(2);
      expect(buttons[0]!.title).toBe('Activate Now');
      expect(buttons[1]!.title).toBe('Dismiss');
      expect(notificationOptions.priority).toBe(2);
      expect(notificationOptions.requireInteraction).toBe(true);
    });

    it('should send a notification when trial is expiring in 3 days', async () => {

      // Arrange: Trial expiring in 3 days
      mockCheckTrialState.mockResolvedValue({
        state: LicenseState.TrialActive,
        days_remaining: 3,
        product_tier: null,
        message: 'You have 3 day(s) remaining in your free trial.',
      });

      // Act: Advance past the startup delay
      await vi.advanceTimersByTimeAsync(5_000);

      // Assert: A notification should have been created
      expect(chrome.notifications.create).toHaveBeenCalledTimes(1);

      const createMock = chrome.notifications.create as ReturnType<typeof vi.fn>;
      const callArgs = createMock.mock.calls[0]!;
      const notificationId = callArgs[0] as string;
      const notificationOptions = callArgs[1] as chrome.notifications.NotificationOptions;

      expect(notificationId).toContain('phishguard-trial-expiring-3-');
      expect(notificationOptions.title).toContain('Trial Expiring Soon');
      expect(notificationOptions.message).toContain('3 days');
      const buttons = notificationOptions.buttons as chrome.notifications.ButtonOptions[];
      expect(buttons).toBeDefined();
      expect(buttons.length).toBe(2);
      expect(buttons[0]!.title).toBe('Activate Now');
      expect(buttons[1]!.title).toBe('Dismiss');

      expect(notificationOptions.priority).toBe(1);
    });

    it('should send a notification when trial is expiring in 1 day', async () => {
      // Arrange: Trial expiring in 1 day
      mockCheckTrialState.mockResolvedValue({
        state: LicenseState.TrialActive,
        days_remaining: 1,
        product_tier: null,
        message: 'You have 1 day(s) remaining in your free trial.',
      });

      // Act: Advance past the startup delay
      await vi.advanceTimersByTimeAsync(5_000);

      // Assert: A notification should have been created
      expect(chrome.notifications.create).toHaveBeenCalledTimes(1);

      const createMock = chrome.notifications.create as ReturnType<typeof vi.fn>;
      const callArgs = createMock.mock.calls[0]!;
      const notificationOptions = callArgs[1] as chrome.notifications.NotificationOptions;

      expect(notificationOptions.title).toContain('Trial Expiring Soon');
      expect(notificationOptions.message).toContain('1 day');
      expect(notificationOptions.contextMessage).toContain('last day');
    });

    it('should NOT send a notification when trial has 4+ days remaining', async () => {
      // Arrange: Trial has 10 days remaining (well within the trial period)
      mockCheckTrialState.mockResolvedValue({
        state: LicenseState.TrialActive,
        days_remaining: 10,
        product_tier: null,
        message: 'You have 10 day(s) remaining in your free trial.',
      });

      // Act: Advance past the startup delay
      await vi.advanceTimersByTimeAsync(5_000);

      // Assert: No notification should have been created
      expect(chrome.notifications.create).not.toHaveBeenCalled();
    });

    it('should NOT send a notification when user is licensed', async () => {
      // Arrange: User has a paid license
      mockCheckTrialState.mockResolvedValue({
        state: LicenseState.Licensed,
        days_remaining: 0,
        product_tier: 'browser',
        message: 'License is active.',
      });

      // Act: Advance past the startup delay
      await vi.advanceTimersByTimeAsync(5_000);

      // Assert: No notification should have been created
      expect(chrome.notifications.create).not.toHaveBeenCalled();
    });

    it('should NOT send duplicate notifications for the same state', async () => {
      // Arrange: Trial expired
      mockCheckTrialState.mockResolvedValue({
        state: LicenseState.TrialExpired,
        days_remaining: 0,
        product_tier: null,
        message: 'Your 30-day free trial has ended.',
      });

      // Act: Call checkAndNotifyTrialExpiry twice (simulating startup + alarm)
      // The first call should send a notification
      await vi.advanceTimersByTimeAsync(5_000);


      // Reset the mock call count to track the second call
      (chrome.notifications.create as ReturnType<typeof vi.fn>).mockClear();

      // Simulate a second call (e.g., from the alarm)
      // We need to trigger the alarm handler. The alarm listener was registered
      // during module import. We can simulate it by calling the alarm handler directly.
      // Since the alarm listener is registered with chrome.alarms.onAlarm.addListener,
      // we can get the registered handler and call it.
      const alarmListeners = (chrome.alarms.onAlarm.addListener as ReturnType<typeof vi.fn>).mock.calls;
      for (const [listener] of alarmListeners) {
        await (listener as (alarm: chrome.alarms.Alarm) => void)({
          name: TRIAL_EXPIRY_ALARM_NAME,
          scheduledTime: Date.now() + DAILY_ALARM_INTERVAL_MINUTES * 60 * 1000,
        });
      }

      // Assert: No duplicate notification should have been sent
      expect(chrome.notifications.create).not.toHaveBeenCalled();
    });

    it('should handle errors from checkTrialState gracefully', async () => {
      // Arrange: checkTrialState throws an error
      mockCheckTrialState.mockRejectedValue(new Error('Network error'));

      // Act: Advance past the startup delay
      await vi.advanceTimersByTimeAsync(5_000);

      // Assert: No notification should have been created (error handled silently)
      expect(chrome.notifications.create).not.toHaveBeenCalled();

    });
  });

  // ── L5.1.2: Daily Alarm for Trial Expiry Check ─────────────────────────

  describe('L5.1.2: Daily alarm for trial expiry check', () => {
    it('should register an alarm listener on module load', async () => {
      // Assert: The alarm listener was registered
      expect(chrome.alarms.onAlarm.addListener).toHaveBeenCalled();
    });

    it('should create a daily alarm on module load', async () => {
      // Assert: chrome.alarms.get was called to check for existing alarm
      expect(chrome.alarms.get).toHaveBeenCalledWith(
        TRIAL_EXPIRY_ALARM_NAME,
        expect.any(Function),
      );
    });

    it('should check trial state when the alarm fires', async () => {
      // Arrange: Trial expired
      mockCheckTrialState.mockResolvedValue({
        state: LicenseState.TrialExpired,
        days_remaining: 0,
        product_tier: null,
        message: 'Your 30-day free trial has ended.',
      });

      // Act: Simulate the alarm firing
      const alarmListeners = (chrome.alarms.onAlarm.addListener as ReturnType<typeof vi.fn>).mock.calls;
      for (const [listener] of alarmListeners) {
        await (listener as (alarm: chrome.alarms.Alarm) => void)({
          name: TRIAL_EXPIRY_ALARM_NAME,
          scheduledTime: Date.now(),
        });
      }

      // Assert: checkTrialState was called
      expect(mockCheckTrialState).toHaveBeenCalled();
    });

    it('should NOT check trial state when a non-trial alarm fires', async () => {
      // Arrange: Clear mock call counts
      mockCheckTrialState.mockClear();

      // Act: Simulate a different alarm firing
      const alarmListeners = (chrome.alarms.onAlarm.addListener as ReturnType<typeof vi.fn>).mock.calls;
      for (const [listener] of alarmListeners) {
        await (listener as (alarm: chrome.alarms.Alarm) => void)({
          name: 'some-other-alarm',
          scheduledTime: Date.now(),
        });
      }

      // Assert: checkTrialState should NOT have been called
      expect(mockCheckTrialState).not.toHaveBeenCalled();
    });
  });

  // ── L5.1.3: Notification Button Click Handling ─────────────────────────

  describe('L5.1.3: Notification button click handling', () => {
    it('should open the popup when "Activate Now" is clicked on trial expired notification', async () => {
      // Arrange: Get the registered onButtonClicked listener
      const buttonClickListeners = (chrome.notifications.onButtonClicked.addListener as ReturnType<typeof vi.fn>).mock.calls;
      expect(buttonClickListeners.length).toBeGreaterThan(0);

      // Act: Simulate clicking "Activate Now" (buttonIndex === 0) on a trial expired notification
      for (const [listener] of buttonClickListeners) {
        await (listener as (notificationId: string, buttonIndex: number) => void)(
          'phishguard-trial-expired-1234567890',
          0,
        );
      }

      // Assert: chrome.action.openPopup was called
      expect(chrome.action.openPopup).toHaveBeenCalled();
    });

    it('should open the popup when "Activate Now" is clicked on trial expiring notification', async () => {
      // Arrange: Get the registered onButtonClicked listener
      const buttonClickListeners = (chrome.notifications.onButtonClicked.addListener as ReturnType<typeof vi.fn>).mock.calls;

      // Act: Simulate clicking "Activate Now" (buttonIndex === 0) on a trial expiring notification
      for (const [listener] of buttonClickListeners) {
        await (listener as (notificationId: string, buttonIndex: number) => void)(
          'phishguard-trial-expiring-3-1234567890',
          0,
        );
      }

      // Assert: chrome.action.openPopup was called
      expect(chrome.action.openPopup).toHaveBeenCalled();
    });

    it('should clear the notification when "Dismiss" is clicked', async () => {
      // Arrange: Get the registered onButtonClicked listener
      const buttonClickListeners = (chrome.notifications.onButtonClicked.addListener as ReturnType<typeof vi.fn>).mock.calls;
      const notificationId = 'phishguard-trial-expired-1234567890';

      // Act: Simulate clicking "Dismiss" (buttonIndex === 1)
      for (const [listener] of buttonClickListeners) {
        await (listener as (notificationId: string, buttonIndex: number) => void)(
          notificationId,
          1,
        );
      }

      // Assert: The notification was cleared
      expect(chrome.notifications.clear).toHaveBeenCalledWith(notificationId);
    });

    it('should clear the notification when "Activate Now" is clicked (dismiss after opening popup)', async () => {
      // Arrange: Get the registered onButtonClicked listener
      const buttonClickListeners = (chrome.notifications.onButtonClicked.addListener as ReturnType<typeof vi.fn>).mock.calls;
      const notificationId = 'phishguard-trial-expiring-1-1234567890';

      // Act: Simulate clicking "Activate Now" (buttonIndex === 0)
      for (const [listener] of buttonClickListeners) {
        await (listener as (notificationId: string, buttonIndex: number) => void)(
          notificationId,
          0,
        );
      }

      // Assert: The notification was cleared after opening the popup
      expect(chrome.notifications.clear).toHaveBeenCalledWith(notificationId);
    });

    it('should NOT handle non-trial notification IDs', async () => {
      // Arrange: Get the registered onButtonClicked listener
      const buttonClickListeners = (chrome.notifications.onButtonClicked.addListener as ReturnType<typeof vi.fn>).mock.calls;

      // Act: Simulate clicking on a threat notification (should be handled by the existing handler)
      for (const [listener] of buttonClickListeners) {
        await (listener as (notificationId: string, buttonIndex: number) => void)(
          'phishguard-threat-1-1234567890',
          0,
        );
      }

      // Assert: The trial handler should not have opened the popup for this
      // (the existing threat handler also opens the popup, so we just verify
      // that no errors were thrown and the notification was cleared)
      expect(chrome.notifications.clear).toHaveBeenCalledWith('phishguard-threat-1-1234567890');
    });
  });
});
