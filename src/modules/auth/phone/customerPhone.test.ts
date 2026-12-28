import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { AuthConfigurationError } from '../otp/config';
import { normalizeCustomerPhone, normalizeDeveloperPhone } from './customerPhone';

describe('normalizeCustomerPhone', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup, OTP_ALLOWED_COUNTRIES: 'SA, pk' };
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('never lets a Pakistani number receive SMS, only a developer lookup', () => {
    for (const countries of ['SA,PK', 'PK', 'SA', '']) {
      process.env.OTP_ALLOWED_COUNTRIES = countries;
      for (const raw of ['+923001234567', '923001234567', '00923001234567', '+92 300 1234567']) {
        assert.equal(normalizeCustomerPhone(raw, 'SA'), null, raw);
        assert.equal(normalizeDeveloperPhone(raw), '+923001234567', raw);
      }
    }
  });

  it('accepts only Saudi and Pakistani mobiles as developer numbers', () => {
    assert.equal(normalizeDeveloperPhone('0501234567'), '+966501234567');
    for (const raw of ['+14155552671', '+971501234567', '+92300', '']) {
      assert.equal(normalizeDeveloperPhone(raw), null, raw);
    }
  });

  it('normalizes Saudi numbers', () => {
    for (const raw of ['+966501234567', '966501234567', '0501234567', '501234567']) {
      assert.equal(normalizeCustomerPhone(raw, 'SA'), '+966501234567', raw);
    }
  });

  it('rejects countries outside the list', () => {
    assert.equal(normalizeCustomerPhone('+14155552671', 'SA'), null);
    process.env.OTP_ALLOWED_COUNTRIES = 'SA';
    assert.equal(normalizeCustomerPhone('+923001234567', 'SA'), null);
    assert.equal(normalizeCustomerPhone('+966501234567', 'SA'), '+966501234567');
  });

  it('adds no country restriction when the list is unset', () => {
    delete process.env.OTP_ALLOWED_COUNTRIES;
    assert.equal(normalizeCustomerPhone('+14155552671', 'SA'), '+14155552671');
    // Without a list, bare international digits stay ambiguous and are rejected.
    assert.equal(normalizeCustomerPhone('14155552671', 'SA'), null);
  });

  it('rejects malformed numbers', () => {
    for (const raw of ['not-a-phone', '+92300', '']) {
      assert.equal(normalizeCustomerPhone(raw, 'SA'), null, raw);
    }
  });

  it('fails closed on an invalid country list', () => {
    process.env.OTP_ALLOWED_COUNTRIES = 'SA,PAK';
    assert.throws(() => normalizeCustomerPhone('+966501234567', 'SA'), AuthConfigurationError);
  });
});
