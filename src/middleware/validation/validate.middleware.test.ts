import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { NextFunction, Request, Response } from 'express';

import { createBranchBodySchema } from '../../schema/branches/branches.schema';
import { validateRequest } from './validate.middleware';

function mockRes(): Response & { statusCode?: number; body?: unknown } {
  const res = {
    statusCode: undefined as number | undefined,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as Response & { statusCode?: number; body?: unknown };
}

describe('validateRequest middleware', () => {
  it('rejects invalid branch body with domain error shape', () => {
    const middleware = validateRequest('branch', { body: createBranchBodySchema });
    const req = { body: {} } as Request;
    const res = mockRes();
    let nextCalled = false;
    const next: NextFunction = () => {
      nextCalled = true;
    };

    middleware(req, res, next);

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, {
      success: false,
      error: 'VALIDATION_ERROR',
      message: 'code is required',
    });
  });

  it('validates query params', () => {
    const { categoryListQuerySchema } = require('../../schema/menu/category.schema');
    const middleware = validateRequest('menu', { query: categoryListQuerySchema });
    const req = { query: { isActive: 'true' } } as unknown as Request;
    const res = mockRes();
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  });
});
