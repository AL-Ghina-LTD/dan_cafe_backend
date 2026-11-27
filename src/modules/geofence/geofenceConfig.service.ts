import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import {
  GEOFENCE_CONFIG_SINGLETON_KEY,
  GEOFENCE_RADIUS_DEFAULT_METERS,
  GEOFENCE_RADIUS_MAX_METERS,
  GEOFENCE_RADIUS_MIN_METERS,
} from './geofenceConfig.constants';
import type { GeofenceConfigPublic, MobileConfigPublic } from './geofenceConfig.dto';
import { GeofenceConfigError } from './errors';
import { listMobileGeofenceBranches } from './listMobileGeofenceBranches.service';

const defaultConfig: GeofenceConfigPublic = {
  geofenceEnabled: false,
  geofenceRadiusMeters: GEOFENCE_RADIUS_DEFAULT_METERS,
};

export function validateGeofenceRadiusMeters(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    throw new GeofenceConfigError(
      'GEOFENCE_CONFIG_INVALID_RADIUS',
      400,
      'geofenceRadiusMeters must be an integer',
    );
  }
  if (raw < GEOFENCE_RADIUS_MIN_METERS || raw > GEOFENCE_RADIUS_MAX_METERS) {
    throw new GeofenceConfigError(
      'GEOFENCE_CONFIG_INVALID_RADIUS',
      400,
      `geofenceRadiusMeters must be between ${GEOFENCE_RADIUS_MIN_METERS} and ${GEOFENCE_RADIUS_MAX_METERS}`,
    );
  }
  return raw;
}

async function loadConfigRow(organizationPrisma: OrganizationPrismaClient) {
  return organizationPrisma.organizationGeofenceConfig.findUnique({
    where: { singletonKey: GEOFENCE_CONFIG_SINGLETON_KEY },
  });
}

export async function getOrganizationGeofenceConfig(
  organizationPrisma: OrganizationPrismaClient,
): Promise<GeofenceConfigPublic> {
  const row = await loadConfigRow(organizationPrisma);
  if (!row) {
    return { ...defaultConfig };
  }
  return {
    geofenceEnabled: row.geofenceEnabled,
    geofenceRadiusMeters: row.geofenceRadiusMeters,
  };
}

export async function updateOrganizationGeofenceConfig(input: {
  organizationPrisma: OrganizationPrismaClient;
  updatedByUserId: string;
  geofenceEnabled: boolean;
  geofenceRadiusMeters: unknown;
}): Promise<GeofenceConfigPublic> {
  if (typeof input.geofenceEnabled !== 'boolean') {
    throw new GeofenceConfigError(
      'GEOFENCE_CONFIG_VALIDATION_ERROR',
      400,
      'geofenceEnabled must be a boolean',
    );
  }
  const radius = validateGeofenceRadiusMeters(input.geofenceRadiusMeters);

  const row = await input.organizationPrisma.organizationGeofenceConfig.upsert({
    where: { singletonKey: GEOFENCE_CONFIG_SINGLETON_KEY },
    create: {
      singletonKey: GEOFENCE_CONFIG_SINGLETON_KEY,
      geofenceEnabled: input.geofenceEnabled,
      geofenceRadiusMeters: radius,
      updatedByUserId: input.updatedByUserId,
    },
    update: {
      geofenceEnabled: input.geofenceEnabled,
      geofenceRadiusMeters: radius,
      updatedByUserId: input.updatedByUserId,
    },
  });

  return {
    geofenceEnabled: row.geofenceEnabled,
    geofenceRadiusMeters: row.geofenceRadiusMeters,
  };
}

export async function getMobileConfig(
  organizationPrisma: OrganizationPrismaClient,
): Promise<MobileConfigPublic> {
  const [config, branches] = await Promise.all([
    getOrganizationGeofenceConfig(organizationPrisma),
    listMobileGeofenceBranches(organizationPrisma),
  ]);
  return { ...config, branches };
}