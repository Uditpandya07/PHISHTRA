const fs = require('fs');
const path = require('path');
function replaceAll(file, search, replace) {
  const p = path.resolve(__dirname, file);
  if (fs.existsSync(p)) {
    let content = fs.readFileSync(p, 'utf8');
    content = content.split(search).join(replace);
    fs.writeFileSync(p, content);
  }
}
replaceAll('src/wasm/wasm-loader.ts', "const WASM_GLUE_PATH = 'wasm/pg_core.js';", "");
replaceAll('src/scanner/ScannerService.ts', "MIN_RETENTION_DAYS,", "");
replaceAll('src/scanner/ScannerService.ts', "MAX_RETENTION_DAYS,", "");
replaceAll('src/scanner/ScannerService.ts', "MIN_HISTORY_ENTRIES,", "");
replaceAll('src/scanner/ScannerService.ts', "MAX_HISTORY_ENTRIES,", "");
replaceAll('src/popup/index.ts', ", srOnly", "");
replaceAll('src/popup/license-ui.ts', ", srOnly", "");
replaceAll('src/settings/pack-import-ui.ts', ", moveFocus", "");
replaceAll('src/background/index.ts', "GetHistoryStatsRequest, ", "");
replaceAll('src/settings/history-view-ui.ts', "GetHistoryPageRequest, ", "");
replaceAll('src/build-pipeline.test.ts', "readdirSync, statSync, ", "");
replaceAll('src/__tests__/wasm-loader.test.ts', "const flushMicrotasks", "// const flushMicrotasks");
replaceAll('src/__tests__/wasm-loader.test.ts', "const outcome = ", "// const outcome = ");
replaceAll('src/__tests__/warning-page.test.ts', "const riskLevel = ", "// const riskLevel = ");
replaceAll('src/__tests__/user-rules.test.ts', "const savedRules = ", "// const savedRules = ");
replaceAll('src/__tests__/override-log.test.ts', "const TEST_URL_2", "// const TEST_URL_2");
replaceAll('src/__tests__/override-token.test.ts', "const token = ", "// const token = ");
replaceAll('src/__tests__/override-token.test.ts', "const token2 = ", "// const token2 = ");
replaceAll('src/__tests__/pack-loader.test.ts', "const TEST_PUBLIC_KEY_HEX", "// const TEST_PUBLIC_KEY_HEX");
replaceAll('src/__tests__/pack-loader.test.ts', "const BUNDLED_PACK_SOURCES", "// const BUNDLED_PACK_SOURCES");
replaceAll('src/__tests__/navigation-interceptor.test.ts', "const urlHashDifferent = ", "// const urlHashDifferent = ");

function removeNullChecks(file) {
    const p = path.resolve(__dirname, file);
    if (fs.existsSync(p)) {
      let content = fs.readFileSync(p, 'utf8');
      content = content.replace(/\.error\b/g, '?.error');
      content = content.replace(/\.result\b/g, '?.result');
      content = content.replace(/\.ok\b/g, '?.ok');
      content = content.replace(/\.decision\b/g, '?.decision');
      content = content.replace(/\.risk_level\b/g, '?.risk_level');
      content = content.replace(/\.outcome\b/g, '?.outcome');
      content = content.replace(/\.id\b/g, '?.id');
      content = content.replace(/\.url\b/g, '?.url');
      content = content.replace(/\.success\b/g, '?.success');
      fs.writeFileSync(p, content);
    }
}
removeNullChecks('src/__tests__/user-rules.test.ts');
removeNullChecks('src/__tests__/pack-verifier.test.ts');
removeNullChecks('src/__tests__/privacy-no-network.test.ts');
removeNullChecks('src/__tests__/scan-history.test.ts');
removeNullChecks('src/__tests__/scanner-service.test.ts');

function fixNavDetails(file) {
    const p = path.resolve(__dirname, file);
    if (fs.existsSync(p)) {
      let content = fs.readFileSync(p, 'utf8');
      content = content.replace(/as NavDetails/g, 'as chrome.webNavigation.WebNavigationParentedCallbackDetails');
      fs.writeFileSync(p, content);
    }
}
fixNavDetails('src/__tests__/navigation-interceptor.test.ts');

