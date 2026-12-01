import Joi from 'joi';
import {
  DanServiceEnquiryStatus,
  DanServiceEnquiryType,
  DanServiceSampleType,
} from '@prisma/client-organization';

const enquiryTypes = Object.values(DanServiceEnquiryType);
const enquiryStatuses = Object.values(DanServiceEnquiryStatus);
const sampleTypes = Object.values(DanServiceSampleType);

export type DanServicesListQuery = {
  page?: number;
  limit?: number;
  type?: DanServiceEnquiryType;
  status?: DanServiceEnquiryStatus;
};

export type DanServicesIdParam = { id: string };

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
});

export const danServicesIdParamSchema = Joi.object<DanServicesIdParam>({
  id: Joi.string().uuid().required().messages({
    'string.guid': 'id must be a valid UUID',
    'any.required': 'id is required',
  }),
});

export const danServicesCropIdParamSchema = Joi.object({
  id: Joi.string()
    .valid('brazil-cerrado', 'ethiopia-sidamo', 'colombia-huila', 'house-blend')
    .required(),
});

export const danServicesCornerIdParamSchema = Joi.object({
  id: Joi.string().valid('espresso', 'brew-bar', 'signature').required(),
});

export const danServicesPackageIdParamSchema = Joi.object({
  id: Joi.string().valid('gathering', 'occasion', 'celebration').required(),
});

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
