import {
  CustomerDeviceLocale,
  CustomerDevicePlatform,
} from '@prisma/client-organization';

import { DeviceTokenError } from './errors';

const FCM_TOKEN_MIN_LENGTH = 32;
const FCM_TOKEN_MAX_LENGTH = 512;
const INSTALLATION_ID_MIN = 8;
const INSTALLATION_ID_MAX = 128;
const INSTALLATION_ID_RE = /^[A-Za-z0-9._:-]+$/;

export type ParsedDevicePlatform = (typeof CustomerDevicePlatform)[keyof typeof CustomerDevicePlatform];
export type ParsedDeviceLocale = (typeof CustomerDeviceLocale)[keyof typeof CustomerDeviceLocale];

export type RegisterDeviceTokenInput = {
  fcmToken: string;
  installationId: string;
  platform: ParsedDevicePlatform;
  appVersion: string | null;
  locale: ParsedDeviceLocale;
};

export function parseFcmToken(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new DeviceTokenError('DEVICE_TOKEN_VALIDATION_ERROR', 400, 'fcmToken is required');
  }
  const token = raw.trim();
  if (token.length < FCM_TOKEN_MIN_LENGTH || token.length > FCM_TOKEN_MAX_LENGTH) {
    throw new DeviceTokenError(
      'DEVICE_TOKEN_VALIDATION_ERROR',
      400,
      'fcmToken length is invalid',
    );
  }
  return token;
}

export function parseInstallationId(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new DeviceTokenError('DEVICE_TOKEN_VALIDATION_ERROR', 400, 'installationId is required');
  }
  const id = raw.trim();
  if (id.length < INSTALLATION_ID_MIN || id.length > INSTALLATION_ID_MAX) {
    throw new DeviceTokenError(
      'DEVICE_TOKEN_VALIDATION_ERROR',
      400,
      'installationId length is invalid',
    );
  }
  if (!INSTALLATION_ID_RE.test(id)) {
    throw new DeviceTokenError(
      'DEVICE_TOKEN_VALIDATION_ERROR',
      400,
      'installationId format is invalid',
    );
  }
  return id;
}

export function parseDevicePlatform(raw: unknown): ParsedDevicePlatform {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new DeviceTokenError('DEVICE_TOKEN_VALIDATION_ERROR', 400, 'platform is required');
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'android') {
    return CustomerDevicePlatform.ANDROID;
  }
  if (normalized === 'ios') {
    return CustomerDevicePlatform.IOS;
  }
  throw new DeviceTokenError(
    'DEVICE_TOKEN_VALIDATION_ERROR',
    400,
    'platform must be android or ios',
  );
}

export function parseDeviceLocale(raw: unknown): ParsedDeviceLocale {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new DeviceTokenError('DEVICE_TOKEN_VALIDATION_ERROR', 400, 'locale is required');
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'en') {
    return CustomerDeviceLocale.EN;
  }
  if (normalized === 'ar') {
    return CustomerDeviceLocale.AR;
  }
  throw new DeviceTokenError('DEVICE_TOKEN_VALIDATION_ERROR', 400, 'locale must be en or ar');
}

export function parseOptionalAppVersion(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new DeviceTokenError('DEVICE_TOKEN_VALIDATION_ERROR', 400, 'appVersion must be a string');
  }
  const version = raw.trim();
  if (!version) {
    return null;
  }
  if (version.length > 64) {
    throw new DeviceTokenError(
      'DEVICE_TOKEN_VALIDATION_ERROR',
      400,
      'appVersion must be at most 64 characters',
    );
  }
  return version;
}

/** Log-safe fingerprint — never log full FCM tokens. */
export function fcmTokenFingerprint(token: string): string {
  if (token.length <= 12) {
    return 'fcm:[redacted]';
  }
  return `fcm:${token.slice(0, 6)}…${token.slice(-4)}`;
}
