import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { isOtpDevResponseEnabled } from '../otp/config';
import { NoopSmsProvider } from './noopSmsProvider';
import { ProductionSmsProviderGate } from './productionSmsProviderGate';
import {
  getTaqnyatOtpTemplates,
  getTaqnyatSender,
  isTaqnyatTemplateSendingEnabled,
  TAQNYAT_TOKEN_ENV,
} from './smsConfig';
import { getSmsProviderForOtpRequest, isSmsDeliveryConfigured } from './smsProviderFactory';
import { TaqnyatSmsProvider } from './taqnyatSmsProvider';

describe('getSmsProviderForOtpRequest', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    process.env.NODE_ENV = 'development';
    process.env.OTP_DEV_MODE = 'true';
    process.env[TAQNYAT_TOKEN_ENV] = 'fake-token';
    delete process.env.SMS_PROVIDER;
    delete process.env.TAQNYAT_SENDER;
    delete process.env.TAQNYAT_USE_TEMPLATES;
    delete process.env.TAQNYAT_OTP_TEMPLATE_AR;
    delete process.env.TAQNYAT_OTP_TEMPLATE_EN;
    delete process.env.TAQNYAT_OTP_TEMPLATE_VARIABLE;
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('keeps dev OTP mode when no provider is selected', () => {
    for (const value of ['', 'none']) {
      process.env.SMS_PROVIDER = value;
      assert.equal(isOtpDevResponseEnabled(), true);
      assert.ok(getSmsProviderForOtpRequest() instanceof NoopSmsProvider);
    }
  });

  it('uses Taqnyat and disables devOtp when selected', () => {
    process.env.SMS_PROVIDER = 'Taqnyat';
    assert.equal(TAQNYAT_TOKEN_ENV, 'dan_cafe_otp_Service_token');
    assert.equal(isOtpDevResponseEnabled(), false);
    assert.equal(isSmsDeliveryConfigured(), true);
    assert.ok(getSmsProviderForOtpRequest() instanceof TaqnyatSmsProvider);
  });

  it('fails closed when the token is missing or the provider is unknown', () => {
    process.env.SMS_PROVIDER = 'taqnyat';
    process.env[TAQNYAT_TOKEN_ENV] = ' ';
    assert.equal(isSmsDeliveryConfigured(), false);
    assert.ok(getSmsProviderForOtpRequest() instanceof ProductionSmsProviderGate);

    process.env[TAQNYAT_TOKEN_ENV] = 'fake-token';
    process.env.SMS_PROVIDER = 'taqnyatt';
    assert.equal(isOtpDevResponseEnabled(), false);
    assert.equal(isSmsDeliveryConfigured(), false);
    assert.ok(getSmsProviderForOtpRequest() instanceof ProductionSmsProviderGate);
  });

  it('keeps template sending off unless explicitly enabled', () => {
    process.env.TAQNYAT_OTP_TEMPLATE_AR = 'DAN_CAFE_OTP_AR';
    for (const value of ['', 'false', '1', 'yes']) {
      process.env.TAQNYAT_USE_TEMPLATES = value;
      assert.equal(isTaqnyatTemplateSendingEnabled(), false);
    }
  });

  it('fails closed when template sending is enabled but incomplete', () => {
    process.env.SMS_PROVIDER = 'taqnyat';
    process.env.TAQNYAT_USE_TEMPLATES = 'true';
    process.env.TAQNYAT_OTP_TEMPLATE_AR = 'DAN_CAFE_OTP_AR';
    process.env.TAQNYAT_OTP_TEMPLATE_EN = 'DAN_CAFE_OTP_EN';
    assert.equal(isSmsDeliveryConfigured(), false);
    assert.ok(getSmsProviderForOtpRequest() instanceof ProductionSmsProviderGate);

    process.env.TAQNYAT_OTP_TEMPLATE_VARIABLE = 'code';
    assert.equal(isSmsDeliveryConfigured(), true);
    assert.ok(getSmsProviderForOtpRequest() instanceof TaqnyatSmsProvider);
    assert.deepEqual(getTaqnyatOtpTemplates(), {
      names: { ar: 'DAN_CAFE_OTP_AR', en: 'DAN_CAFE_OTP_EN' },
      variable: 'code',
    });
  });

  it('defaults the sender name and allows an override', () => {
    assert.equal(getTaqnyatSender(), 'DAN CAFE-AD');
    process.env.TAQNYAT_SENDER = 'DAN CAFE';
    assert.equal(getTaqnyatSender(), 'DAN CAFE');
  });
});
