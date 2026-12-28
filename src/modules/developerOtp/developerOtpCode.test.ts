import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { hashOtpCode } from '../auth/otp/hash';
import { isDeveloperOtpAvailable } from './config';
import { hashDeveloperOtp, isWeakDeveloperOtp, verifyDeveloperOtp } from './developerOtpCode';

describe('Developer OTP code', () => {
  const envBackup = { ...process.env };
  beforeEach(() => {
    process.env = { ...envBackup, OTP_PEPPER: 'test-pepper-min-16-chars!!' };
  });
  afterEach(() => {
    process.env = envBackup;
  });

  it('is stored as a hash tied to its entry', () => {
    const hash = hashDeveloperOtp('entry-a', '482913');
    assert.ok(!hash.includes('482913'));
    assert.notEqual(hash, hashDeveloperOtp('entry-b', '482913'));
    assert.notEqual(hash, hashOtpCode('482913'));
    assert.equal(verifyDeveloperOtp('entry-a', '482913', hash), true);
    assert.equal(verifyDeveloperOtp('entry-a', '482914', hash), false);
    assert.equal(verifyDeveloperOtp('entry-b', '482913', hash), false);
  });

  it('rejects codes that are easy to guess', () => {
    for (const otp of ['000000', '111111', '121212', '123123', '123456', '654321', '789012', '234567']) {
      assert.equal(isWeakDeveloperOtp(otp, '+966501234567'), true, otp);
    }
    for (const otp of ['482913', '907215', '112233', '100200']) {
      assert.equal(isWeakDeveloperOtp(otp, '+966501234567'), false, otp);
    }
    assert.equal(isWeakDeveloperOtp('918273', '+923009918273'), true);
  });

  it('needs an explicit server flag in every environment', () => {
    for (const nodeEnv of ['development', 'production']) {
      process.env.NODE_ENV = nodeEnv;
      for (const [value, expected] of [['true', true], [' TRUE ', true], ['false', false], ['1', false], ['', false]] as const) {
        process.env.DEVELOPER_OTP_ENABLED = value;
        assert.equal(isDeveloperOtpAvailable(), expected, `${nodeEnv} ${value}`);
      }
      delete process.env.DEVELOPER_OTP_ENABLED;
      assert.equal(isDeveloperOtpAvailable(), false);
    }
  });
});
