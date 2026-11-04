import Joi from 'joi';
import { BranchStatus } from '@prisma/client-organization';

import { BranchError } from '../../modules/branches/errors';
import { validateWithDomain } from '../../middleware/validation/joiDomainError';
import type { ParsedOpeningHour } from './openingHours.schema';
import { openingHoursBodySchema } from './openingHours.schema';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function coordinateSchema(field: string, min: number, max: number) {
  return Joi.alternatives()
    .try(Joi.number(), Joi.string().trim())
    .required()
    .custom((value, helpers) => {
      let num: number;
      if (typeof value === 'number') {
        num = value;
      } else if (typeof value === 'string' && value.length > 0) {
        num = Number(value);
      } else {
        return helpers.error('any.invalid', { message: `${field} is required` });
      }
      if (!Number.isFinite(num) || num < min || num > max) {
        return helpers.error('any.invalid', { message: `${field} is out of valid range` });
      }
      return num.toFixed(7);
    })
    .messages({ 'any.required': `${field} is required` });
}

function optionalTrimmedString(maxLen: number) {
  return Joi.string()
    .trim()
    .max(maxLen)
    .allow('')
    .empty('')
    .default(null)
    .custom((value) => (value === '' ? null : value));
}

function optionalEmail() {
  return Joi.string()
    .trim()
    .max(255)
    .allow('', null)
    .empty('')
    .default(null)
    .custom((value, helpers) => {
      if (value === null || value === '') {
        return null;
      }
      if (!EMAIL_RE.test(value)) {
        return helpers.error('any.invalid', {
          message: 'email must be a valid email address',
        });
      }
      return value;
    });
}

const requiredString = (field: string, maxLen: number) =>
  Joi.string()
    .trim()
    .min(1)
    .max(maxLen)
    .required()
    .messages({
      'any.required': `${field} is required`,
      'string.empty': `${field} is required`,
      'string.max': `${field} is too long`,
    });

export type CreateBranchPayload = {
  code: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  phone: string | null;
  email: string | null;
  addressEn: string;
  addressAr: string;
  cityEn: string;
  cityAr: string;
  latitude: string;
  longitude: string;
  timezone: string;
  status: BranchStatus;
  isPickupEnabled: boolean;
  cupRewardsEnabled?: boolean;
  sortOrder: number;
  openingHours: ParsedOpeningHour[];
};

export const createBranchBodySchema = Joi.object<CreateBranchPayload>({
  code: requiredString('code', 32),
  nameEn: requiredString('nameEn', 255),
  nameAr: requiredString('nameAr', 255),
  descriptionEn: optionalTrimmedString(65535),
  descriptionAr: optionalTrimmedString(65535),
  phone: optionalTrimmedString(32),
  email: optionalEmail(),
  addressEn: requiredString('addressEn', 65535),
  addressAr: requiredString('addressAr', 65535),
  cityEn: requiredString('cityEn', 128),
  cityAr: requiredString('cityAr', 128),
  latitude: coordinateSchema('latitude', -90, 90),
  longitude: coordinateSchema('longitude', -180, 180),
  timezone: requiredString('timezone', 64),
  status: Joi.string()
    .valid('ACTIVE', 'INACTIVE')
    .default('ACTIVE')
    .messages({ 'any.only': 'status must be ACTIVE or INACTIVE' }),
  isPickupEnabled: Joi.boolean().default(true).messages({
    'boolean.base': 'isPickupEnabled must be a boolean',
  }),
  cupRewardsEnabled: Joi.boolean().default(false).messages({
    'boolean.base': 'cupRewardsEnabled must be a boolean',
  }),
  sortOrder: Joi.number().integer().default(0).messages({
    'number.base': 'sortOrder must be an integer',
    'number.integer': 'sortOrder must be an integer',
  }),
  openingHours: openingHoursBodySchema,
});

export type UpdateBranchPayload = Partial<
  Omit<CreateBranchPayload, 'openingHours' | 'status'>
> & {
  openingHours?: ParsedOpeningHour[];
};

export const updateBranchBodySchema = Joi.object<UpdateBranchPayload>({
  code: requiredString('code', 32).optional(),
  nameEn: requiredString('nameEn', 255).optional(),
  nameAr: requiredString('nameAr', 255).optional(),
  descriptionEn: optionalTrimmedString(65535).optional(),
  descriptionAr: optionalTrimmedString(65535).optional(),
  phone: optionalTrimmedString(32).optional(),
  email: optionalEmail().optional(),
  addressEn: requiredString('addressEn', 65535).optional(),
  addressAr: requiredString('addressAr', 65535).optional(),
  cityEn: requiredString('cityEn', 128).optional(),
  cityAr: requiredString('cityAr', 128).optional(),
  latitude: coordinateSchema('latitude', -90, 90).optional(),
  longitude: coordinateSchema('longitude', -180, 180).optional(),
  timezone: requiredString('timezone', 64).optional(),
  isPickupEnabled: Joi.boolean().optional().messages({
    'boolean.base': 'isPickupEnabled must be a boolean',
  }),
  cupRewardsEnabled: Joi.boolean().optional().messages({
    'boolean.base': 'cupRewardsEnabled must be a boolean',
  }),
  sortOrder: Joi.number().integer().optional().messages({
    'number.base': 'sortOrder must be an integer',
    'number.integer': 'sortOrder must be an integer',
  }),
  openingHours: openingHoursBodySchema.optional(),
})
  .min(1)
  .unknown(true)
  .messages({ 'object.min': 'At least one field must be provided' });

export const patchBranchStatusBodySchema = Joi.object({
  status: Joi.string()
    .valid('ACTIVE', 'INACTIVE')
    .required()
    .messages({ 'any.only': 'status must be ACTIVE or INACTIVE' }),
});

export type ListCustomerBranchesQuery = {
  latitude?: number;
  longitude?: number;
};

export const listCustomerBranchesQuerySchema = Joi.object<ListCustomerBranchesQuery>({
  latitude: Joi.number().min(-90).max(90).messages({
    'number.base': 'latitude must be a number',
    'number.min': 'latitude must be greater than or equal to -90',
    'number.max': 'latitude must be less than or equal to 90',
  }),
  longitude: Joi.number().min(-180).max(180).messages({
    'number.base': 'longitude must be a number',
    'number.min': 'longitude must be greater than or equal to -180',
    'number.max': 'longitude must be less than or equal to 180',
  }),
})
  .and('latitude', 'longitude')
  .messages({
    'object.and': 'latitude and longitude must be provided together',
  })
  .unknown(true);

export function parseCreateBranchBody(body: unknown): CreateBranchPayload {
  if (typeof body !== 'object' || body === null) {
    throw new BranchError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  return validateWithDomain('branch', createBranchBodySchema, body);
}

/** Authorization/business rule — call after Joi has validated HTTP shape. */
export function applyManagerBranchUpdateAuthorization(
  raw: Record<string, unknown>,
  payload: UpdateBranchPayload,
  isOrganizationAdmin: boolean,
): UpdateBranchPayload {
  const forbidden = ['code', 'status', 'sortOrder'] as const;
  if (!isOrganizationAdmin) {
    for (const key of forbidden) {
      if (raw[key] !== undefined) {
        throw new BranchError('BRANCH_FORBIDDEN', 403, `Managers cannot change ${key}`);
      }
    }
    const result = { ...payload };
    delete result.sortOrder;
    return result;
  }
  return payload;
}

/** @deprecated HTTP validation — use Joi middleware + typed req.body in controllers */
export function parseUpdateBranchBody(
  body: unknown,
  options: { isOrganizationAdmin: boolean },
): UpdateBranchPayload {
  if (typeof body !== 'object' || body === null) {
    throw new BranchError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  const payload = validateWithDomain('branch', updateBranchBodySchema, body);
  return applyManagerBranchUpdateAuthorization(raw, payload, options.isOrganizationAdmin);
}

export function parsePatchBranchStatusBody(body: unknown): BranchStatus {
  if (typeof body !== 'object' || body === null) {
    throw new BranchError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  return validateWithDomain('branch', patchBranchStatusBodySchema, body).status;
}
