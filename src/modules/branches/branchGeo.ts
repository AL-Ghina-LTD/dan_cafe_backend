import type { Branch } from '@prisma/client-organization';

import { decimalToNumber } from './branchDto';

export type CustomerGeoPoint = {
  latitude: number;
  longitude: number;
};

/** Branch coordinates usable for distance ranking (schema requires decimals; guards invalid runtime values). */
export function readBranchGeoPoint(branch: Pick<Branch, 'latitude' | 'longitude'>): CustomerGeoPoint | null {
  const latitude = decimalToNumber(branch.latitude);
  const longitude = decimalToNumber(branch.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }
  return { latitude, longitude };
}
