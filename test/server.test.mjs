import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createStaticServer } from '../server.mjs';

test('static server exposes only public assets and rejects traversal/write requests', async () => {
  const server = createStaticServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(base + '/'); assert.equal(home.status, 200);
    assert.ok(home.headers.get('content-security-policy').includes("script-src 'self'"));
    assert.ok((await home.text()).includes('src/app.js'));
    for (const route of ['/package.json', '/README.md', '/.git/config', '/downloads/unknown.csv']) assert.equal((await fetch(base + route)).status, 404);
    assert.equal((await fetch(base + '/api/runs', { method: 'POST' })).status, 405);
    const traversal = await new Promise((resolve, reject) => {
      http.get(base + '/..%2fpackage.json', res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
    assert.equal(traversal, 403);
    const head = await fetch(base + '/styles.css', { method: 'HEAD' }); assert.equal(head.status, 200); assert.equal(await head.text(), '');
  } finally { await new Promise(resolve => server.close(resolve)); }
});
