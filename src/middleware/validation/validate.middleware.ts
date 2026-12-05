import type { NextFunction, Request, Response } from 'express';
import type { ObjectSchema } from 'joi';

import { AuthError } from '../../modules/auth/errors';
import { BranchError } from '../../modules/branches/errors';
import { GeofenceConfigError } from '../../modules/geofence/errors';
import { LoyaltyError } from '../../modules/loyalty/errors';
import { DeviceTokenError } from '../../modules/deviceTokens/errors';
import { NotificationError } from '../../modules/notifications/errors';
import { MembershipError } from '../../modules/membership/errors';
import { MenuError } from '../../modules/menu/errors';
import { OrderError } from '../../modules/orders/errors';
import { StockError } from '../../modules/stock/errors';
import { StaffError } from '../../modules/staff/errors';
import { DanServicesError } from '../../modules/danServices/errors';
import { throwFromJoiError, type ValidationDomain } from './joiDomainError';

export type RequestValidationSchemas = {
  body?: ObjectSchema;
  params?: ObjectSchema;
  query?: ObjectSchema;
};

function mapDomainError(error: unknown, res: Response): boolean {
  if (
    error instanceof BranchError ||
    error instanceof GeofenceConfigError ||
    error instanceof MenuError ||
    error instanceof DeviceTokenError ||
    error instanceof NotificationError ||
    error instanceof MembershipError ||
    error instanceof LoyaltyError ||
    error instanceof StaffError ||
    error instanceof OrderError ||
    error instanceof StockError ||
    error instanceof AuthError ||
    error instanceof DanServicesError
  ) {
    const body: Record<string, unknown> = {
      success: false,
      error: error.code,
      message: error.message,
    };
    if (error instanceof DanServicesError && error.fields) {
      body.fields = error.fields;
    }
    if (error instanceof AuthError && error.retryAfter !== undefined) {
      body.retryAfter = error.retryAfter;
    }
    res.status(error.statusCode).json(body);
    return true;
  }
  return false;
}

export function validateRequest(domain: ValidationDomain, schemas: RequestValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) {
        const { error, value } = schemas.body.validate(req.body, {
          abortEarly: true,
          stripUnknown: false,
          convert: true,
        });
        if (error) {
          throwFromJoiError(domain, error);
        }
        req.body = value;
      }
      if (schemas.params) {
        const { error, value } = schemas.params.validate(req.params, {
          abortEarly: true,
          stripUnknown: false,
          convert: true,
        });
        if (error) {
          throwFromJoiError(domain, error);
        }
        req.params = value;
      }
      if (schemas.query) {
        const { error, value } = schemas.query.validate(req.query, {
          abortEarly: true,
          stripUnknown: false,
          convert: true,
        });
        if (error) {
          throwFromJoiError(domain, error);
        }
        Object.assign(req.query, value);
      }
      next();
    } catch (error) {
      if (mapDomainError(error, res)) {
        return;
      }
      console.error('validateRequest failed:', error);
      res.status(500).json({
        success: false,
        error: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      });
    }
  };
}
