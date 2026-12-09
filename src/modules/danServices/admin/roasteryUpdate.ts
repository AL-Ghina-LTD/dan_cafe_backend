import type { Prisma } from '@prisma/client-organization';

const ROASTERY_SCALAR_KEYS = [
  'titleEn',
  'titleAr',
  'headlineEn',
  'headlineAr',
  'sublineEn',
  'sublineAr',
  'googleListingNameEn',
  'googleListingNameAr',
  'addressEn',
  'addressAr',
  'phoneE164',
  'phoneDisplay',
  'latitude',
  'longitude',
  'mapsUrl',
  'timezone',
  'sourceCheckedOn',
  'sourceNoteEn',
  'sourceNoteAr',
  'noticeEn',
  'noticeAr',
  'isActive',
] as const;

type ScalarKey = (typeof ROASTERY_SCALAR_KEYS)[number];

/**
 * Build a partial Prisma update from an admin PUT body.
 * Omitted keys are not updated (legacy marketing fields preserved).
 */
export function buildRoasteryScalarUpdate(
  body: Record<string, unknown>,
): Prisma.DanServiceRoasteryUpdateInput {
  const data: Prisma.DanServiceRoasteryUpdateInput = {};
  for (const key of ROASTERY_SCALAR_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    const value = body[key];
    if (key === 'latitude' || key === 'longitude') {
      if (typeof value === 'number') {
        data[key] = value;
      }
      continue;
    }
    if (key === 'isActive') {
      if (typeof value === 'boolean') {
        data.isActive = value;
      }
      continue;
    }
    if (
      key === 'sourceCheckedOn' ||
      key === 'sourceNoteEn' ||
      key === 'sourceNoteAr'
    ) {
      if (value === null || value === '') {
        data[key] = null;
      } else if (typeof value === 'string') {
        data[key] = value;
      }
      continue;
    }
    if (typeof value === 'string') {
      (data as Record<ScalarKey, string>)[key] = value;
    }
  }
  return data;
}