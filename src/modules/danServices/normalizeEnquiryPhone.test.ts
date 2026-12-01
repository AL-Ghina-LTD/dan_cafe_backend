import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  normalizeSaudiMobileToE164,
  replaceArabicIndicDigits,
} from './normalizeEnquiryPhone';

describe('normalizeEnquiryPhone', () => {
  it('normalizes common Saudi mobile forms to +9665XXXXXXXX', () => {
    assert.equal(normalizeSaudiMobileToE164('+966512345678'), '+966512345678');
    assert.equal(normalizeSaudiMobileToE164('0512345678'), '+966512345678');
    assert.equal(normalizeSaudiMobileToE164('512345678'), '+966512345678');
    assert.equal(normalizeSaudiMobileToE164('966512345678'), '+966512345678');
    assert.equal(normalizeSaudiMobileToE164('00966512345678'), '+966512345678');
  });

  it('accepts Arabic-Indic digits', () => {
    assert.equal(replaceArabicIndicDigits('٠٥١٢٣٤٥٦٧٨'), '0512345678');
    assert.equal(normalizeSaudiMobileToE164('٠٥١٢٣٤٥٦٧٨'), '+966512345678');
  });

  it('rejects landline-style numbers', () => {
    assert.equal(normalizeSaudiMobileToE164('+966112755554'), null);
  });
});
