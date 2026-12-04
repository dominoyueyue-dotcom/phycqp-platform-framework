import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, toCsv } from '../web/src/core/csv.js';
import { PreviewAdapter } from '../web/src/core/preview-adapter.js';
import { HttpAdapter, normalizeRun } from '../web/src/core/http-adapter.js';
import { metricChart } from '../web/src/ui/chart.js';

test('CSV preserves BOM headers, quoted commas, newlines and quotes', () => {
  const parsed = parseCsv('\uFEFFfirst,second\r\n"a,b","line\nnext"\r\n"a""b",c');
  assert.deepEqual(parsed.columns, ['first', 'second']);
  assert.deepEqual(parsed.rows, [['a,b', 'line\nnext'], ['a"b', 'c']]);
});
test('CSV rejects malformed records and enforces limits', () => {
  for (const text of ['a,a\n1,2', 'a,b\n1', 'a\n"unclosed', 'a\n"closed"x']) assert.throws(() => parseCsv(text));
  assert.throws(() => parseCsv('a\n1\n2', { maxRows: 1 }), /csvLimit/);
});
test('CSV export treats spreadsheet formulas as text and keeps numeric negatives numeric', () => {
  const csv = toCsv(['text', 'number'], [['=1+1', -2], ['@function', 3]]);
  assert.ok(csv.includes("'=1+1,-2")); assert.ok(csv.includes("'@function,3"));
});
test('interface preview supports lifecycle controls and produces no computed values', async () => {
  const adapter = new PreviewAdapter({ automatic: false });
  const run = await adapter.createRun({ name: 'Interface test' });
  await adapter.controlRun(run.id, 'pause'); await adapter.controlRun(run.id, 'step');
  assert.equal((await adapter.getRun(run.id)).status, 'paused');
  assert.equal((await adapter.getRun(run.id)).stage, 1);
  await adapter.controlRun(run.id, 'resume'); adapter.advance(run.id); adapter.advance(run.id);
  assert.equal((await adapter.getRun(run.id)).status, 'completed');
  assert.deepEqual((await adapter.getResult(run.id)).rows, []);
  assert.deepEqual((await adapter.getRun(run.id)).metrics, []); adapter.dispose();
});
test('HTTP adapter transmits only an explicit request and omits credentials', async () => {
  const calls = [];
  const adapter = new HttpAdapter('/api', { origin: 'http://localhost', fetcher: async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => ({ id: 'unit-run', status: 'running' }) };
  } });
  assert.equal(calls.length, 0);
  await adapter.createRun({ name: 'Unit run', parameters: {} });
  assert.equal(calls.length, 1); assert.equal(calls[0].url, 'http://localhost/api/runs');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(JSON.parse(calls[0].init.body).name, 'Unit run');
});
test('adapter rejects credentials in URLs and invalid response states', () => {
  assert.throws(() => new HttpAdapter('https://user:secret@localhost/api'), /invalidUrl/);
  assert.throws(() => new HttpAdapter('file:///local'), /invalidUrl/);
  assert.throws(() => normalizeRun({ id: 'x', status: 'unexpected' }), /invalidResponse/);
});
test('chart names are escaped instead of becoming active markup', () => {
  const html = metricChart([{ name: '<img src=x onerror=alert(1)>', points: [{ step: 1, value: 2 }] }], 'empty');
  assert.ok(!html.includes('<img')); assert.ok(html.includes('&lt;img'));
});
