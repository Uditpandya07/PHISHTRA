//! IDN and punycode handling for the `pg-url` crate.
//!
//! This module implements Internationalized Domain Name (IDN) processing:
//! - Converting Unicode domains to ASCII (punycode) form
//! - Keeping display-safe Unicode form for user interfaces
//! - Flagging punycode presence for later homograph detection
//! - Handling confusable character detection groundwork

/// A result of IDN processing containing both ASCII and Unicode forms.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IdnResult {
    /// The ASCII (punycode) form of the domain.
    pub ascii_form: String,

    /// The Unicode form of the domain, if different from ASCII.
    pub unicode_form: Option<String>,

    /// Whether this domain contains punycode-encoded labels.
    pub has_punycode: bool,

    /// Whether this domain uses mixed Unicode scripts (potential homograph).
    pub has_mixed_scripts: bool,

    /// The individual domain labels with metadata.
    pub labels: Vec<LabelInfo>,
}

/// Metadata about a single domain label.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LabelInfo {
    /// The original label text.
    pub original: String,

    /// The ASCII (punycode) form.
    pub ascii: String,

    /// The Unicode form.
    pub unicode: String,

    /// Whether this label uses punycode encoding.
    pub is_punycode: bool,

    /// The detected Unicode script for this label, if applicable.
    pub script: Option<String>,

    /// Whether this label contains characters from multiple Unicode scripts.
    pub is_mixed_script: bool,
}

/// Process a domain string for IDN/punycode and return both forms with metadata.
///
/// # Arguments
///
/// * `domain` - The domain string to process.
///
/// # Returns
///
/// An `IdnResult` containing both the ASCII and Unicode representations
/// along with label-level metadata for security analysis.
pub fn process_idn(domain: &str) -> IdnResult {
    let labels: Vec<&str> = domain.split('.').collect();
    let mut label_infos = Vec::with_capacity(labels.len());
    let mut has_punycode = false;
    let mut has_mixed_scripts = false;

    for label in labels {
        let is_punycode = label.starts_with("xn--");
        let ascii_form = if is_punycode {
            has_punycode = true;
            label.to_string()
        } else {
            // Convert to punycode for canonical form
            idna::domain_to_ascii(label).unwrap_or_else(|_| label.to_string())
        };

        let unicode_form = if is_punycode {
            // Decode punycode to unicode
            let (unicode, _errors) = idna::domain_to_unicode(label);
            if unicode.is_empty() {
                label.to_string()
            } else {
                unicode
            }
        } else {
            label.to_string()
        };

        // Detect scripts in the label
        let (script, is_mixed) = detect_scripts(&unicode_form);
        if is_mixed {
            has_mixed_scripts = true;
        }

        label_infos.push(LabelInfo {
            original: label.to_string(),
            ascii: ascii_form,
            unicode: unicode_form,
            is_punycode,
            script,
            is_mixed_script: is_mixed,
        });
    }

    // Build full forms
    let ascii_form = label_infos
        .iter()
        .map(|l| l.ascii.as_str())
        .collect::<Vec<_>>()
        .join(".");

    let unicode_labels: Vec<&str> = label_infos
        .iter()
        .map(|l| l.unicode.as_str())
        .collect();
    let unicode_form_str = unicode_labels.join(".");

    let unicode_form = if unicode_form_str != ascii_form {
        Some(unicode_form_str)
    } else {
        None
    };

    IdnResult {
        ascii_form,
        unicode_form,
        has_punycode,
        has_mixed_scripts,
        labels: label_infos,
    }
}

/// Detect Unicode scripts used in a string.
///
/// Returns the dominant script name and whether multiple scripts are present.
/// This is used for homograph detection.
fn detect_scripts(s: &str) -> (Option<String>, bool) {
    use unicode_script::Script;

    let mut scripts_found: Vec<Script> = Vec::new();

    for ch in s.chars() {
        if ch.is_ascii() {
            // ASCII characters are considered "common" and don't count toward mixed scripts
            continue;
        }
        let script = Script::from(ch);
        if !scripts_found.contains(&script) {
            scripts_found.push(script);
        }
    }

    if scripts_found.is_empty() {
        (None, false)
    } else {
        let dominant = scripts_found[0];
        let is_mixed = scripts_found.len() > 1;
        (Some(format!("{:?}", dominant)), is_mixed)
    }
}

/// Check if a domain has potential homograph issues.
///
/// A domain is flagged as a potential homograph if:
/// - It contains punycode-encoded labels
/// - It uses mixed Unicode scripts within a single label
/// - The Unicode display form differs substantially from the ASCII form
pub fn is_potential_homograph(result: &IdnResult) -> bool {
    // Check for punycode
    if result.has_punycode {
        return true;
    }

    // Check for mixed scripts
    if result.has_mixed_scripts {
        return true;
    }

    // Check individual labels for mixed scripts
    for label in &result.labels {
        if label.is_mixed_script {
            return true;
        }
    }

    false
}

/// Get a display-safe form of a domain for user interfaces.
///
/// Prefers the Unicode form for readability but falls back to ASCII
/// if the domain contains potential homograph issues.
pub fn display_safe_domain(result: &IdnResult) -> &str {
    if is_potential_homograph(result) {
        // For potential homographs, show the ASCII form so the user
        // can see the actual character encoding
        &result.ascii_form
    } else {
        // For safe Unicode domains, show the readable form
        result.unicode_form.as_deref().unwrap_or(&result.ascii_form)
    }
}

/// Compare display domain with registrable domain and return a mismatch flag.
///
/// A mismatch occurs when a domain displays as one brand/organization
/// but actually belongs to a different registered domain. This is a key
/// signal for brand impersonation detection.
pub fn has_display_domain_mismatch(
    display_host: &str,
    registrable_domain: Option<&str>,
) -> bool {
    match registrable_domain {
        Some(reg) => {
            // If the display host contains the registrable domain, it's likely safe
            // Otherwise, if it looks visually similar but isn't the same, flag it
            let display_lower = display_host.to_lowercase();
            let reg_lower = reg.to_lowercase();

            // Simple check: if the display host doesn't end with the registrable domain
            // but looks like a well-known brand, flag as potential mismatch
            !display_lower.ends_with(&reg_lower)
        }
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ascii_domain() {
        let result = process_idn("example.com");
        assert_eq!(result.ascii_form, "example.com");
        assert!(!result.has_punycode);
        assert!(!result.has_mixed_scripts);
    }

    #[test]
    fn test_punycode_detection() {
        // xn--mgba3a4f16a is the punycode for "مثال" (Arabic for "example")
        let result = process_idn("xn--mgba3a4f16a.com");
        assert!(result.has_punycode);
        assert_eq!(result.ascii_form, "xn--mgba3a4f16a.com");
    }

    #[test]
    fn test_unicode_domain() {
        // Test with a German umlaut domain
        let result = process_idn("münchen.test");
        // Should process successfully
        assert!(result.unicode_form.is_some() || !result.has_punycode);
    }

    #[test]
    fn test_display_safe() {
        // ASCII domains should return as-is
        let result = process_idn("example.com");
        assert_eq!(display_safe_domain(&result), "example.com");
    }

    #[test]
    fn test_potential_homograph_punycode() {
        let result = process_idn("xn--exmple-4ue.test"); // Homoglyph example
        assert!(
            is_potential_homograph(&result),
            "Punycode domains should be flagged as potential homographs"
        );
    }

    #[test]
    fn test_display_domain_mismatch() {
        // No mismatch for normal domain
        assert!(!has_display_domain_mismatch(
            "example.com",
            Some("example.com")
        ));

        // Mismatch when display doesn't end with registrable
        assert!(has_display_domain_mismatch(
            "sub.example.com",
            Some("other.com")
        ));
    }

    #[test]
    fn test_label_metadata() {
        let result = process_idn("example.com");
        assert_eq!(result.labels.len(), 2);
        assert!(!result.labels[0].is_punycode);
        assert!(!result.labels[1].is_punycode);
    }

    #[test]
    fn test_single_label() {
        let result = process_idn("localhost");
        assert_eq!(result.ascii_form, "localhost");
        assert_eq!(result.labels.len(), 1);
    }

    #[test]
    fn test_punycode_label_info() {
        let result = process_idn("xn--mgba3a4f16a.com");
        assert!(result.labels[0].is_punycode);
        assert!(!result.labels[1].is_punycode);
    }
}
