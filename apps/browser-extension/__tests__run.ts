import { execSync } from 'child_process';
import { existsSync } from 'fs';

// Quick check the test file exists
console.log('Test file exists:', existsSync('./src/__tests__/override-log.test.ts'));
console.log('Test file exists abs:', existsSync('c:\\Users\\KIIT\\OneDrive\\Documents\\AntiphishingApp\\apps\\browser-extension\\src\\__tests__\\override-log.test.ts'));
console.log('CWD:', process.cwd());

// Try vitest
try {
  const result = execSync('npx vitest run src/__tests__/override-log.test.ts --reporter verbose', { 
    cwd: 'c:\\Users\\KIIT\\OneDrive\\Documents\\AntiphishingApp\\apps\\browser-extension',
    stdio: 'pipe',
    shell: true,
    encoding: 'utf-8'
  });
  console.log('STDOUT:', result);
} catch (e: any) {
  console.log('STDERR:', e.stderr);
  console.log('STDOUT:', e.stdout);
}
