/**
 * Puppeteer-backed test for the `--local-storage` URL-scan injection
 * (issue #451). Verifies detectUrl() actually writes localStorage before the
 * page's own scripts run, and that `reportTarget` disambiguates findings
 * across multiple scan passes of the same URL.
 *
 * The fixture throws (surfacing as a `script-error` finding) unless
 * localStorage.theme matches what it expects, so a pass with no injection
 * proves the fixture is theme-sensitive, and a pass with the right value
 * proves the injection landed before first script execution.
 *
 * Run via Node's built-in test runner:
 *   node --test tests/detect-url-local-storage.test.mjs
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { detectUrl } from '../cli/engine/engines/browser/detect-url.mjs';

let server;
let baseUrl;

before(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><script>
      if (localStorage.getItem('theme') !== 'dark') {
        throw new Error('theme-not-injected: ' + localStorage.getItem('theme'));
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

describe('detectUrl — localStorage injection', () => {
  it('control: without injection, the theme-sensitive fixture throws', async () => {
    const findings = await detectUrl(baseUrl, { contentHidden: false, visualContrast: false });
    const scriptErrors = findings.filter(f => f.antipattern === 'script-error');
    assert.equal(scriptErrors.length, 1, 'fixture should throw when theme is not injected');
    assert.match(scriptErrors[0].snippet, /theme-not-injected/);
  });

  it('injects localStorage before first script execution via evaluateOnNewDocument', async () => {
    const findings = await detectUrl(baseUrl, {
      localStorage: { theme: 'dark' },
      contentHidden: false,
      visualContrast: false,
    });
    const scriptErrors = findings.filter(f => f.antipattern === 'script-error');
    assert.equal(scriptErrors.length, 0, 'fixture must not throw once theme=dark is injected');
  });

  it('labels findings under reportTarget when the caller runs multiple passes', async () => {
    const findings = await detectUrl(baseUrl, {
      // Leave theme unset so the fixture throws, producing a findable finding
      // whose `file` we can assert on.
      reportTarget: `${baseUrl} [theme=light]`,
      contentHidden: false,
      visualContrast: false,
    });
    const scriptErrors = findings.filter(f => f.antipattern === 'script-error');
    assert.equal(scriptErrors.length, 1);
    assert.equal(scriptErrors[0].file, `${baseUrl} [theme=light]`);
  });
});
