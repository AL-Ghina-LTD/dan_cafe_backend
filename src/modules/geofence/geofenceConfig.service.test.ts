import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { GEOFENCE_CONFIG_SINGLETON_KEY, GEOFENCE_RADIUS_DEFAULT_METERS } from './geofenceConfig.constants';
import { GeofenceConfigError } from './errors';
import {
  getMobileConfig,
  getOrganizationGeofenceConfig,
  updateOrganizationGeofenceConfig,
  validateGeofenceRadiusMeters,
} from './geofenceConfig.service';

type GeofenceRow = {
  singletonKey: string;
  geofenceEnabled: boolean;
  geofenceRadiusMeters: number;
  updatedByUserId: string | null;
};

type BranchRow = {
  id: string;
  nameEn: string;
  nameAr: string;
  latitude: { toNumber(): number };
  longitude: { toNumber(): number };
  status: 'ACTIVE' | 'INACTIVE';
  sortOrder: number;
  createdAt: Date;
};

function buildMockPrisma(options?: { geofence?: GeofenceRow | null; branches?: BranchRow[] }) {
  let geofence = options?.geofence ?? null;
  const branches = options?.branches ?? [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client: any = {
    organizationGeofenceConfig: {
      findUnique: async () => geofence,
      upsert: async ({
        create,
        update,
      }: {
        create: GeofenceRow;
        update: Partial<GeofenceRow>;
      }) => {
        if (!geofence) {
          geofence = { ...create };
        } else {
          geofence = { ...geofence, ...update };
        }
        return geofence;
      },
    },
    branch: {
      findMany: async () => branches,
    },
  };

  return client as OrganizationPrismaClient;
}

describe('geofenceConfig.service', () => {
  it('returns defaults when no config row exists', async () => {
    const prisma = buildMockPrisma();
    const config = await getOrganizationGeofenceConfig(prisma);
    assert.equal(config.geofenceEnabled, false);
    assert.equal(config.geofenceRadiusMeters, GEOFENCE_RADIUS_DEFAULT_METERS);
  });

  it('validates radius bounds', () => {
    assert.throws(() => validateGeofenceRadiusMeters(99), GeofenceConfigError);
    assert.throws(() => validateGeofenceRadiusMeters(1001), GeofenceConfigError);
    assert.equal(validateGeofenceRadiusMeters(150), 150);
  });

  it('updates geofence config for the singleton row', async () => {
    const prisma = buildMockPrisma();
    const updated = await updateOrganizationGeofenceConfig({
      organizationPrisma: prisma,
      updatedByUserId: 'admin-1',
      geofenceEnabled: true,
      geofenceRadiusMeters: 200,
    });
    assert.equal(updated.geofenceEnabled, true);
    assert.equal(updated.geofenceRadiusMeters, 200);

    const loaded = await getOrganizationGeofenceConfig(prisma);
    assert.equal(loaded.geofenceEnabled, true);
    assert.equal(loaded.geofenceRadiusMeters, 200);
  });

  it('mobile config includes active branches with valid coordinates only', async () => {
    const prisma = buildMockPrisma({
      geofence: {
        singletonKey: GEOFENCE_CONFIG_SINGLETON_KEY,
        geofenceEnabled: true,
        geofenceRadiusMeters: 150,
        updatedByUserId: null,
      },
      branches: [
        {
          id: 'b1',
          nameEn: 'Riyadh',
          nameAr: 'الرياض',
          latitude: { toNumber: () => 24.7136 },
          longitude: { toNumber: () => 46.6753 },
          status: 'ACTIVE',
          sortOrder: 0,
          createdAt: new Date(),
        },
        {
          id: 'b2',
          nameEn: 'Invalid',
          nameAr: 'غير صالح',
          latitude: { toNumber: () => Number.NaN },
          longitude: { toNumber: () => 46.6753 },
          status: 'ACTIVE',
          sortOrder: 1,
          createdAt: new Date(),
        },
      ],
    });

    const payload = await getMobileConfig(prisma);
    assert.equal(payload.geofenceEnabled, true);
    assert.equal(payload.geofenceRadiusMeters, 150);
    assert.equal(payload.branches.length, 1);
    assert.equal(payload.branches[0]?.id, 'b1');
    assert.equal(payload.branches[0]?.latitude, 24.7136);
  });
});