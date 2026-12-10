use pg_features::extract_features;
use pg_rules::models::RuleMeta;
use pg_rules::{RuleCategory, RuleMatcher, RuleSet, Severity};
use pg_url::normalize_url;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::Write;
use std::process::{Command, Stdio};
use std::time::Instant;

fn compute_url_hash(url: &pg_url::models::NormalizedUrl) -> String {
    let canonical = format!(
        "{}://{}{}{}",
        url.scheme,
        url.normalized_host,
        if let Some(port) = url.port {
            format!(":{}", port)
        } else {
            String::new()
        },
        url.normalized_path,
    );
    let mut hasher = Sha256::new();
    hasher.update(canonical.as_bytes());
    let digest = hasher.finalize();
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{:02x}", b));
    }
    out
}

fn gzip_size_bytes(raw: &[u8]) -> Option<usize> {
    let tmp = std::env::temp_dir().join("phishtra_feed_pack_tmp.json");
    fs::write(&tmp, raw).ok()?;
    let ps = format!(
        "$bytes = [System.IO.File]::ReadAllBytes('{}'); $ms = New-Object System.IO.MemoryStream; $gz = New-Object System.IO.Compression.GzipStream($ms, [System.IO.Compression.CompressionMode]::Compress, $true); $gz.Write($bytes, 0, $bytes.Length); $gz.Close(); [Console]::WriteLine($ms.Length)",
        tmp.to_string_lossy().replace('\'', "''")
    );
    let out = Command::new("powershell")
        .args(["-NoProfile", "-Command", &ps])
        .output()
        .ok()?;
    let _ = fs::remove_file(&tmp);
    String::from_utf8_lossy(&out.stdout).trim().parse::<usize>().ok()
}

struct Entry {
    host: String,
    hash: String,
    norm: pg_url::models::NormalizedUrl,
    feats: pg_features::models::UrlFeatures,
}

fn main() {
    let csv = fs::read_to_string("target/phishtank_online.csv")
        .expect("target/phishtank_online.csv required");
    let mut by_day: BTreeMap<String, Vec<Entry>> = BTreeMap::new();

    for line in csv.lines().skip(1) {
        let cols: Vec<&str> = line.split(',').collect();
        if cols.len() < 4 {
            continue;
        }
        let u = cols[1].trim_matches('"');
        let st = cols[3].trim_matches('"');
        let Some(day) = st.get(0..10) else { continue };
        let is_ymd = day.len() == 10
            && day.as_bytes()[4] == b'-'
            && day.as_bytes()[7] == b'-'
            && day.bytes().all(|b| b.is_ascii_digit() || b == b'-');
        if !is_ymd {
            continue;
        }
        if let Ok(norm) = normalize_url(u) {
            let feats = extract_features(&norm, None);
            let hash = compute_url_hash(&norm);
            let host = norm.normalized_host.clone();
            by_day.entry(day.to_string()).or_default().push(Entry {
                host,
                hash,
                norm,
                feats,
            });
        }
    }

    // Pick >= 30 most recent days that have at least 10 entries
    let candidate_days: Vec<String> = by_day
        .iter()
        .filter(|(_, v)| v.len() >= 10)
        .map(|(k, _)| k.clone())
        .collect();
    let n_days = candidate_days.len().min(30);
    let test_days: Vec<String> = candidate_days
        .iter()
        .rev()
        .take(n_days)
        .cloned()
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();

    println!(
        "=== ITEM 6: PHISHTANK DAILY FEED PACK EXPERIMENT ({} days) ===",
        test_days.len()
    );
    let mut recalls = Vec::new();
    let mut exact_only_tot = 0usize;
    let mut hash_only_tot = 0usize;
    let mut both_tot = 0usize;
    let mut seen_domain_tot = 0usize;
    let mut tot_day_entries = 0usize;
    let mut load_ms_list = Vec::new();
    let mut match_us_list = Vec::new();
    let mut raw_kb_list = Vec::new();
    let mut last_gzip_kb = 0.0_f64;

    for (idx, day) in test_days.iter().enumerate() {
        let mut exact_set: HashSet<String> = HashSet::new();
        let mut hash_set: HashSet<String> = HashSet::new();
        for (d, entries) in &by_day {
            if d < day {
                for e in entries {
                    exact_set.insert(e.host.clone());
                    hash_set.insert(e.hash.clone());
                }
            }
        }

        let mut ruleset = RuleSet::new("pt-daily-exp", "1.0.0", RuleCategory::OfficialBlock);
        ruleset.compiled_rules.exact_domains = exact_set.iter().cloned().collect();
        ruleset.compiled_rules.exact_meta = vec![
            RuleMeta {
                severity: Severity::High,
                category: RuleCategory::OfficialBlock,
            };
            ruleset.compiled_rules.exact_domains.len()
        ];
        ruleset.compiled_rules.url_hashes = hash_set.iter().cloned().collect();
        ruleset.compiled_rules.hash_meta = vec![
            RuleMeta {
                severity: Severity::Critical,
                category: RuleCategory::OfficialBlock,
            };
            ruleset.compiled_rules.url_hashes.len()
        ];

        // Serialize exact + hash payload to JSON to measure raw & gzipped size on the last day
        let mut raw_bytes = Vec::with_capacity(3_500_000);
        raw_bytes.extend_from_slice(b"{\"exact_domains\":[");
        for (i, d) in ruleset.compiled_rules.exact_domains.iter().enumerate() {
            if i > 0 { raw_bytes.push(b','); }
            raw_bytes.push(b'"');
            raw_bytes.extend_from_slice(d.as_bytes());
            raw_bytes.push(b'"');
        }
        raw_bytes.extend_from_slice(b"],\"url_hashes\":[");
        for (i, h) in ruleset.compiled_rules.url_hashes.iter().enumerate() {
            if i > 0 { raw_bytes.push(b','); }
            raw_bytes.push(b'"');
            raw_bytes.extend_from_slice(h.as_bytes());
            raw_bytes.push(b'"');
        }
        raw_bytes.extend_from_slice(b"]}");
        let raw_kb = raw_bytes.len() as f64 / 1024.0;
        if idx + 1 == test_days.len() {
            if let Some(gz) = gzip_size_bytes(&raw_bytes) {
                last_gzip_kb = gz as f64 / 1024.0;
            }
        }

        let t_load = Instant::now();
        let matcher = RuleMatcher::with_ruleset(ruleset);
        let load_ms = t_load.elapsed().as_secs_f64() * 1000.0;

        let day_entries = &by_day[day];
        let mut hits = 0usize;
        let t_match = Instant::now();
        for e in day_entries {
            let m = matcher.match_url(&e.norm, &e.feats).unwrap();
            let has_exact = m.iter().any(|r| r.rule_name == "exact_domain_match");
            let has_hash = m.iter().any(|r| r.rule_name == "url_hash_match");
            if has_exact || has_hash {
                hits += 1;
            }
            match (has_exact, has_hash) {
                (true, true) => both_tot += 1,
                (true, false) => exact_only_tot += 1,
                (false, true) => hash_only_tot += 1,
                _ => {}
            }
            if exact_set.contains(&e.host) {
                seen_domain_tot += 1;
            }
        }
        tot_day_entries += day_entries.len();
        let match_us =
            t_match.elapsed().as_secs_f64() * 1_000_000.0 / (day_entries.len().max(1) as f64);
        let recall = hits as f64 * 100.0 / (day_entries.len().max(1) as f64);

        recalls.push(recall);
        load_ms_list.push(load_ms);
        match_us_list.push(match_us);
        raw_kb_list.push(raw_kb);

        println!(
            "  D={} | n_D={:4} | hits={:3} ({:5.2}%) | raw={:7.1} KB | load={:6.2} ms | match={:7.2} us/URL",
            day, day_entries.len(), hits, recall, raw_kb, load_ms, match_us
        );
    }

    let mean = |xs: &[f64]| xs.iter().sum::<f64>() / (xs.len().max(1) as f64);
    let r_mean = mean(&recalls);
    let sd = if recalls.len() > 1 {
        let var = recalls.iter().map(|x| (x - r_mean).powi(2)).sum::<f64>()
            / ((recalls.len() - 1) as f64);
        var.sqrt()
    } else {
        0.0
    };
    let se = sd / (recalls.len().max(1) as f64).sqrt();
    let ci_half = 2.045 * se; // t_0.975, df=29
    println!("\n  Summary across {} days (total day-D entries={}):", recalls.len(), tot_day_entries);
    println!(
        "    Recall mean = {:.2}%  95% CI = [{:.2}%, {:.2}%]  (sd={:.2}%)",
        r_mean,
        (r_mean - ci_half).max(0.0),
        (r_mean + ci_half).min(100.0),
        sd
    );
    let hits_tot = exact_only_tot + hash_only_tot + both_tot;
    println!(
        "    Breakdown: exact_only={}, hash_only={}, both={}, total_hits={} | prior_seen_domain_entries={}/{} ({:.2}%)",
        exact_only_tot,
        hash_only_tot,
        both_tot,
        hits_tot,
        seen_domain_tot,
        tot_day_entries,
        seen_domain_tot as f64 * 100.0 / tot_day_entries.max(1) as f64
    );
    println!(
        "    Mean pack raw size = {:.1} KB | Final day raw = {:.1} KB | Final day gzipped = {:.1} KB",
        mean(&raw_kb_list),
        raw_kb_list.last().copied().unwrap_or(0.0),
        last_gzip_kb
    );
    println!("    Mean RuleMatcher load = {:.2} ms | Mean match latency = {:.2} us/URL", mean(&load_ms_list), mean(&match_us_list));

    // Benchmark url_hashes linear scan at 100,000 entries
    let mut rs100k = RuleSet::new("hash-bench", "1.0.0", RuleCategory::OfficialBlock);
    rs100k.compiled_rules.url_hashes = (0..100_000usize).map(|i| format!("{:064x}", i)).collect();
    rs100k.compiled_rules.hash_meta = vec![
        RuleMeta {
            severity: Severity::Critical,
            category: RuleCategory::OfficialBlock,
        };
        100_000
    ];
    let hm = RuleMatcher::with_ruleset(rs100k);
    let q_norm = normalize_url("https://benign-miss.example.org/path").unwrap();
    let q_feats = extract_features(&q_norm, None);
    let t_h = Instant::now();
    for _ in 0..500 {
        let _ = hm.match_url(&q_norm, &q_feats).unwrap();
    }
    let h_us = t_h.elapsed().as_secs_f64() * 1_000_000.0 / 500.0;
    println!("    url_hashes 100k linear-scan latency = {:.2} us/URL (500 iters)", h_us);
}
