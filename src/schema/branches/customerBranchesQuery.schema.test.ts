import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BranchError } from '../../modules/branches/errors';
import { validateWithDomain } from '../../middleware/validation/joiDomainError';
import { listCustomerBranchesQuerySchema } from './branches.schema';

function parseQuery(query: Record<string, unknown>) {
  return validateWithDomain('branch', listCustomerBranchesQuerySchema, query);
}

describe('listCustomerBranchesQuerySchema', () => {
  it('accepts empty query', () => {
    const value = parseQuery({});
    assert.equal(value.latitude, undefined);
    assert.equal(value.longitude, undefined);
  });

  it('accepts valid latitude and longitude together', () => {
    const value = parseQuery({ latitude: '24.7136', longitude: '46.6753' });
    assert.equal(value.latitude, 24.7136);
    assert.equal(value.longitude, 46.6753);
  });

  it('rejects latitude only', () => {
    assert.throws(
      () => parseQuery({ latitude: 24.7 }),
      (error: unknown) => {
        assert.ok(error instanceof BranchError);
        assert.equal(error.statusCode, 400);
        assert.match(error.message, /together/i);
        return true;
      },
    );
  });

  it('rejects longitude only', () => {
    assert.throws(() => parseQuery({ longitude: 46.6 }), BranchError);
  });

  it('rejects latitude out of range', () => {
    assert.throws(() => parseQuery({ latitude: 91, longitude: 0 }), BranchError);
    assert.throws(() => parseQuery({ latitude: -91, longitude: 0 }), BranchError);
  });

  it('rejects longitude out of range', () => {
    assert.throws(() => parseQuery({ latitude: 0, longitude: 181 }), BranchError);
    assert.throws(() => parseQuery({ latitude: 0, longitude: -181 }), BranchError);
  });
});
