import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import {
  DanServiceEnquiryType,
  DanServiceSampleType,
  Prisma,
} from '@prisma/client-organization';
import { DateTime } from 'luxon';

import { resolveDefaultPhoneRegion } from '../auth/phone/phoneRegion';
import { textLooksLikeBakery } from './bakeryFilter';
import {
  findCornerById,
  findCropById,
  findPackageById,
  isCornerChoiceId,
} from './content/catalogues';
import { DanServicesError } from './errors';
import { toDanServiceEnquiryCreateData } from './enquiryDto';
import { normalizeSaudiMobileToE164 } from './normalizeEnquiryPhone';

export type CreateDanServiceEnquiryInput = {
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

function trimOrNull(value: string | null | undefined, max: number): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function requireTrimmed(
  value: string | null | undefined,
  field: string,
  max: number,
): string {
  const trimmed = trimOrNull(value, max);
  if (!trimmed) {
    throw new DanServicesError('VALIDATION_ERROR', 400, `${field} is required`, {
      [field]: `${field} is required`,
    });
  }
  return trimmed;
}

function validateEmail(email: string | null | undefined, required: boolean): string | null {
  const trimmed = trimOrNull(email, 200);
  if (!trimmed) {
    if (required) {
      throw new DanServicesError('VALIDATION_ERROR', 400, 'email is required', {
        email: 'email is required',
      });
    }
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'email is invalid', {
      email: 'email is invalid',
    });
  }
  return trimmed;
}

function validateCvUrl(cvUrl: string | null | undefined): string | null {
  const trimmed = trimOrNull(cvUrl, 500);
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'cvUrl is invalid', {
      cvUrl: 'cvUrl must be a valid https URL',
    });
  }
  if (url.protocol !== 'https:') {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'cvUrl must use https', {
      cvUrl: 'cvUrl must use https',
    });
  }
  if (!url.hostname.includes('.')) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'cvUrl host is invalid', {
      cvUrl: 'cvUrl host must contain a dot',
    });
  }
  return trimmed;
}

function validateStartsAt(raw: string): Date {
  const dt = DateTime.fromISO(raw, { setZone: true });
  if (!dt.isValid) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'startsAt is invalid', {
      startsAt: 'startsAt must be a valid ISO 8601 datetime',
    });
  }
  const riyadh = dt.setZone('Asia/Riyadh');
  const now = DateTime.now().setZone('Asia/Riyadh');
  if (riyadh <= now) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'startsAt must be in the future', {
      startsAt: 'startsAt must be strictly in the future',
    });
  }
  const maxDate = now.startOf('day').plus({ days: 730 }).endOf('day');
  if (riyadh.startOf('day') < now.startOf('day') || riyadh > maxDate) {
    throw new DanServicesError(
      'VALIDATION_ERROR',
      400,
      'startsAt date must be between today and today+730 days',
      { startsAt: 'startsAt date must be between today and today+730 days' },
    );
  }
  return riyadh.toUTC().toJSDate();
}

async function allocateReference(
  organizationPrisma: OrganizationPrismaClient,
  year: number,
): Promise<string> {
  const prefix = `DS-${year}-`;
  const latest = await organizationPrisma.danServiceEnquiry.findFirst({
    where: { reference: { startsWith: prefix } },
    orderBy: { reference: 'desc' },
    select: { reference: true },
  });
  let next = 1;
  if (latest?.reference) {
    const seq = Number(latest.reference.slice(prefix.length));
    if (Number.isFinite(seq) && seq >= next) next = seq + 1;
  }
  return `${prefix}${String(next).padStart(5, '0')}`;
}

async function assertNonBakeryDrinkProducts(
  organizationPrisma: OrganizationPrismaClient,
  drinkProductIds: string[],
): Promise<void> {
  if (drinkProductIds.length < 1) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'drinkProductIds is required', {
      drinkProductIds: 'At least one drink product is required',
    });
  }
  const unique = [...new Set(drinkProductIds)];
  const products = await organizationPrisma.product.findMany({
    where: { id: { in: unique }, isActive: true },
    select: {
      id: true,
      nameEn: true,
      nameAr: true,
      category: { select: { code: true, nameEn: true, nameAr: true, isActive: true } },
    },
  });
  if (products.length !== unique.length) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown drinkProductId', {
      drinkProductIds: 'One or more drinkProductIds are unknown or inactive',
    });
  }
  for (const product of products) {
    if (
      !product.category.isActive ||
      textLooksLikeBakery(
        product.category.code,
        product.category.nameEn,
        product.category.nameAr,
        product.nameEn,
        product.nameAr,
      )
    ) {
      throw new DanServicesError('VALIDATION_ERROR', 400, 'Bakery products are not allowed', {
        drinkProductIds: `Product ${product.id} is bakery/pastry and cannot be used as a drink`,
      });
    }
  }
}

function buildSampleSnapshot(input: CreateDanServiceEnquiryInput): {
  sampleType: DanServiceSampleType | null;
  sampleId: string | null;
  illustrative: boolean;
  snapshot: Prisma.InputJsonValue | null;
} {
  const sampleId = trimOrNull(input.sampleId, 64);
  const sampleType = input.sampleType ?? null;
  if (!sampleId) {
    return { sampleType: null, sampleId: null, illustrative: true, snapshot: null };
  }

  if (sampleType === 'CROP' || (!sampleType && findCropById(sampleId))) {
    const crop = findCropById(sampleId);
    if (!crop) {
      throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown sampleId', {
        sampleId: 'Unknown crop sampleId',
      });
    }
    return {
      sampleType: 'CROP',
      sampleId: crop.id,
      illustrative: true,
      snapshot: {
        sampleType: 'CROP',
        sampleId: crop.id,
        name: crop.name,
        price: crop.price,
        currencyCode: 'SAR',
        illustrative: true,
        isQuote: false,
        cornerId: null,
      },
    };
  }

  if (sampleType === 'CORNER' || (!sampleType && findCornerById(sampleId))) {
    const corner = findCornerById(sampleId);
    if (!corner) {
      throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown sampleId', {
        sampleId: 'Unknown corner sampleId',
      });
    }
    return {
      sampleType: 'CORNER',
      sampleId: corner.id,
      illustrative: true,
      snapshot: {
        sampleType: 'CORNER',
        sampleId: corner.id,
        name: corner.name,
        price: corner.price,
        currencyCode: 'SAR',
        illustrative: true,
        isQuote: false,
        cornerId: corner.id,
      },
    };
  }

  if (sampleType === 'PACKAGE' || (!sampleType && findPackageById(sampleId))) {
    const pkg = findPackageById(sampleId);
    if (!pkg) {
      throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown sampleId', {
        sampleId: 'Unknown package sampleId',
      });
    }
    return {
      sampleType: 'PACKAGE',
      sampleId: pkg.id,
      illustrative: true,
      snapshot: {
        sampleType: 'PACKAGE',
        sampleId: pkg.id,
        name: pkg.name,
        price: pkg.price,
        currencyCode: 'SAR',
        illustrative: true,
        isQuote: false,
        cornerId: pkg.cornerId,
      },
    };
  }

  throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown sampleId', {
    sampleId: 'Unknown sampleId',
  });
}

export async function createDanServiceEnquiry(input: {
  organizationPrisma: OrganizationPrismaClient;
  organizationSlug: string;
  customerUserId: string;
  body: CreateDanServiceEnquiryInput;
}) {
  const body = input.body;
  const fullName = requireTrimmed(body.fullName, 'fullName', 200);
  const city = requireTrimmed(body.city, 'city', 120);

  const phoneE164 = normalizeSaudiMobileToE164(
    body.phone,
    resolveDefaultPhoneRegion(input.organizationSlug),
  );
  if (!phoneE164) {
    throw new DanServicesError('VALIDATION_ERROR', 400, 'Invalid Saudi mobile number', {
      phone: 'Invalid Saudi mobile number',
    });
  }

  const email = validateEmail(body.email, body.type === 'CAREERS');
  const sample = buildSampleSnapshot(body);

  const data: Prisma.DanServiceEnquiryCreateInput = {
    reference: await allocateReference(
      input.organizationPrisma,
      DateTime.now().setZone('Asia/Riyadh').year,
    ),
    type: body.type,
    status: 'RECEIVED',
    fullName,
    phoneE164,
    email,
    city,
    illustrative: true,
    isQuote: false,
    isBooking: false,
    sampleType: sample.sampleType,
    sampleId: sample.sampleId,
    sampleSnapshot: sample.snapshot ?? Prisma.JsonNull,
    customer: { connect: { id: input.customerUserId } },
  };

  switch (body.type) {
    case 'SUPPLY': {
      data.businessName = requireTrimmed(body.businessName, 'businessName', 200);
      data.productsAndQuantities = requireTrimmed(
        body.productsAndQuantities,
        'productsAndQuantities',
        4000,
      );
      data.extraDetails = trimOrNull(body.extraDetails, 4000);
      break;
    }
    case 'COLLABORATION': {
      data.businessName = requireTrimmed(body.businessName, 'businessName', 200);
      data.ideaAndGoals = requireTrimmed(body.ideaAndGoals, 'ideaAndGoals', 4000);
      break;
    }
    case 'FRANCHISE': {
      data.businessName = requireTrimmed(body.businessName, 'businessName', 200);
      data.franchiseTypeAndLocation = requireTrimmed(
        body.franchiseTypeAndLocation,
        'franchiseTypeAndLocation',
        4000,
      );
      data.budget = trimOrNull(body.budget, 200);
      break;
    }
    case 'CAREERS': {
      data.preferredRole = requireTrimmed(body.preferredRole, 'preferredRole', 200);
      data.experience = requireTrimmed(body.experience, 'experience', 4000);
      data.cvUrl = validateCvUrl(body.cvUrl);
      break;
    }
    case 'CROP_SUPPLY': {
      data.businessName = requireTrimmed(body.businessName, 'businessName', 200);
      if (body.quantityKg === undefined || body.quantityKg === null || !(body.quantityKg > 0)) {
        throw new DanServicesError('VALIDATION_ERROR', 400, 'quantityKg must be greater than 0', {
          quantityKg: 'quantityKg must be greater than 0',
        });
      }
      data.quantityKg = new Prisma.Decimal(body.quantityKg);
      data.brewingMethod = requireTrimmed(body.brewingMethod, 'brewingMethod', 200);
      data.preferredCrop = trimOrNull(body.preferredCrop, 200);
      data.extraDetails = trimOrNull(body.extraDetails, 4000);
      break;
    }
    case 'CORNER':
    case 'PACKAGE':
    case 'SMALL_ORDER': {
      data.occasion = requireTrimmed(body.occasion, 'occasion', 300);
      data.venue = requireTrimmed(body.venue, 'venue', 500);
      if (!body.startsAt) {
        throw new DanServicesError('VALIDATION_ERROR', 400, 'startsAt is required', {
          startsAt: 'startsAt is required',
        });
      }
      data.startsAt = validateStartsAt(body.startsAt);
      if (
        body.cupCount === undefined ||
        body.cupCount === null ||
        !Number.isInteger(body.cupCount) ||
        body.cupCount < 1 ||
        body.cupCount > 10000
      ) {
        throw new DanServicesError('VALIDATION_ERROR', 400, 'cupCount is invalid', {
          cupCount: 'cupCount must be an integer from 1 to 10000',
        });
      }
      data.cupCount = body.cupCount;
      const drinkIds = body.drinkProductIds ?? [];
      await assertNonBakeryDrinkProducts(input.organizationPrisma, drinkIds);
      data.drinkProductIds = drinkIds;
      data.notes = trimOrNull(body.notes, 4000);

      if (body.type === 'CORNER') {
        const cornerId = trimOrNull(body.cornerId, 64);
        if (!cornerId || !isCornerChoiceId(cornerId)) {
          throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown cornerId', {
            cornerId: 'cornerId must be dan-booth, custom, espresso, brew-bar, or signature',
          });
        }
        data.cornerId = cornerId;
      } else if (body.type === 'PACKAGE') {
        const cornerId = trimOrNull(body.cornerId, 64);
        if (!cornerId || !findCornerById(cornerId)) {
          throw new DanServicesError('VALIDATION_ERROR', 400, 'Unknown cornerId', {
            cornerId: 'PACKAGE requires a priced cornerId (espresso, brew-bar, signature)',
          });
        }
        data.cornerId = cornerId;
      } else {
        data.cornerId = null;
      }
      break;
    }
    default: {
      throw new DanServicesError('VALIDATION_ERROR', 400, 'Unsupported enquiry type');
    }
  }

  const created = await input.organizationPrisma.danServiceEnquiry.create({ data });
  return toDanServiceEnquiryCreateData(created);
}
