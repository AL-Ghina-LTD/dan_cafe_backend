import {
  BranchAcceptanceStatus,
  OrderStatus,
  OrganizationUserStatus,
  PaymentStatus,
  Prisma,
  type PrismaClient,
} from '@prisma/client-organization';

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

const DEV_BEST_SELLING_ORDER_NUMBER = 'DEV-BS-SEED-001';
const DEV_BEST_SELLING_CUSTOMER_PHONE = '+966512349999';

/** Units sold per dev sample product (drives best-selling API on empty real sales). */
const DEV_BEST_SELLING_QUANTITIES: Record<(typeof DEV_PRODUCTS)[number]['code'], number> = {
  'DEV-DRINK-LATTE': 12,
  'DEV-DRINK-CAPPUCCINO': 7,
  'DEV-DRINK-ESPRESSO': 3,
};

function priceToMinor(price: string): number {
  return Math.round(Number(price) * 100);
}

async function seedDevelopmentBestSellingHistory(
  prisma: PrismaClient,
  branch: {
    id: string;
    code: string;
    nameEn: string;
    nameAr: string;
    timezone: string;
  },
  productsByCode: Map<string, { id: string; code: string; nameEn: string; nameAr: string; price: Prisma.Decimal }>,
): Promise<void> {
  const existingOrder = await prisma.order.findUnique({
    where: { orderNumber: DEV_BEST_SELLING_ORDER_NUMBER },
    select: { id: true },
  });
  if (existingOrder) {
    console.log(
      JSON.stringify({
        action: 'organization_seed_dev_best_selling_skipped',
        orderNumber: DEV_BEST_SELLING_ORDER_NUMBER,
        reason: 'already_exists',
      }),
    );
    return;
  }

  const customerRole = await prisma.role.findUnique({
    where: { key: 'CUSTOMER' },
    select: { id: true },
  });
  if (!customerRole) {
    console.log(
      JSON.stringify({
        action: 'organization_seed_dev_best_selling_skipped',
        reason: 'CUSTOMER role missing',
      }),
    );
    return;
  }

  let customer = await prisma.organizationUser.findFirst({
    where: { phoneE164: DEV_BEST_SELLING_CUSTOMER_PHONE, deletedAt: null },
    select: { id: true },
  });
  if (!customer) {
    customer = await prisma.organizationUser.create({
      data: {
        phoneE164: DEV_BEST_SELLING_CUSTOMER_PHONE,
        fullName: 'Dev Best-Selling Sample Customer',
        status: OrganizationUserStatus.ACTIVE,
        phoneVerifiedAt: new Date(),
      },
      select: { id: true },
    });
  }

  await prisma.userRole.upsert({
    where: {
      userId_roleId: {
        userId: customer.id,
        roleId: customerRole.id,
      },
    },
    create: {
      userId: customer.id,
      roleId: customerRole.id,
    },
    update: {},
  });

  const lineSpecs = DEV_PRODUCTS.map((item) => {
    const product = productsByCode.get(item.code);
    if (!product) {
      throw new Error(`Missing dev product ${item.code} for best-selling seed`);
    }
    const quantity = DEV_BEST_SELLING_QUANTITIES[item.code];
    const unitPriceAmountMinor = priceToMinor(item.price);
    return {
      product,
      quantity,
      unitPriceAmountMinor,
      lineTotalAmountMinor: unitPriceAmountMinor * quantity,
    };
  });

  const subtotalAmountMinor = lineSpecs.reduce((sum, line) => sum + line.lineTotalAmountMinor, 0);
  const now = new Date();
  const pickupAt = new Date(now.getTime() + 60 * 60 * 1000);

  const order = await prisma.order.create({
    data: {
      orderNumber: DEV_BEST_SELLING_ORDER_NUMBER,
      customerUserId: customer.id,
      branchId: branch.id,
      status: OrderStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      branchAcceptanceStatus: BranchAcceptanceStatus.ACCEPTED,
      branchAcceptedAt: now,
      paidAt: now,
      currencyCode: 'SAR',
      subtotalAmountMinor,
      totalAmountMinor: subtotalAmountMinor,
      pickupAt,
      branchTimezone: branch.timezone,
      branchCode: branch.code,
      branchNameEn: branch.nameEn,
      branchNameAr: branch.nameAr,
      items: {
        create: lineSpecs.map((line, sortOrder) => ({
          productId: line.product.id,
          productCode: line.product.code,
          productNameEn: line.product.nameEn,
          productNameAr: line.product.nameAr,
          unitPriceAmountMinor: line.unitPriceAmountMinor,
          quantity: line.quantity,
          lineTotalAmountMinor: line.lineTotalAmountMinor,
          sortOrder,
        })),
      },
    },
    select: { id: true },
  });

  console.log(
    JSON.stringify({
      action: 'organization_seed_dev_best_selling_order',
      orderId: order.id,
      orderNumber: DEV_BEST_SELLING_ORDER_NUMBER,
      warning: 'development-only-not-real-dan-cafe-data',
    }),
  );
}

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
    select: {
      id: true,
      code: true,
      nameEn: true,
      nameAr: true,
      timezone: true,
    },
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

  const productsByCode = new Map<
    string,
    { id: string; code: string; nameEn: string; nameAr: string; price: Prisma.Decimal }
  >();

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

    productsByCode.set(product.code, {
      id: product.id,
      code: product.code,
      nameEn: product.nameEn,
      nameAr: product.nameAr,
      price: product.price,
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

  await seedDevelopmentBestSellingHistory(prisma, branch, productsByCode);
}