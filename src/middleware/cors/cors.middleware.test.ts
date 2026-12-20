import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { createCorsOptions } from './cors.middleware';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('createCorsOptions', () => {
  it('uses explicit origins when CORS_ALLOWED_ORIGINS is set in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:5173,https://app.example.com';

    const options = createCorsOptions();
    assert.deepEqual(options.origin, [
      'https://dane-cafe.web.app',
      'https://erp.dancafe.cloud',
      'http://localhost:5173',
      'https://app.example.com',
    ]);
  });

  it('allows LAN and ngrok ERP origins in development when CORS_ALLOWED_ORIGINS is set', () => {
    process.env.NODE_ENV = 'development';
    process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:5173';

    const options = createCorsOptions();
    assert.equal(typeof options.origin, 'function');

    const originFn = options.origin as (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => void;

    originFn('http://192.168.1.8:5173', (_err, allowed) => {
      assert.equal(allowed, true);
    });
    originFn('https://9cde-39-60-217-201.ngrok-free.app', (_err, allowed) => {
      assert.equal(allowed, true);
    });
  });

  it('allows localhost origins in development when unset', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.CORS_ALLOWED_ORIGINS;

    const options = createCorsOptions();
    assert.equal(typeof options.origin, 'function');

    const originFn = options.origin as (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => void;

    originFn('http://localhost:5173', (_err, allowed) => {
      assert.equal(allowed, true);
    });
  });

  it('allows built-in ERP origins in production when unset', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.CORS_ALLOWED_ORIGINS;

    const options = createCorsOptions();
    assert.deepEqual(options.origin, [
      'https://dane-cafe.web.app',
      'https://erp.dancafe.cloud',
      'http://localhost:5173',
    ]);
  });
});
