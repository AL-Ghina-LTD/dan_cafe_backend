import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it, after } from 'node:test';

import express from 'express';

import { mountSwaggerUi } from './swaggerUi';

function startTestApp(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  mountSwaggerUi(app);
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind test server'));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((res, rej) => {
            server.close((err) => (err ? rej(err) : res()));
          }),
      });
    });
  });
}

describe('Swagger UI multi-definition', () => {
  it('swagger-ui-init.js includes Customer and ERP definition URLs and explorer mode', async () => {
    const { baseUrl, close } = await startTestApp();
    try {
      const res = await fetch(`${baseUrl}/api-docs/swagger-ui-init.js`);
      assert.equal(res.status, 200);
      const body = await res.text();
      assert.match(body, /\/api-docs\/customer\.json/);
      assert.match(body, /\/api-docs\/erp\.json/);
      assert.match(body, /Customer/);
      assert.match(body, /ERP/);
      assert.doesNotMatch(body, /\/api-docs\/super-admin\.json/);
      assert.doesNotMatch(body, /Super Admin/);
      assert.doesNotMatch(body, /\.topbar \.download-url-wrapper \{ display: none \}/);
    } finally {
      await close();
    }
  });

  it('/api-docs.json still returns Customer OpenAPI', async () => {
    const { baseUrl, close } = await startTestApp();
    try {
      const res = await fetch(`${baseUrl}/api-docs.json`);
      assert.equal(res.status, 200);
      const doc = (await res.json()) as { info?: { title?: string } };
      assert.match(doc.info?.title ?? '', /Customer/i);
    } finally {
      await close();
    }
  });

  it('ERP spec defaults Try it out to the current host', async () => {
    const { baseUrl, close } = await startTestApp();
    try {
      const res = await fetch(`${baseUrl}/api-docs/erp.json`);
      assert.equal(res.status, 200);
      const doc = (await res.json()) as {
        servers?: Array<{ url?: string; description?: string }>;
      };
      assert.equal(doc.servers?.[0]?.url, '/');
    } finally {
      await close();
    }
  });
});
