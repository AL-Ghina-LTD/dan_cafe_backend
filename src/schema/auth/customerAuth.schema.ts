import Joi from 'joi';

import { AuthError } from '../../modules/auth/errors';
import { validateWithDomain } from '../../middleware/validation/joiDomainError';

export const customerOtpRequestBodySchema = Joi.object({
  phone: Joi.string().trim().min(1).required().messages({
    'any.required': 'phone is required',
    'string.empty': 'phone is required',
  }),
});

export const customerOtpVerifyBodySchema = Joi.object({
  phone: Joi.string().trim().min(1).required().messages({
    'any.required': 'phone is required',
    'string.empty': 'phone is required',
  }),
  challengeId: Joi.string().trim().min(1).required().messages({
    'any.required': 'challengeId is required',
    'string.empty': 'challengeId is required',
  }),
  otp: Joi.string().trim().min(1).required().messages({
    'any.required': 'otp is required',
    'string.empty': 'otp is required',
  }),
});

export function parseCustomerOtpRequestBody(body: unknown): { phone: string } {
  if (typeof body !== 'object' || body === null) {
    throw new AuthError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  return validateWithDomain('auth', customerOtpRequestBodySchema, body);
}

export function parseCustomerOtpVerifyBody(body: unknown): {
  phone: string;
  challengeId: string;
  otp: string;
} {
  if (typeof body !== 'object' || body === null) {
    throw new AuthError('VALIDATION_ERROR', 400, 'Request body is required');
  }
  return validateWithDomain('auth', customerOtpVerifyBodySchema, body);
}
