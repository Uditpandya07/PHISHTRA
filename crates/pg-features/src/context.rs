//! Context feature extraction.
//!
//! This module handles the `ScanContext` that is passed into the feature
//! extraction pipeline. Context features are provided by the calling
//! platform (browser, mobile app, desktop app) and describe how the URL
//! was encountered by the user. These features are never inferred or
//! obtained through network calls.

use crate::models::{ContextFeatures, ScanContext};

/// Default scan context used when no specific context is provided.
const DEFAULT_SCAN_CONTEXT: ScanContext = ScanContext::BrowserClick;

/// Extract context features from a provided `ScanContext`.
///
/// The context features describe the source and user interaction pattern
/// that triggered the URL scan. This information helps the policy engine
/// make risk decisions based on how a URL was encountered.
///
/// # Arguments
///
/// * `context` - The scan context provided by the calling platform.
///
/// # Returns
///
/// `ContextFeatures` with boolean flags set based on the context variant.
pub fn extract_context_features(context: Option<ScanContext>) -> ContextFeatures {
    let context = context.unwrap_or(DEFAULT_SCAN_CONTEXT);

    let (is_click, is_paste, is_qr, is_notification, is_background) = match &context {
        ScanContext::BrowserClick => (true, false, false, false, false),
        ScanContext::BrowserNavigation => (true, false, false, false, false),
        ScanContext::ClipboardPaste => (false, true, false, false, false),
        ScanContext::QrCode => (false, false, true, false, false),
        ScanContext::Notification => (false, false, false, true, false),
        ScanContext::Sms => (false, false, false, false, false),
        ScanContext::Share => (false, false, false, false, false),
        ScanContext::Background => (false, false, false, false, true),
        ScanContext::ManualEntry => (false, false, false, false, false),
        ScanContext::Unknown => (false, false, false, false, false),
    };

    ContextFeatures {
        source: context,
        is_click,
        is_paste,
        is_qr,
        is_notification,
        is_background,
    }
}

/// Merge context features from an existing set with a new scan context.
///
/// This is useful when the same URL may be rescanned in a different context
/// and the context features need to be updated without changing other features.
pub fn merge_context(mut features: ContextFeatures, context: ScanContext) -> ContextFeatures {
    let merged = extract_context_features(Some(context));
    features.source = merged.source;
    features.is_click = merged.is_click;
    features.is_paste = merged.is_paste;
    features.is_qr = merged.is_qr;
    features.is_notification = merged.is_notification;
    features.is_background = merged.is_background;
    features
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_context() {
        let features = extract_context_features(None);
        assert!(features.is_click);
        assert!(!features.is_paste);
        assert!(!features.is_qr);
        assert!(!features.is_notification);
        assert!(!features.is_background);
        assert_eq!(features.source, ScanContext::BrowserClick);
    }

    #[test]
    fn test_browser_click() {
        let features = extract_context_features(Some(ScanContext::BrowserClick));
        assert!(features.is_click);
        assert!(!features.is_paste);
    }

    #[test]
    fn test_clipboard_paste() {
        let features = extract_context_features(Some(ScanContext::ClipboardPaste));
        assert!(!features.is_click);
        assert!(features.is_paste);
    }

    #[test]
    fn test_qr_code() {
        let features = extract_context_features(Some(ScanContext::QrCode));
        assert!(!features.is_click);
        assert!(features.is_qr);
    }

    #[test]
    fn test_notification() {
        let features = extract_context_features(Some(ScanContext::Notification));
        assert!(!features.is_click);
        assert!(features.is_notification);
    }

    #[test]
    fn test_background_scan() {
        let features = extract_context_features(Some(ScanContext::Background));
        assert!(features.is_background);
        assert!(!features.is_click);
    }

    #[test]
    fn test_scan_context_labels() {
        assert_eq!(ScanContext::BrowserClick.label(), "Browser Click");
        assert_eq!(ScanContext::ClipboardPaste.label(), "Clipboard Paste");
        assert_eq!(ScanContext::QrCode.label(), "QR Code");
        assert_eq!(ScanContext::Notification.label(), "Notification");
        assert_eq!(ScanContext::Sms.label(), "SMS");
        assert_eq!(ScanContext::Share.label(), "Share");
        assert_eq!(ScanContext::Background.label(), "Background");
        assert_eq!(ScanContext::ManualEntry.label(), "Manual Entry");
        assert_eq!(ScanContext::Unknown.label(), "Unknown");
    }

    #[test]
    fn test_merge_context() {
        let features = extract_context_features(Some(ScanContext::BrowserClick));
        assert!(features.is_click);

        let merged = merge_context(features, ScanContext::QrCode);
        assert!(!merged.is_click);
        assert!(merged.is_qr);
    }

    #[test]
    fn test_sms_context() {
        let features = extract_context_features(Some(ScanContext::Sms));
        assert_eq!(features.source, ScanContext::Sms);
        assert!(!features.is_click);
        assert!(!features.is_paste);
        assert!(!features.is_background);
    }

    #[test]
    fn test_share_context() {
        let features = extract_context_features(Some(ScanContext::Share));
        assert_eq!(features.source, ScanContext::Share);
    }

    #[test]
    fn test_manual_entry_context() {
        let features = extract_context_features(Some(ScanContext::ManualEntry));
        assert_eq!(features.source, ScanContext::ManualEntry);
    }

    #[test]
    fn test_browser_navigation() {
        let features = extract_context_features(Some(ScanContext::BrowserNavigation));
        assert!(features.is_click);
        assert!(!features.is_background);
    }
}
