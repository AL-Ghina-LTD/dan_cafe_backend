import type {
  DanServiceEnquiry,
  DanServiceEnquiryStatus,
  DanServiceEnquiryType,
  DanServiceSampleType,
  Prisma,
} from '@prisma/client-organization';

export type DanServiceSampleSnapshot = {
  sampleType: DanServiceSampleType;
  sampleId: string;
  name: string | null;
  price: string | null;
  currencyCode: 'SAR';
  illustrative: true;
  isQuote: false;
  cornerId: string | null;
};

export type DanServiceEnquiryPublic = {
  id: string;
  reference: string;
  type: DanServiceEnquiryType;
  status: DanServiceEnquiryStatus;
  fullName: string;
  phone: string;
  email: string | null;
  city: string;
  businessName: string | null;
  productsAndQuantities: string | null;
  extraDetails: string | null;
  ideaAndGoals: string | null;
  budget: string | null;
  franchiseTypeAndLocation: string | null;
  preferredRole: string | null;
  experience: string | null;
  cvUrl: string | null;
  quantityKg: number | null;
  brewingMethod: string | null;
  preferredCrop: string | null;
  occasion: string | null;
  venue: string | null;
  startsAt: string | null;
  cupCount: number | null;
  drinkProductIds: string[] | null;
  notes: string | null;
  cornerId: string | null;
  sample: DanServiceSampleSnapshot | null;
  illustrative: boolean;
  isQuote: false;
  isBooking: false;
  submittedAt: string;
  updatedAt: string | null;
};

function asSampleSnapshot(value: Prisma.JsonValue | null): DanServiceSampleSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.sampleType !== 'string' || typeof obj.sampleId !== 'string') return null;
  return {
    sampleType: obj.sampleType as DanServiceSampleType,
    sampleId: obj.sampleId,
    name:
      typeof obj.name === 'string'
        ? obj.name
        : typeof obj.nameEn === 'string'
          ? obj.nameEn
          : null,
    price: typeof obj.price === 'string' ? obj.price : null,
    currencyCode: 'SAR',
    illustrative: true,
    isQuote: false,
    cornerId: typeof obj.cornerId === 'string' ? obj.cornerId : null,
  };
}

export function toDanServiceEnquiryPublic(row: DanServiceEnquiry): DanServiceEnquiryPublic {
  const isEvent =
    row.type === 'CORNER' || row.type === 'PACKAGE' || row.type === 'SMALL_ORDER';
  return {
    id: row.id,
    reference: row.reference,
    type: row.type,
    status: row.status,
    fullName: row.fullName,
    phone: row.phoneE164,
    email: row.email,
    city: row.city,
    businessName: row.businessName,
    productsAndQuantities: row.productsAndQuantities,
    extraDetails: row.extraDetails,
    ideaAndGoals: row.ideaAndGoals,
    budget: row.budget,
    franchiseTypeAndLocation: row.franchiseTypeAndLocation,
    preferredRole: row.preferredRole,
    experience: row.experience,
    cvUrl: row.cvUrl,
    quantityKg: row.quantityKg !== null ? Number(row.quantityKg) : null,
    brewingMethod: row.brewingMethod,
    preferredCrop: row.preferredCrop,
    occasion: row.occasion,
    venue: row.venue,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    cupCount: row.cupCount,
    drinkProductIds: isEvent ? row.drinkProductIds : null,
    notes: row.notes,
    cornerId: row.cornerId,
    sample: asSampleSnapshot(row.sampleSnapshot),
    illustrative: row.illustrative,
    isQuote: false,
    isBooking: false,
    submittedAt: row.submittedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toDanServiceEnquiryCreateData(row: DanServiceEnquiry) {
  return {
    id: row.id,
    reference: row.reference,
    type: row.type,
    status: row.status,
    illustrative: row.illustrative,
    isQuote: false as const,
    isBooking: false as const,
    submittedAt: row.submittedAt.toISOString(),
  };
}
