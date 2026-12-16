import { Prisma, type PrismaClient } from '@prisma/client-organization';

const DEV_BRANCH_CODE = 'DEV-SAMPLE-01';

const DEV_CATEGORY = {
  code: 'DEV-CAT-DRINKS',
  nameEn: 'Development Drinks (sample)',
  nameAr: 'مشروبات تجريبية (عينة)',
  descriptionEn: 'Placeholder menu category for local/dev only — not real Dan Cafe menu data.',
  descriptionAr: 'فئة قائمة تجريبية للتطوير فقط — ليست بيانات دان كافيه الحقيقية.',
  sortOrder: 0,
} as const;

const DEV_PRODUCTS = [
  {
    code: 'DEV-DRINK-ESPRESSO',
    nameEn: 'Sample Espresso',
    nameAr: 'إسبريسو تجريبي',
    descriptionEn: 'Dev sample product.',
    descriptionAr: 'منتج تجريبي للتطوير.',
    price: '12.00',
    sortOrder: 0,
  },
  {
    code: 'DEV-DRINK-LATTE',
    nameEn: 'Sample Latte',
    nameAr: 'لاتيه تجريبي',
    descriptionEn: 'Dev sample product.',
    descriptionAr: 'منتج تجريبي للتطوير.',
    price: '18.00',
    sortOrder: 1,
  },
  {
    code: 'DEV-DRINK-CAPPUCCINO',
    nameEn: 'Sample Cappuccino',
    nameAr: 'كابتشينو تجريبي',
    descriptionEn: 'Dev sample product.',
    descriptionAr: 'منتج تجريبي للتطوير.',
    price: '16.00',
    sortOrder: 2,
  },
] as const;

const DEV_STOCK_QUANTITY = 100;

/**
 * Sample café menu for {@link DEV_BRANCH_CODE}. Idempotent upserts on stable codes.
 * Not real Dan Cafe catalogue data — for dev / Flutter testing only.
 */
export async function seedDevelopmentMenuIfEnabled(prisma: PrismaClient): Promise<void> {
  if (process.env.ORGANIZATION_SEED_DEV_MENU !== 'true') {
    console.log(
      JSON.stringify({
        action: 'organization_seed_dev_menu_skipped',
        reason: 'Set ORGANIZATION_SEED_DEV_MENU=true with DEV-SAMPLE-01 branch',
      }),
    );
    return;
  }

  const branch = await prisma.branch.findUnique({
    where: { code: DEV_BRANCH_CODE },
    select: { id: true, code: true },
  });

  if (!branch) {
    console.log(
      JSON.stringify({
        action: 'organization_seed_dev_menu_skipped',
        reason: `Branch ${DEV_BRANCH_CODE} missing — set ORGANIZATION_SEED_DEV_BRANCHES=true first`,
      }),
    );
    return;
  }

  const category = await prisma.category.upsert({
    where: { code: DEV_CATEGORY.code },
    create: {
      code: DEV_CATEGORY.code,
      nameEn: DEV_CATEGORY.nameEn,
      nameAr: DEV_CATEGORY.nameAr,
      descriptionEn: DEV_CATEGORY.descriptionEn,
      descriptionAr: DEV_CATEGORY.descriptionAr,
      sortOrder: DEV_CATEGORY.sortOrder,
      isActive: true,
    },
    update: {
      nameEn: DEV_CATEGORY.nameEn,
      nameAr: DEV_CATEGORY.nameAr,
      isActive: true,
    },
  });

  console.log(
    JSON.stringify({
      action: 'organization_seed_dev_menu_category',
      code: category.code,
      id: category.id,
      warning: 'development-only-not-real-dan-cafe-data',
    }),
  );

  for (const item of DEV_PRODUCTS) {
    const product = await prisma.product.upsert({
      where: { code: item.code },
      create: {
        categoryId: category.id,
        code: item.code,
        nameEn: item.nameEn,
        nameAr: item.nameAr,
        descriptionEn: item.descriptionEn,
        descriptionAr: item.descriptionAr,
        price: new Prisma.Decimal(item.price),
        sortOrder: item.sortOrder,
        isActive: true,
      },
      update: {
        categoryId: category.id,
        nameEn: item.nameEn,
        nameAr: item.nameAr,
        price: new Prisma.Decimal(item.price),
        isActive: true,
      },
    });

    const branchProduct = await prisma.branchProduct.upsert({
      where: {
        branchId_productId: {
          branchId: branch.id,
          productId: product.id,
        },
      },
      create: {
        branchId: branch.id,
        productId: product.id,
        isAvailable: true,
      },
      update: {
        isAvailable: true,
      },
    });

    await prisma.branchProductStock.upsert({
      where: { branchProductId: branchProduct.id },
      create: {
        branchProductId: branchProduct.id,
        quantity: DEV_STOCK_QUANTITY,
      },
      update: {
        quantity: DEV_STOCK_QUANTITY,
      },
    });

    console.log(
      JSON.stringify({
        action: 'organization_seed_dev_menu_product',
        productCode: product.code,
        productId: product.id,
        branchProductId: branchProduct.id,
        branchCode: branch.code,
        warning: 'development-only-not-real-dan-cafe-data',
      }),
    );
  }
}