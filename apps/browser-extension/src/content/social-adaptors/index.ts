/**
 * Social adaptors barrel export (S11-T4).
 *
 * Re-exports all public types, classes, and functions from the social
 * adaptors module for easy consumption by the content script and tests.
 *
 * @example
 * ```ts
 * import { SocialAdaptorManager, SocialPlatform } from './social-adaptors';
 *
 * const manager = new SocialAdaptorManager();
 * const results = manager.initialize(extractTextUrls);
 *
 * if (results[SocialPlatform.WhatsappWeb].isActive) {
 *   console.log('WhatsApp Web detected');
 * }
 * ```
 */

export { BaseSocialAdaptor } from './base-adaptor';
export type { ExtractTextUrlsFn } from './base-adaptor';

export { WhatsappAdaptor } from './whatsapp-adaptor';
export { GmailAdaptor } from './gmail-adaptor';
export { TelegramAdaptor } from './telegram-adaptor';

export { SocialAdaptorManager } from './adaptor-registry';
export type { SocialUrlDiscoveryCallback } from './adaptor-registry';

export {
  SocialPlatform,
  DEFAULT_SOCIAL_ADAPTOR_CONFIG,
} from './types';

export type {
  DetectedUrlInfo,
  DetectionResult,
  ExtractionResult,
  SocialAdaptorConfig,
} from './types';
