import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/app.js';

test('answers requests', async () => {
  const response = await createApp().inject('/');
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().service, '<< service.fullName >>');
});

test('the health checks used by the platform work', async () => {
  const app = createApp();
  for (const path of ['<< values['runtime.liveness'] >>', '<< values['runtime.readiness'] >>']) {
    assert.equal((await app.inject(path)).statusCode, 200);
  }
});
