import type { Response } from 'express';

import { AuthError } from '../../modules/auth/errors';
import { AuthConfigurationError } from '../../modules/auth/otp/config';
import { BusinessConfigError } from '../../modules/businessConfig/errors';
import { GeofenceConfigError } from '../../modules/geofence/errors';
import { BranchError } from '../../modules/branches/errors';
import { CupRewardError } from '../../modules/cupRewards/errors';
import { LoyaltyError } from '../../modules/loyalty/errors';
import { DeviceTokenError } from '../../modules/deviceTokens/errors';
import { NotificationError } from '../../modules/notifications/errors';
import { MembershipError } from '../../modules/membership/errors';
import { MenuError } from '../../modules/menu/errors';
import { OrderError } from '../../modules/orders/errors';
import { StockError } from '../../modules/stock/errors';
import { DanServicesError } from '../../modules/danServices/errors';
import { FavouriteError } from '../../modules/favourites/errors';
import { StaffError } from '../../modules/staff/errors';
import { TenantResolutionError } from '../../tenant/errors';

type DomainError =
  | AuthError
  | BranchError
  | BusinessConfigError
  | GeofenceConfigError
  | MenuError
  | DeviceTokenError
  | NotificationError
  | MembershipError
  | LoyaltyError
  | CupRewardError
  | OrderError
  | StockError
  | StaffError
  | DanServicesError
  | FavouriteError
  | TenantResolutionError;

const DOMAIN_ERRORS: Array<new (...args: never[]) => DomainError> = [
  AuthError,
  BranchError,
  BusinessConfigError,
  GeofenceConfigError,
  MenuError,
  DeviceTokenError,
  NotificationError,
  MembershipError,
  LoyaltyError,
  CupRewardError,
  OrderError,
  StockError,
  StaffError,
  DanServicesError,
  FavouriteError,
  TenantResolutionError,
];

export function isDomainError(error: unknown): error is DomainError {
  return DOMAIN_ERRORS.some((Ctor) => error instanceof Ctor);
}

export function sendControllerError(error: unknown, res: Response, context: string): void {
  if (error instanceof AuthConfigurationError) {
    res.status(500).json({
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'Authentication is not configured correctly',
    });
    return;
  }
  if (error instanceof AuthError) {
    const body: Record<string, unknown> = {
      success: false,
      error: error.code,
      message: error.message,
    };
    if (error.retryAfter !== undefined) {
      body.retryAfter = error.retryAfter;
    }
    res.status(error.statusCode).json(body);
    return;
  }
  if (error instanceof DanServicesError) {
    const body: Record<string, unknown> = {
      success: false,
      error: error.code,
      message: error.message,
    };
    if (error.fields) {
      body.fields = error.fields;
    }
    res.status(error.statusCode).json(body);
    return;
  }
  if (isDomainError(error)) {
    res.status(error.statusCode).json({
      success: false,
      error: error.code,
      message: error.message,
    });
    return;
  }
  console.error(`${context} failed:`, error);
  res.status(500).json({
    success: false,
    error: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  });
}
