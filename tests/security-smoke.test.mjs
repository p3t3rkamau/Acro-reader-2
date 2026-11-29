import test from 'node:test';
import assert from 'node:assert/strict';

const baseUrl = process.env.ACROR_TEST_BASE_URL?.replace(/\/$/, '');
const documentId = process.env.ACROR_TEST_DOCUMENT_ID;

test('unauthenticated administrator APIs never expose protected data', {
  skip: !baseUrl ? 'Set ACROR_TEST_BASE_URL to a deployed Preview URL.' : false,
}, async (t) => {
  const endpoints = [
    '/api/admin/audit',
    '/api/admin/viewers',
    '/api/admin/documents',
    '/api/admin/organizations',
  ];

  for (const endpoint of endpoints) {
    await t.test(endpoint, async () => {
      const response = await fetch(new URL(endpoint, baseUrl), {
        redirect: 'manual',
        headers: { accept: 'application/json' },
      });
      assert.notEqual(response.status, 200, `${endpoint} must not return protected data to an anonymous caller`);
      assert.ok(
        [401, 403, 302, 303, 307, 308].includes(response.status),
        `${endpoint} returned unexpected status ${response.status}`,
      );
    });
  }
});

test('anonymous PDF GET and HEAD requests cannot retrieve document bytes', {
  skip: !baseUrl || !documentId ? 'Set ACROR_TEST_BASE_URL and ACROR_TEST_DOCUMENT_ID.' : false,
}, async (t) => {
  const endpoint = new URL(`/api/documents/${encodeURIComponent(documentId)}/file`, baseUrl);

  for (const method of ['GET', 'HEAD']) {
    await t.test(method, async () => {
      const response = await fetch(endpoint, {
        method,
        redirect: 'manual',
        headers: method === 'GET' ? { range: 'bytes=0-31' } : {},
      });
      assert.notEqual(response.status, 200, 'Anonymous requests must not receive a full PDF');
      assert.notEqual(response.status, 206, 'Anonymous requests must not receive partial PDF bytes');
      assert.ok(
        [401, 403, 404, 302, 303, 307, 308].includes(response.status),
        `Unexpected protected-file response: ${response.status}`,
      );
      await response.body?.cancel();
    });
  }
});
