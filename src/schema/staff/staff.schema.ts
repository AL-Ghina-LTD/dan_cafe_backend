import Joi from 'joi';

import { parseMenuIdParam } from '../../modules/menu/parseMenuId';
import { ORGANIZATION_ROLE_KEYS } from '../../modules/auth/roles/organizationRoleKeys';
import { BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH } from '../../modules/auth/password/password.config';
import type { StaffApiStatus } from '../../modules/staff/staff.dto';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function staffUuidField(label: string) {
  return Joi.string().custom((value, helpers) => {
    try {
      return parseMenuIdParam(String(value), label);
    } catch {
      return helpers.error('any.invalid', {
        message: `${label} must be a valid UUID`,
        staffCode: 'VALIDATION_ERROR',
      });
    }
  });
}

const branchIdsField = Joi.array()
  .items(staffUuidField('branchId'))
  .min(1)
  .unique()
  .required()
  .messages({
    'array.min': 'At least one branch must be assigned',
    'array.unique': 'branchIds must not contain duplicates',
  });

export const createStaffBodySchema = Joi.object({
  fullName: Joi.string().trim().min(1).max(255).required().messages({
    'any.required': 'fullName is required',
    'string.empty': 'fullName is required',
    'string.max': 'fullName is too long',
  }),
  email: Joi.string()
    .trim()
    .required()
    .custom((value, helpers) => {
      if (typeof value !== 'string') {
        return helpers.error('any.invalid', { message: 'email is required' });
      }
      const trimmed = value.trim().toLowerCase();
      if (!trimmed) {
        return helpers.error('any.invalid', { message: 'email is required' });
      }
      if (trimmed.length > 255) {
        return helpers.error('any.invalid', { message: 'email is too long' });
      }
      if (!EMAIL_RE.test(trimmed)) {
        return helpers.error('any.invalid', { message: 'email must be a valid email address' });
      }
      return trimmed;
    }),
  password: Joi.string().min(BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH).max(512).required().messages({
    'any.required': 'password is required',
    'string.min': `password must be at least ${BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH} characters`,
    'string.max': 'password is too long',
  }),
  role: Joi.string()
    .valid(ORGANIZATION_ROLE_KEYS.MANAGER, ORGANIZATION_ROLE_KEYS.EMPLOYEE)
    .required()
    .messages({
      'any.only': 'Role must be MANAGER or EMPLOYEE',
      'any.required': 'role is required',
    }),
  branchIds: branchIdsField,
});

export const updateStaffBodySchema = Joi.object({
  fullName: Joi.string().trim().min(1).max(255).optional().messages({
    'string.empty': 'fullName is required',
    'string.max': 'fullName is too long',
  }),
  email: Joi.string()
    .trim()
    .optional()
    .custom((value, helpers) => {
      if (value === undefined) {
        return value;
      }
      const trimmed = String(value).trim().toLowerCase();
      if (!trimmed) {
        return helpers.error('any.invalid', { message: 'email is required' });
      }
      if (trimmed.length > 255) {
        return helpers.error('any.invalid', { message: 'email is too long' });
      }
      if (!EMAIL_RE.test(trimmed)) {
        return helpers.error('any.invalid', { message: 'email must be a valid email address' });
      }
      return trimmed;
    }),
})
  .min(1)
  .messages({ 'object.min': 'At least one field must be provided' });

export const patchStaffStatusBodySchema = Joi.object({
  status: Joi.string().valid('ACTIVE', 'INACTIVE').required().messages({
    'any.only': 'status must be ACTIVE or INACTIVE',
    'any.required': 'status is required',
  }),
});

export const replaceStaffBranchesBodySchema = Joi.object({
  branchIds: branchIdsField,
});

export const staffListQuerySchema = Joi.object({
  role: Joi.string()
    .valid(
      ORGANIZATION_ROLE_KEYS.ADMIN,
      ORGANIZATION_ROLE_KEYS.MANAGER,
      ORGANIZATION_ROLE_KEYS.EMPLOYEE,
    )
    .optional()
    .messages({ 'any.only': 'role filter must be ADMIN, MANAGER, or EMPLOYEE' }),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional().messages({
    'any.only': 'status filter must be ACTIVE or INACTIVE',
  }),
  search: Joi.string().trim().max(128).optional().messages({
    'string.max': 'search is too long',
  }),
});

export const staffIdParamSchema = Joi.object({
  staffId: staffUuidField('staffId').required(),
});

export function toStaffListFilters(query: {
  role?: string;
  status?: StaffApiStatus;
  search?: string;
}): {
  role?: string;
  status?: StaffApiStatus;
  search?: string;
} {
  const filters: {
    role?: string;
    status?: StaffApiStatus;
    search?: string;
  } = {};
  if (query.role) filters.role = query.role;
  if (query.status) filters.status = query.status;
  if (query.search && query.search.length > 0) filters.search = query.search;
  return filters;
}
