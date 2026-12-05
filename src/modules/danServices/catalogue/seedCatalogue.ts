import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import {
  CROP_SHARED,
  DEFAULT_CORNER_CHOICES,
  DEFAULT_CORNERS,
  DEFAULT_CROPS,
  DEFAULT_CROPS_PAGE,
  DEFAULT_PACKAGES,
  DEFAULT_ROASTERY,
  DEFAULT_ROASTERY_HOURS,
  DEFAULT_ROASTERY_HOURS_DISPLAY,
} from './defaultCatalogueSeed';

const hospitalityNoticeEn =
  'Corners and packages are sample concepts, not approved offers. Final price and availability need Dan’s confirmation.';
const hospitalityNoticeAr =
  'الكورنر والباقات مفاهيم تجريبية وليست عروضًا معتمدة. السعر النهائي والتوفر يحتاجان تأكيد دان.';
const conceptNoticeEn =
  'The concept includes corner setup and serving cups. Transport, power, water, tax and extras need a final quotation. Availability is not confirmed.';
const conceptNoticeAr =
  'يشمل المفهوم إعداد الكورنر وتقديم الأكواب. النقل والكهرباء والماء والضريبة والإضافات تحتاج عرض سعر نهائي. التوفر غير مؤكد.';

/** Idempotent seed for new tenants and migration backfill. */
export async function seedDanServicesCatalogue(
  organizationPrisma: OrganizationPrismaClient,
): Promise<void> {
  await organizationPrisma.danServiceCropsPage.upsert({
    where: { id: DEFAULT_CROPS_PAGE.id },
    create: DEFAULT_CROPS_PAGE,
    update: {},
  });

  await organizationPrisma.danServiceRoastery.upsert({
    where: { id: DEFAULT_ROASTERY.id },
    create: {
      ...DEFAULT_ROASTERY,
      latitude: new Prisma.Decimal(DEFAULT_ROASTERY.latitude),
      longitude: new Prisma.Decimal(DEFAULT_ROASTERY.longitude),
      isActive: true,
    },
    update: {},
  });

  for (const hour of DEFAULT_ROASTERY_HOURS) {
    await organizationPrisma.danServiceRoasteryHour.upsert({
      where: {
        roasteryId_day: {
          roasteryId: DEFAULT_ROASTERY.id,
          day: hour.day,
        },
      },
      create: {
        roasteryId: DEFAULT_ROASTERY.id,
        day: hour.day,
        closed: hour.closed,
        open: hour.open,
        close: hour.close,
        sortOrder: hour.sortOrder,
      },
      update: {},
    });
  }

  const existingDisplayCount = await organizationPrisma.danServiceRoasteryHoursDisplayLine.count({
    where: { roasteryId: DEFAULT_ROASTERY.id },
  });
  if (existingDisplayCount === 0) {
    for (const line of DEFAULT_ROASTERY_HOURS_DISPLAY) {
      await organizationPrisma.danServiceRoasteryHoursDisplayLine.create({
        data: {
          roasteryId: DEFAULT_ROASTERY.id,
          textEn: line.textEn,
          textAr: line.textAr,
          sortOrder: line.sortOrder,
        },
      });
    }
  }

  for (const crop of DEFAULT_CROPS) {
    await organizationPrisma.danServiceCrop.upsert({
      where: { id: crop.id },
      create: {
        ...crop,
        ...CROP_SHARED,
        packWeightKg: new Prisma.Decimal(CROP_SHARED.packWeightKg),
        price: new Prisma.Decimal(crop.price),
        isActive: true,
      },
      update: {},
    });
  }

  for (const corner of DEFAULT_CORNERS) {
    await organizationPrisma.danServiceCorner.upsert({
      where: { id: corner.id },
      create: {
        ...corner,
        price: new Prisma.Decimal(corner.price),
        currencyCode: 'SAR',
        illustrative: true,
        isActive: true,
      },
      update: {},
    });
  }

  for (const choice of DEFAULT_CORNER_CHOICES) {
    await organizationPrisma.danServiceCornerChoice.upsert({
      where: { id: choice.id },
      create: {
        id: choice.id,
        nameEn: choice.nameEn,
        nameAr: choice.nameAr,
        priced: choice.priced,
        price: choice.price === null ? null : new Prisma.Decimal(choice.price),
        currencyCode: choice.priced ? 'SAR' : null,
        sortOrder: choice.sortOrder,
        isActive: true,
      },
      update: {},
    });
  }

  for (const pkg of DEFAULT_PACKAGES) {
    await organizationPrisma.danServicePackage.upsert({
      where: { id: pkg.id },
      create: {
        id: pkg.id,
        nameEn: pkg.nameEn,
        nameAr: pkg.nameAr,
        cups: pkg.cups,
        hours: pkg.hours,
        baristas: pkg.baristas,
        cornerId: pkg.cornerId,
        price: new Prisma.Decimal(pkg.price),
        currencyCode: 'SAR',
        illustrative: true,
        noticeEn: hospitalityNoticeEn,
        noticeAr: hospitalityNoticeAr,
        conceptNoticeEn,
        conceptNoticeAr,
        sortOrder: pkg.sortOrder,
        isActive: true,
      },
      update: {},
    });
  }
}