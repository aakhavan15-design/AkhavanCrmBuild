import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

// Keep the HTTP integration isolated even when the developer has a configured .env.
Object.assign(process.env, {
  NODE_ENV: 'test', DEMO_AUTH: 'true', ENTITY_STORE_DRIVER: 'memory',
  SQLSERVER_HOST: '', SQLSERVER_DATABASE: '', SQLSERVER_USER: '', SQLSERVER_PASSWORD: '',
});
const { app, issueToken } = await import('../server/index.mjs');

test('quote POST and PUT receipts match the next authorized GET', async t => {
  const listener = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => listener.close(resolve)));
  await once(listener, 'listening');
  const endpoint = 'http://127.0.0.1:' + listener.address().port + '/api/v1/quotes';
  const token = issueToken({ tenantId: 'test-tenant', userId: 'test-owner', role: 'ADMIN' });
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  const draft = { id: 'receipt-test', status: 'DRAFT', ownerId: 'test-owner', lines: [] };
  for (const [method, target, status] of [['POST', endpoint, 201], ['PUT', endpoint + '/' + draft.id, 200]]) {
    const response = await fetch(target, { method, headers, body: JSON.stringify({
      ...draft, notes: method, erpReviewVersion: 'old-client-version',
    }) });
    assert.equal(response.status, status);
    const receipt = await response.json();
    const read = await fetch(endpoint + '/' + draft.id, { headers });
    assert.equal(read.status, 200);
    assert.deepEqual(receipt, await read.json());
    assert.equal(receipt.notes, method);
    assert.notEqual(receipt.erpReviewVersion, 'old-client-version');
  }
  const reviewName = 'علي كريمي ١٢٣';
  const edit = await fetch(endpoint + '/' + draft.id, {
    method: 'PUT', headers, body: JSON.stringify({ notes: reviewName }),
  });
  assert.equal(edit.status, 200);
  const search = await fetch(endpoint + '?search=' + encodeURIComponent('علی کریمی ۱۲۳'), { headers });
  assert.equal(search.status, 200);
  assert.deepEqual((await search.json()).items.map(quote => quote.id), [draft.id]);
});
