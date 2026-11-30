'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createServer } = require('./index');

function get(server, path) {
  return fetch(`http://127.0.0.1:${server.address().port}${path}`);
}

test('GET /health returns ok', async () => {
  const server = createServer().listen(0);
  try {
    const res = await get(server, '/health');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(await res.json(), { status: 'ok' });
  } finally {
    server.close();
  }
});

test('GET / returns the service name', async () => {
  const server = createServer().listen(0);
  try {
    const res = await get(server, '/');
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).service, '${{ values.name }}');
  } finally {
    server.close();
  }
});

test('unknown path returns 404', async () => {
  const server = createServer().listen(0);
  try {
    const res = await get(server, '/nope');
    assert.strictEqual(res.status, 404);
  } finally {
    server.close();
  }
});
