/**
 * End-to-end CLI coverage for `--local-storage` (issue #451): repeating the
 * same key runs one full scan pass per value, findings from multi-pass scans
 * are labeled per pass, and malformed flags fail loudly.
 *
 * Run with: node --test tests/detect-cli-local-storage.test.mjs
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(__dirname, '../cli/bin/cli.js');

let server;
let baseUrl;

before(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><script>
      var theme = localStorage.getItem('theme') || 'none';
      if (theme !== 'dark') {
        throw new Error('theme-was: ' + theme);
      }
    </script></head><body><h1>Fixture</h1></body></html>`);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

// spawnSync would block this process's event loop for the whole CLI run —
// including the in-process HTTP server above, whose requests only get
// serviced between event-loop turns. The child's browser would then time out
// dialing a server that can never answer. Use async spawn so the fixture
// server keeps serving while the CLI (and its headless Chrome) runs.
function runDetect(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, 'detect', '--json', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

describe('detect CLI --local-storage', () => {
  it('injects a single value into the URL scan (fixture no longer throws)', async () => {
    const result = await runDetect(['--local-storage', 'theme=dark', baseUrl]);
    const findings = JSON.parse(result.stdout || '[]');
    const scriptErrors = findings.filter(f => f.antipattern === 'script-error');
    assert.equal(scriptErrors.length, 0);
    assert.equal(result.status, 0);
  });

  it('fans repeated keys out into one labeled pass per value', async () => {
    const result = await runDetect([
      '--local-storage', 'theme=dark',
      '--local-storage', 'theme=light',
      baseUrl,
    ]);
    const findings = JSON.parse(result.stdout || '[]');
    const scriptErrors = findings.filter(f => f.antipattern === 'script-error');
    // theme=dark passes (fixture is happy); theme=light throws.
    assert.equal(scriptErrors.length, 1);
    assert.equal(scriptErrors[0].file, `${baseUrl} [theme=light]`);
    assert.match(scriptErrors[0].snippet, /theme-was: light/);
  });

  it('rejects a --local-storage flag without KEY=VALUE', async () => {
    const result = await runDetect(['--local-storage', 'not-a-pair', baseUrl]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--local-storage requires a KEY=VALUE pair/);
  });
});
