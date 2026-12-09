import type { ValidationError as JoiValidationError, ValidationErrorItem } from 'joi';

import { BusinessConfigError, type BusinessConfigErrorCode } from '../../modules/businessConfig/errors';
import { GeofenceConfigError } from '../../modules/geofence/errors';
import { AuthError, type AuthErrorCode } from '../../modules/auth/errors';
import { BranchError, type BranchErrorCode } from '../../modules/branches/errors';
import { LoyaltyError, type LoyaltyErrorCode } from '../../modules/loyalty/errors';
import { DeviceTokenError, type DeviceTokenErrorCode } from '../../modules/deviceTokens/errors';
import { NotificationError, type NotificationErrorCode } from '../../modules/notifications/errors';
import { MembershipError, type MembershipErrorCode } from '../../modules/membership/errors';
import { MenuError, type MenuErrorCode } from '../../modules/menu/errors';
import { OrderError, type OrderErrorCode } from '../../modules/orders/errors';
import { StockError, type StockErrorCode } from '../../modules/stock/errors';
import { DanServicesError, type DanServicesErrorCode } from '../../modules/danServices/errors';
import { FavouriteError, type FavouriteErrorCode } from '../../modules/favourites/errors';
import { StaffError, type StaffErrorCode } from '../../modules/staff/errors';

export type ValidationDomain =
  | 'auth'
  | 'branch'
  | 'businessConfig'
  | 'geofenceConfig'
  | 'menu'
  | 'membership'
  | 'deviceTokens'
  | 'notificationPreferences'
  | 'loyalty'
  | 'orders'
  | 'staff'
  | 'stock'
  | 'danServices'
  | 'favourites';

function messageFromDetail(detail: ValidationErrorItem): string {
  if (detail.type === 'object.min' && detail.context?.limit === 1) {
    return 'At least one field must be provided';
  }
  return detail.message.replace(/"/g, '');
}

export function throwFromJoiError(
  domain: ValidationDomain,
  error: JoiValidationError,
  defaultCode?: string,
): never {
  const detail = error.details[0];
  if (!detail) {
    throwGeneric(domain, defaultCode ?? 'VALIDATION_ERROR', 'Validation failed');
  }

  const contextMessage =
    typeof detail.context?.message === 'string' ? detail.context.message : undefined;
  const message = contextMessage ?? messageFromDetail(detail);
  const pathKey = detail.path.join('.');
  const type = detail.type;

  if (domain === 'branch') {
    if (
      type === 'openingHours.invalid' ||
      pathKey.includes('openTime') ||
      pathKey.includes('closeTime') ||
      detail.context?.branchCode === 'BRANCH_INVALID_OPENING_HOURS'
    ) {
      throw new BranchError('BRANCH_INVALID_OPENING_HOURS', 400, message);
    }
    throw new BranchError(
      ((detail.context?.branchCode as BranchErrorCode | undefined) ??
        (defaultCode as BranchErrorCode | undefined) ??
        'VALIDATION_ERROR') as BranchErrorCode,
      400,
      message,
    );
  }

  if (domain === 'menu') {
    throw new MenuError(
      ((detail.context?.menuCode as MenuErrorCode | undefined) ??
        (defaultCode as MenuErrorCode | undefined) ??
        'VALIDATION_ERROR') as MenuErrorCode,
      400,
      message,
    );
  }

  if (domain === 'staff') {
    throw new StaffError(
      ((detail.context?.staffCode as StaffErrorCode | undefined) ??
        (defaultCode as StaffErrorCode | undefined) ??
        'VALIDATION_ERROR') as StaffErrorCode,
      400,
      message,
    );
  }

  if (domain === 'businessConfig') {
    throw new BusinessConfigError(
      ((detail.context?.businessConfigCode as BusinessConfigErrorCode | undefined) ??
        (defaultCode as BusinessConfigErrorCode | undefined) ??
        'BUSINESS_CONFIG_VALIDATION_ERROR') as BusinessConfigErrorCode,
      400,
      message,
    );
  }

  if (domain === 'geofenceConfig') {
    throw new GeofenceConfigError(
      'GEOFENCE_CONFIG_VALIDATION_ERROR',
      400,
      message,
    );
  }

  if (domain === 'membership') {
    throw new MembershipError(
      ((detail.context?.membershipCode as MembershipErrorCode | undefined) ??
        (defaultCode as MembershipErrorCode | undefined) ??
        'MEMBERSHIP_VALIDATION_ERROR') as MembershipErrorCode,
      400,
      message,
    );
  }

  if (domain === 'deviceTokens') {
    throw new DeviceTokenError(
      ((detail.context?.deviceTokenCode as DeviceTokenErrorCode | undefined) ??
        (defaultCode as DeviceTokenErrorCode | undefined) ??
        'DEVICE_TOKEN_VALIDATION_ERROR') as DeviceTokenErrorCode,
      400,
      message,
    );
  }

  if (domain === 'notificationPreferences') {
    throw new NotificationError(
      ((detail.context?.notificationCode as NotificationErrorCode | undefined) ??
        (defaultCode as NotificationErrorCode | undefined) ??
        'NOTIFICATION_VALIDATION_ERROR') as NotificationErrorCode,
      400,
      message,
    );
  }

  if (domain === 'loyalty') {
    throw new LoyaltyError(
      ((detail.context?.loyaltyCode as LoyaltyErrorCode | undefined) ??
        (defaultCode as LoyaltyErrorCode | undefined) ??
        'LOYALTY_VALIDATION_ERROR') as LoyaltyErrorCode,
      400,
      message,
    );
  }

  if (domain === 'orders') {
    throw new OrderError(
      ((detail.context?.orderCode as OrderErrorCode | undefined) ??
        (defaultCode as OrderErrorCode | undefined) ??
        'ORDER_VALIDATION_ERROR') as OrderErrorCode,
      400,
      message,
    );
  }

  if (domain === 'stock') {
    throw new StockError(
      ((detail.context?.stockCode as StockErrorCode | undefined) ??
        (defaultCode as StockErrorCode | undefined) ??
        'STOCK_VALIDATION_ERROR') as StockErrorCode,
      400,
      message,
    );
  }

  if (domain === 'danServices') {
    const fields = pathKey ? { [pathKey]: message } : undefined;
    throw new DanServicesError(
      ((detail.context?.danServicesCode as DanServicesErrorCode | undefined) ??
        (defaultCode as DanServicesErrorCode | undefined) ??
        'VALIDATION_ERROR') as DanServicesErrorCode,
      400,
      message,
      fields,
    );
  }

  if (domain === 'favourites') {
    throw new FavouriteError(
      ((detail.context?.favouriteCode as FavouriteErrorCode | undefined) ??
        (defaultCode as FavouriteErrorCode | undefined) ??
        'VALIDATION_ERROR') as FavouriteErrorCode,
      400,
      message,
    );
  }

  throw new AuthError(
    ((detail.context?.authCode as AuthErrorCode | undefined) ??
      (defaultCode as AuthErrorCode | undefined) ??
      'VALIDATION_ERROR') as AuthErrorCode,
    400,
    message,
  );
}

function throwGeneric(domain: ValidationDomain, code: string, message: string): never {
  if (domain === 'branch') {
    throw new BranchError(code as BranchErrorCode, 400, message);
  }
  if (domain === 'menu') {
    throw new MenuError(code as MenuErrorCode, 400, message);
  }
  if (domain === 'staff') {
    throw new StaffError(code as StaffErrorCode, 400, message);
  }
  if (domain === 'orders') {
    throw new OrderError(code as OrderErrorCode, 400, message);
  }
  if (domain === 'businessConfig') {
    throw new BusinessConfigError(code as BusinessConfigErrorCode, 400, message);
  }
  if (domain === 'geofenceConfig') {
    throw new GeofenceConfigError(
      code || 'GEOFENCE_CONFIG_VALIDATION_ERROR',
      400,
      message,
    );
  }
  if (domain === 'membership') {
    throw new MembershipError(code as MembershipErrorCode, 400, message);
  }
  if (domain === 'deviceTokens') {
    throw new DeviceTokenError(code as DeviceTokenErrorCode, 400, message);
  }
  if (domain === 'notificationPreferences') {
    throw new NotificationError(
      (code as NotificationErrorCode) ?? 'NOTIFICATION_VALIDATION_ERROR',
      400,
      message,
    );
  }
  if (domain === 'loyalty') {
    throw new LoyaltyError(code as LoyaltyErrorCode, 400, message);
  }
  if (domain === 'stock') {
    throw new StockError(code as StockErrorCode, 400, message);
  }
  if (domain === 'danServices') {
    throw new DanServicesError(code as DanServicesErrorCode, 400, message);
  }
  if (domain === 'favourites') {
    throw new FavouriteError(code as FavouriteErrorCode, 400, message);
  }
  throw new AuthError(code as AuthErrorCode, 400, message);
}

export function validateWithDomain<T>(
  domain: ValidationDomain,
  schema: { validate: (value: unknown, options?: object) => { error?: JoiValidationError; value: T } },
  value: unknown,
  options?: { defaultCode?: string },
): T {
  const result = schema.validate(value, {
    abortEarly: true,
    stripUnknown: false,
    convert: true,
  });
  if (result.error) {
    throwFromJoiError(domain, result.error, options?.defaultCode);
  }
  return result.value;
}
