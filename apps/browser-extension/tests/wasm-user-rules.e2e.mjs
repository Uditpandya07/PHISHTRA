import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wasmEntry = path.resolve(__dirname, '../../../target/wasm-pkg/pg_ffi.js');
const require = createRequire(import.meta.url);

function loadFreshWasm() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes('wasm-pkg')) {
      delete require.cache[key];
    }
  }
  return require(wasmEntry);
}

const packV1 = JSON.stringify({
  pack_id: 'e2e-pack',
  version: '1.0.0',
  schema_version: '1.0.0',
  rules: [
    {
      id: 'high-rule',
      type: 'exact_domain',
      category: 'official_block',
      severity: 'high',
      description: 'High severity test domain',
      domain: 'high-blocked.example.com',
    },
    {
      id: 'critical-rule',
      type: 'exact_domain',
      category: 'official_block',
      severity: 'critical',
      description: 'Critical severity test domain',
      domain: 'critical-blocked.example.com',
    },
  ],
});

const packV2 = JSON.stringify({
  pack_id: 'e2e-pack',
  version: '1.0.1',
  schema_version: '1.0.0',
  rules: [
    {
      id: 'high-rule',
      type: 'exact_domain',
      category: 'official_block',
      severity: 'high',
      description: 'High severity test domain (v2)',
      domain: 'high-blocked.example.com',
    },
    {
      id: 'critical-rule',
      type: 'exact_domain',
      category: 'official_block',
      severity: 'critical',
      description: 'Critical severity test domain (v2)',
      domain: 'critical-blocked.example.com',
    },
  ],
});

const persistedUserRules = JSON.stringify([
  { domain: 'user-blocked.example.org', action: 'block', match: 'subdomains' },
  { domain: 'high-blocked.example.com', action: 'allow', match: 'subdomains' },
  { domain: 'critical-blocked.example.com', action: 'allow', match: 'subdomains' },
]);

function scan(wasm, url) {
  return JSON.parse(wasm.scan_url(url, 0));
}

// 1. Initial worker boot + pack load + user rules
let wasm = loadFreshWasm();
wasm.init_scanner();
wasm.load_rules_json(packV1);

const report = JSON.parse(wasm.set_user_rules(persistedUserRules));
assert.equal(report.applied, 3, 'all 3 valid user rules should apply');
assert.deepEqual(report.skipped, []);

// user block -> blocked
let res = scan(wasm, 'https://user-blocked.example.org/login');
assert.equal(res.decision.risk_level, 'Critical');
assert.ok(
  res.decision.reasons.some((r) => r.category === 'UserBlocklist'),
  'expected UserBlocklist reason'
);

// user allow on High pack rule -> allowed
res = scan(wasm, 'https://high-blocked.example.com/');
assert.equal(res.decision.risk_level, 'Safe');
assert.equal(res.decision.action, 'Allow');

// user allow on Critical pack rule -> still blocked
res = scan(wasm, 'https://critical-blocked.example.com/');
assert.equal(res.decision.risk_level, 'Critical');

// 2. Rules survive a pack load
wasm.load_rules_json(packV2);
res = scan(wasm, 'https://user-blocked.example.org/login');
assert.equal(res.decision.risk_level, 'Critical', 'user block must survive pack reload');
res = scan(wasm, 'https://high-blocked.example.com/');
assert.equal(res.decision.risk_level, 'Safe', 'user allow must survive pack reload');
res = scan(wasm, 'https://critical-blocked.example.com/');
assert.equal(res.decision.risk_level, 'Critical', 'critical pack must still block after reload');

// 3. Simulate worker restart (fresh WASM module instance + re-sync from persisted storage)
wasm = loadFreshWasm();
wasm.init_scanner();
wasm.load_rules_json(packV2);
wasm.set_user_rules(persistedUserRules);

res = scan(wasm, 'https://user-blocked.example.org/login');
assert.equal(res.decision.risk_level, 'Critical', 'user block must hold after worker restart');
res = scan(wasm, 'https://high-blocked.example.com/');
assert.equal(res.decision.risk_level, 'Safe', 'user allow must hold after worker restart');
res = scan(wasm, 'https://critical-blocked.example.com/');
assert.equal(res.decision.risk_level, 'Critical', 'critical pack must still block after worker restart');

// 4. PageSignals WASM API (booleans & counts only)
const bankSafe = JSON.parse(
  wasm.scan_url_with_page_signals(
    'https://online.chase.com/auth/login',
    0,
    JSON.stringify({
      has_password_input: true,
      form_action_host_mismatch: false,
      brand_in_title_mismatch: false,
      password_input_count: 1,
      external_form_count: 0,
    })
  )
);
assert.equal(bankSafe.decision.risk_level, 'Safe', 'benign bank login must stay Safe');

const phishPage = JSON.parse(
  wasm.scan_url_with_page_signals(
    'https://portal.unfamiliar-host.example/login',
    0,
    JSON.stringify({
      has_password_input: true,
      form_action_host_mismatch: true,
      brand_in_title_mismatch: false,
      password_input_count: 1,
      external_form_count: 1,
    })
  )
);
assert.equal(phishPage.decision.risk_level, 'High', 'password + external form action must block');
assert.ok(
  phishPage.decision.reasons.some((r) => r.reason_code === 'page_credential_form_mismatch'),
  'expected page_credential_form_mismatch reason'
);

console.log('PASS: real WASM Node E2E user-rules & pack survival test');
