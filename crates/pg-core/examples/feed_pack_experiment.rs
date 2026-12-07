use pg_features::extract_features;
use pg_rules::models::RuleMeta;
use pg_rules::{RuleCategory, RuleMatcher, RuleSet, Severity};
use pg_url::normalize_url;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs;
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

    // Pick the 10 most recent days that have at least 10 entries
    let candidate_days: Vec<String> = by_day
        .iter()
        .filter(|(_, v)| v.len() >= 10)
        .map(|(k, _)| k.clone())
        .collect();
    let test_days: Vec<String> = candidate_days
        .iter()
        .rev()
        .take(10)
        .cloned()
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();

    println!(
        "=== ITEM 5: PHISHTANK DAILY FEED PACK EXPERIMENT ({} days) ===",
        test_days.len()
    );
    let mut recalls = Vec::new();
    let mut load_ms_list = Vec::new();
    let mut match_us_list = Vec::new();
    let mut size_kb_list = Vec::new();

    for day in &test_days {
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
        ruleset.compiled_rules.exact_domains = exact_set.into_iter().collect();
        ruleset.compiled_rules.exact_meta = vec![
            RuleMeta {
                severity: Severity::High,
                category: RuleCategory::OfficialBlock,
            };
            ruleset.compiled_rules.exact_domains.len()
        ];
        ruleset.compiled_rules.url_hashes = hash_set.into_iter().collect();
        ruleset.compiled_rules.hash_meta = vec![
            RuleMeta {
                severity: Severity::Critical,
                category: RuleCategory::OfficialBlock,
            };
            ruleset.compiled_rules.url_hashes.len()
        ];

        // Estimate serialized JSON size of exact_domains + url_hashes pack
        let est_bytes = ruleset
            .compiled_rules
            .exact_domains
            .iter()
            .map(|s| s.len() + 4)
            .sum::<usize>()
            + ruleset
                .compiled_rules
                .url_hashes
                .iter()
                .map(|s| s.len() + 4)
                .sum::<usize>();
        let size_kb = est_bytes as f64 / 1024.0;

        let t_load = Instant::now();
        let matcher = RuleMatcher::with_ruleset(ruleset);
        let load_ms = t_load.elapsed().as_secs_f64() * 1000.0;

        let day_entries = &by_day[day];
        let mut hits = 0usize;
        let t_match = Instant::now();
        for e in day_entries {
            let m = matcher.match_url(&e.norm, &e.feats).unwrap();
            if !m.is_empty() {
                hits += 1;
            }
        }
        let match_us =
            t_match.elapsed().as_secs_f64() * 1_000_000.0 / (day_entries.len().max(1) as f64);
        let recall = hits as f64 * 100.0 / (day_entries.len().max(1) as f64);

        recalls.push(recall);
        load_ms_list.push(load_ms);
        match_us_list.push(match_us);
        size_kb_list.push(size_kb);

        println!(
            "  D={} | n_D={:4} | hits={:3} ({:5.2}%) | pack={:7.1} KB | load={:6.2} ms | match={:7.2} us/URL",
            day,
            day_entries.len(),
            hits,
            recall,
            size_kb,
            load_ms,
            match_us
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
    // t_0.975, df=9 is 2.262
    let ci_half = 2.262 * se;
    println!("\n  Summary across {} days:", recalls.len());
    println!(
        "    Recall mean = {:.2}%  95% CI = [{:.2}%, {:.2}%]  (sd={:.2}%)",
        r_mean,
        (r_mean - ci_half).max(0.0),
        (r_mean + ci_half).min(100.0),
        sd
    );
    println!("    Mean pack payload size = {:.1} KB", mean(&size_kb_list));
    println!("    Mean RuleMatcher load  = {:.2} ms", mean(&load_ms_list));
    println!(
        "    Mean match latency     = {:.2} us/URL",
        mean(&match_us_list)
    );
}
