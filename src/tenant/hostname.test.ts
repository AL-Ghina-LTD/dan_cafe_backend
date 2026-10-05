import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getTrustedRequestHostname, normalizeHostname } from './hostname';

describe('hostname normalization', () => {
  it('normalizes case and strips port', () => {
    assert.equal(normalizeHostname('API.Dan-Cafe.Local:443'), 'api.dan-cafe.local');
  });

  it('returns null for invalid hostnames', () => {
    assert.equal(normalizeHostname('not a host!'), null);
  });

  it('reads trusted hostname from Host header', () => {
    assert.equal(getTrustedRequestHostname('Api.Dan-Cafe.Local:3001'), 'api.dan-cafe.local');
  });
});
