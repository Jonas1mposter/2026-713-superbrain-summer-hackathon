import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../web/app.js', import.meta.url), 'utf8');

test('gateway config rejects static HTML responses before JSON parsing', () => {
  assert.match(source, /async function fetchGatewayConfig\(\)/);
  assert.match(source, /response\.ok/);
  assert.match(source, /content-type/);
  assert.doesNotMatch(source, /fetch\('\/api\/config'\)\.then\(\(response\) => response\.json\(\)\)/);
});
