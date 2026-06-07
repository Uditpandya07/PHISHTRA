//! Tamper Watchdog module.
//!
//! Spawns a background thread that periodically hashes the executing binary
//! on disk and exits the process if any mismatch (tampering) is detected.

use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;
use std::thread;
use std::time::Duration;

/// Computes the SHA-256 hash of a file at the specified path.
fn compute_file_hash(path: &Path) -> std::io::Result<Vec<u8>> {
    let file = File::open(path)?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 4096];

    loop {
        let count = reader.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }

    Ok(hasher.finalize().to_vec())
}

/// Spawns the background watchdog thread to watch for binary tampering.
pub fn start_watchdog() {
    thread::spawn(|| {
        let exe_path = match std::env::current_exe() {
            Ok(p) => p,
            Err(_) => std::process::exit(1), // Fail-closed
        };

        // Compute initial hash of the executing binary
        let initial_hash = match compute_file_hash(&exe_path) {
            Ok(h) => h,
            Err(_) => std::process::exit(1), // Fail-closed
        };

        loop {
            thread::sleep(Duration::from_secs(10));

            // Re-hash and compare
            match compute_file_hash(&exe_path) {
                Ok(current_hash) => {
                    if current_hash != initial_hash {
                        // Tampering detected: exit immediately
                        std::process::exit(1);
                    }
                }
                Err(_) => {
                    // Fail-closed if we cannot read the binary anymore
                    std::process::exit(1);
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_hash_valid_file() {
        let temp_dir = std::env::temp_dir();
        let file_path = temp_dir.join("watchdog_test.txt");
        std::fs::write(&file_path, b"test content").unwrap();

        let hash_res = compute_file_hash(&file_path);
        assert!(hash_res.is_ok());

        let hash = hash_res.unwrap();
        assert_eq!(hash.len(), 32); // SHA-256 is 32 bytes

        let _ = std::fs::remove_file(file_path);
    }
}
