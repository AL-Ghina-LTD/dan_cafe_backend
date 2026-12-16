import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client-organization';
import { Pool } from 'pg';

import { seedDanServicesCatalogue } from '../../src/modules/danServices/catalogue/seedCatalogue';
import { seedBootstrapOrganizationAdmin } from './seedBootstrapAdmin';
import { seedDevelopmentMenuIfEnabled } from './seedDevelopmentMenu';
import { seedTenantIdentity } from './seedTenantIdentity';

/** Organization role keys (AUTH-2) ù idempotent seed on `roles.key`. */
export const ORGANIZATION_ROLE_KEYS = [
  'CUSTOMER',
  'EMPLOYEE',
  'MANAGER',
  'ADMIN',
] as const;

export type OrganizationRoleKey = (typeof ORGANIZATION_ROLE_KEYS)[number];

const ROLE_SEED: Record<
  OrganizationRoleKey,
  { nameEn: string; nameAr: string; description: string }
> = {
  CUSTOMER: {
    nameEn: 'Customer',
    nameAr: '????',
    description: 'Mobile app customer (phone OTP)',
  },
  EMPLOYEE: {
    nameEn: 'Employee',
    nameAr: '????',
    description: 'Branch staff (email + password; branch scope later)',
  },
  MANAGER: {
    nameEn: 'Manager',
    nameAr: '????',
    description: 'Branch or multi-branch manager',
  },
  ADMIN: {
    nameEn: 'Administrator',
    nameAr: '?????',
    description: 'Organization administrator',
  },
};

const connectionString = process.env.DATABASE_URL ?? process.env.ORGANIZATION_DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL must be set to seed the database');
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

/** Optional dev-only sample branch ù NOT real Dan Cafe data. */
async function seedDevelopmentBranchesIfEnabled(): Promise<void> {
  if (process.env.ORGANIZATION_SEED_DEV_BRANCHES !== 'true') {
    console.log(
      JSON.stringify({
        action: 'organization_seed_branches_skipped',
        reason: 'Set ORGANIZATION_SEED_DEV_BRANCHES=true for non-production sample branch',
      }),
    );
    return;
  }

  const branch = await prisma.branch.upsert({
    where: { code: 'DEV-SAMPLE-01' },
    create: {
      code: 'DEV-SAMPLE-01',
      nameEn: 'Development Sample Branch (not real)',
      nameAr: '??? ?????? ??????? (??? ?????)',
      descriptionEn: 'Local development placeholder only',
      descriptionAr: '?????? ??????? ??????? ???',
      addressEn: 'Sample dev address line',
      addressAr: '????? ??????',
      cityEn: 'Sample City',
      cityAr: '????? ???????',
      latitude: '24.7135517',
      longitude: '46.6752957',
      timezone: 'Asia/Riyadh',
      isPickupEnabled: true,
      sortOrder: 0,
    },
    update: {},
  });

  for (let dayOfWeek = 0; dayOfWeek <= 6; dayOfWeek += 1) {
    await prisma.branchOpeningHour.upsert({
      where: {
        branchId_dayOfWeek: {
          branchId: branch.id,
          dayOfWeek,
        },
      },
      create: {
        branchId: branch.id,
        dayOfWeek,
        isClosed: dayOfWeek === 5,
        openTime: dayOfWeek === 5 ? null : new Date('1970-01-01T08:00:00.000Z'),
        closeTime: dayOfWeek === 5 ? null : new Date('1970-01-01T22:00:00.000Z'),
      },
      update: {},
    });
  }

  console.log(
    JSON.stringify({
      action: 'organization_seed_dev_branch',
      code: branch.code,
      id: branch.id,
      warning: 'development-only-not-real-dan-cafe-data',
    }),
  );
}

async function main(): Promise<void> {
  await seedTenantIdentity(prisma);

  for (const key of ORGANIZATION_ROLE_KEYS) {
    const meta = ROLE_SEED[key];
    const role = await prisma.role.upsert({
      where: { key },
      create: {
        key,
        nameEn: meta.nameEn,
        nameAr: meta.nameAr,
        description: meta.description,
      },
      update: {},
    });

    console.log(
      JSON.stringify({
        action: 'organization_seed_role',
        key: role.key,
        id: role.id,
      }),
    );
  }

  await seedDevelopmentBranchesIfEnabled();
  await seedDevelopmentMenuIfEnabled(prisma);
  await seedDanServicesCatalogue(prisma);
  await seedBootstrapOrganizationAdmin(prisma);
}

main()
  .then(async () => {
    await prisma.$disconnect();
    await pool.end();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    await pool.end();
    process.exit(1);
  });
