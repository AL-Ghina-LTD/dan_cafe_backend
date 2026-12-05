import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readDanServiceEnquiryIdempotencyKey } from './enquiryIdempotency';
import { DanServicesError } from './errors';

describe('danServices enquiry idempotency header', () => {
  it('allows absent header', () => {
    assert.equal(readDanServiceEnquiryIdempotencyKey(undefined), null);
  });

  it('rejects empty header', () => {
    assert.throws(
      () => readDanServiceEnquiryIdempotencyKey('   '),
      (error: unknown) => error instanceof DanServicesError,
    );
  });

  it('returns trimmed key', () => {
    assert.equal(readDanServiceEnquiryIdempotencyKey('  abc-1  '), 'abc-1');
  });
});