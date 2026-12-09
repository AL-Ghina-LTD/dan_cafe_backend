import Joi from 'joi';
import {
  DanServiceEnquiryStatus,
  DanServiceEnquiryType,
  DanServiceSampleType,
} from '@prisma/client-organization';

import { MenuError } from '../../modules/menu/errors';
import { parseMoneyString } from '../../modules/menu/money';

const enquiryTypes = Object.values(DanServiceEnquiryType);
const enquiryStatuses = Object.values(DanServiceEnquiryStatus);
const sampleTypes = Object.values(DanServiceSampleType);

export type DanServicesListQuery = {
  page?: number;
  limit?: number;
  type?: DanServiceEnquiryType;
  status?: DanServiceEnquiryStatus;
  search?: string;
};

const slugIdPattern = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/;

export type DanServicesIdParam = { id: string };
export type DanServicesSlugIdParam = { id: string };

export type CreateDanServiceEnquiryBody = {
  type: DanServiceEnquiryType;
  fullName: string;
  phone: string;
  email?: string | null;
  city: string;
  businessName?: string | null;
  productsAndQuantities?: string | null;
  extraDetails?: string | null;
  ideaAndGoals?: string | null;
  budget?: string | null;
  franchiseTypeAndLocation?: string | null;
  preferredRole?: string | null;
  experience?: string | null;
  cvUrl?: string | null;
  quantityKg?: number | null;
  brewingMethod?: string | null;
  preferredCrop?: string | null;
  occasion?: string | null;
  venue?: string | null;
  startsAt?: string | null;
  cupCount?: number | null;
  drinkProductIds?: string[] | null;
  notes?: string | null;
  cornerId?: string | null;
  sampleType?: DanServiceSampleType | null;
  sampleId?: string | null;
};

export type PatchDanServiceEnquiryStatusBody = {
  status: 'IN_REVIEW' | 'CLOSED';
};

export const danServicesPaginationQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
});

export const danServicesEnquiryListQuerySchema = Joi.object<DanServicesListQuery>({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
  type: Joi.string()
    .valid(...enquiryTypes)
    .optional(),
  status: Joi.string()
    .valid(...enquiryStatuses)
    .optional(),
  search: Joi.string().trim().max(120).optional(),
});

export const danServicesIdParamSchema = Joi.object<DanServicesIdParam>({
  id: Joi.string().uuid().required().messages({
    'string.guid': 'id must be a valid UUID',
    'any.required': 'id is required',
  }),
});

export const danServicesSlugIdParamSchema = Joi.object({
  id: Joi.string().pattern(slugIdPattern).required(),
});

export const danServicesCropIdParamSchema = danServicesSlugIdParamSchema;
export const danServicesCornerIdParamSchema = danServicesSlugIdParamSchema;
export const danServicesPackageIdParamSchema = danServicesSlugIdParamSchema;

export const createDanServiceEnquiryBodySchema = Joi.object<CreateDanServiceEnquiryBody>({
  type: Joi.string()
    .valid(...enquiryTypes)
    .required(),
  fullName: Joi.string().trim().max(200).required(),
  phone: Joi.string().trim().required(),
  email: Joi.string().trim().email().max(200).allow(null, ''),
  city: Joi.string().trim().max(120).required(),
  businessName: Joi.string().trim().max(200).allow(null, ''),
  productsAndQuantities: Joi.string().trim().max(4000).allow(null, ''),
  extraDetails: Joi.string().trim().max(4000).allow(null, ''),
  ideaAndGoals: Joi.string().trim().max(4000).allow(null, ''),
  budget: Joi.string().trim().max(200).allow(null, ''),
  franchiseTypeAndLocation: Joi.string().trim().max(4000).allow(null, ''),
  preferredRole: Joi.string().trim().max(200).allow(null, ''),
  experience: Joi.string().trim().max(4000).allow(null, ''),
  cvUrl: Joi.string().trim().max(500).allow(null, ''),
  quantityKg: Joi.number().greater(0).allow(null),
  brewingMethod: Joi.string().trim().max(200).allow(null, ''),
  preferredCrop: Joi.string().trim().max(200).allow(null, ''),
  occasion: Joi.string().trim().max(300).allow(null, ''),
  venue: Joi.string().trim().max(500).allow(null, ''),
  startsAt: Joi.string().trim().max(64).allow(null, ''),
  cupCount: Joi.number().integer().min(1).max(10000).allow(null),
  drinkProductIds: Joi.array().items(Joi.string().uuid()).min(1).allow(null),
  notes: Joi.string().trim().max(4000).allow(null, ''),
  cornerId: Joi.string().trim().max(64).allow(null, ''),
  sampleType: Joi.string()
    .valid(...sampleTypes)
    .allow(null),
  sampleId: Joi.string().trim().max(64).allow(null, ''),
}).unknown(false);

export const patchDanServiceEnquiryStatusBodySchema =
  Joi.object<PatchDanServiceEnquiryStatusBody>({
    status: Joi.string().valid('IN_REVIEW', 'CLOSED').required(),
  });

const weekdays = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
] as const;

function assertAtMostTwoFractionDigits(value: number, label: string, helpers: Joi.CustomHelpers) {
  const cents = value * 100;
  if (Math.abs(cents - Math.round(cents)) > 1e-6) {
    return helpers.error('any.invalid', {
      message: `${label} must have at most 2 decimal places`,
    });
  }
  return undefined;
}

function danServicesMoneyField(label = 'price') {
  return Joi.any()
    .custom((value, helpers) => {
      if (typeof value !== 'string' && typeof value !== 'number') {
        return helpers.error('any.invalid', {
          message: `${label} must be a number or decimal string`,
        });
      }
      if (typeof value === 'number') {
        const fractionError = assertAtMostTwoFractionDigits(value, label, helpers);
        if (fractionError) return fractionError;
      }
      try {
        return parseMoneyString(value, label);
      } catch (error) {
        const message =
          error instanceof MenuError
            ? error.message
            : `${label} must be a non-negative decimal with up to 2 fraction digits`;
        return helpers.error('any.invalid', { message });
      }
    });
}

function danServicesMoneyOptionalField(label = 'price') {
  return Joi.any()
    .custom((value, helpers) => {
      if (value === null || value === '') return null;
      if (typeof value !== 'string' && typeof value !== 'number') {
        return helpers.error('any.invalid', {
          message: `${label} must be a number or decimal string`,
        });
      }
      if (typeof value === 'number') {
        const fractionError = assertAtMostTwoFractionDigits(value, label, helpers);
        if (fractionError) return fractionError;
      }
      try {
        return parseMoneyString(value, label);
      } catch (error) {
        const message =
          error instanceof MenuError
            ? error.message
            : `${label} must be a non-negative decimal with up to 2 fraction digits`;
        return helpers.error('any.invalid', { message });
      }
    });
}

export const adminDanServicesCropsPageBodySchema = Joi.object({
  titleEn: Joi.string().trim().max(200).required(),
  titleAr: Joi.string().trim().max(200).required(),
  headlineEn: Joi.string().trim().max(500).required(),
  headlineAr: Joi.string().trim().max(500).required(),
});

export const adminDanServicesRoasteryUpdateBodySchema = Joi.object({
  titleEn: Joi.string().trim().max(200),
  titleAr: Joi.string().trim().max(200),
  headlineEn: Joi.string().trim().max(500),
  headlineAr: Joi.string().trim().max(500),
  sublineEn: Joi.string().trim().max(500),
  sublineAr: Joi.string().trim().max(500),
  googleListingNameEn: Joi.string().trim().max(255),
  googleListingNameAr: Joi.string().trim().max(255),
  addressEn: Joi.string().trim().max(500),
  addressAr: Joi.string().trim().max(500),
  phoneE164: Joi.string().trim().max(20),
  phoneDisplay: Joi.string().trim().max(32),
  latitude: Joi.number(),
  longitude: Joi.number(),
  mapsUrl: Joi.string().trim().max(500),
  timezone: Joi.string().trim().max(64),
  sourceCheckedOn: Joi.string().trim().max(16).allow(null, ''),
  sourceNoteEn: Joi.string().trim().max(4000).allow(null, ''),
  sourceNoteAr: Joi.string().trim().max(4000).allow(null, ''),
  noticeEn: Joi.string().trim().max(4000),
  noticeAr: Joi.string().trim().max(4000),
  isActive: Joi.boolean(),
  hours: Joi.array()
    .items(
      Joi.object({
        day: Joi.string()
          .valid(...weekdays)
          .required(),
        closed: Joi.boolean().required(),
        open: Joi.string().trim().max(5).allow(null, ''),
        close: Joi.string().trim().max(5).allow(null, ''),
        sortOrder: Joi.number().integer().min(0),
      }),
    )
    .optional(),
  hoursDisplayLines: Joi.array()
    .items(
      Joi.object({
        textEn: Joi.string().trim().max(200).required(),
        textAr: Joi.string().trim().max(200).required(),
        sortOrder: Joi.number().integer().min(0),
      }),
    )
    .optional(),
}).min(1);

const adminCropUpsertFields = {
  nameEn: Joi.string().trim().max(200).required(),
  nameAr: Joi.string().trim().max(200).required(),
  processEn: Joi.string().trim().max(200).required(),
  processAr: Joi.string().trim().max(200).required(),
  roastEn: Joi.string().trim().max(200).required(),
  roastAr: Joi.string().trim().max(200).required(),
  notesEn: Joi.string().trim().max(8000).required(),
  notesAr: Joi.string().trim().max(8000).required(),
  brewEn: Joi.string().trim().max(200).required(),
  brewAr: Joi.string().trim().max(200).required(),
  form: Joi.string().trim().max(32).default('WHOLE_BEAN'),
  packWeightKg: Joi.number().positive().required(),
  price: danServicesMoneyField().required(),
  currencyCode: Joi.string().valid('SAR').default('SAR'),
  illustrative: Joi.boolean().valid(true).default(true),
  priceLineEn: Joi.string().trim().max(255).required(),
  priceLineAr: Joi.string().trim().max(255).required(),
  packLineEn: Joi.string().trim().max(255).required(),
  packLineAr: Joi.string().trim().max(255).required(),
  disclaimerEn: Joi.string().trim().max(8000).required(),
  disclaimerAr: Joi.string().trim().max(8000).required(),
  sortOrder: Joi.number().integer().min(0).required(),
};

export const adminDanServicesCropUpsertBodySchema = Joi.object(adminCropUpsertFields).unknown(false);

export const adminDanServicesCornerUpsertBodySchema = Joi.object({
  nameEn: Joi.string().trim().max(200).required(),
  nameAr: Joi.string().trim().max(200).required(),
  sizeEn: Joi.string().trim().max(64).required(),
  sizeAr: Joi.string().trim().max(64).required(),
  setupEn: Joi.string().trim().max(500).required(),
  setupAr: Joi.string().trim().max(500).required(),
  detailEn: Joi.string().trim().max(8000).required(),
  detailAr: Joi.string().trim().max(8000).required(),
  baristas: Joi.number().integer().min(1).required(),
  price: danServicesMoneyField().required(),
  currencyCode: Joi.string().valid('SAR').default('SAR'),
  illustrative: Joi.boolean().valid(true).default(true),
  noticeEn: Joi.string().trim().max(8000).required(),
  noticeAr: Joi.string().trim().max(8000).required(),
  conceptNoticeEn: Joi.string().trim().max(8000).required(),
  conceptNoticeAr: Joi.string().trim().max(8000).required(),
  sortOrder: Joi.number().integer().min(0).required(),
}).unknown(false);

export const adminDanServicesCornerChoiceUpsertBodySchema = Joi.object({
  nameEn: Joi.string().trim().max(200).required(),
  nameAr: Joi.string().trim().max(200).required(),
  priced: Joi.boolean().required(),
  price: Joi.when('priced', {
    is: true,
    then: danServicesMoneyField().required(),
    otherwise: danServicesMoneyOptionalField().allow(null, ''),
  }),
  currencyCode: Joi.when('priced', {
    is: true,
    then: Joi.string().valid('SAR').required(),
    otherwise: Joi.string().valid('SAR').allow(null, ''),
  }),
  sortOrder: Joi.number().integer().min(0).required(),
}).unknown(false);

export const adminDanServicesPackageUpsertBodySchema = Joi.object({
  nameEn: Joi.string().trim().max(200).required(),
  nameAr: Joi.string().trim().max(200).required(),
  cups: Joi.number().integer().min(1).required(),
  hours: Joi.number().integer().min(1).required(),
  baristas: Joi.number().integer().min(1).required(),
  cornerId: Joi.string().pattern(slugIdPattern).required(),
  price: danServicesMoneyField().required(),
  currencyCode: Joi.string().valid('SAR').default('SAR'),
  illustrative: Joi.boolean().valid(true).default(true),
  noticeEn: Joi.string().trim().max(8000).required(),
  noticeAr: Joi.string().trim().max(8000).required(),
  conceptNoticeEn: Joi.string().trim().max(8000).required(),
  conceptNoticeAr: Joi.string().trim().max(8000).required(),
  sortOrder: Joi.number().integer().min(0).required(),
}).unknown(false);
