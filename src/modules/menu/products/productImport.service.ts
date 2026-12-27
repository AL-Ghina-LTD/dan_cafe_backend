import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { Prisma } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import type { ProductImportRow } from '../../../schema/menu/productImport.schema';
import { MenuError } from '../errors';
import { assertCanWriteMasterMenu } from '../menuAccess';
import { analyzeProductImport, type ProductImportReport } from './productImport';

type ProductImportInput = {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  rows: ProductImportRow[];
};

export type ProductImportResult = { importedCount: number; report: ProductImportReport };

/** Checks the file for the preview. Writes nothing. */
export async function validateProductImport(
  input: ProductImportInput,
): Promise<ProductImportReport> {
  assertCanWriteMasterMenu(input.staff);
  return (await analyzeProductImport(input.organizationPrisma, input.rows)).report;
}

/**
 * Creates every product or none. Rows are checked again here because the menu may have changed
 * since the preview. `importedCount` is 0 when the report has problems.
 */
export async function importProducts(input: ProductImportInput): Promise<ProductImportResult> {
  assertCanWriteMasterMenu(input.staff);
  try {
    return await input.organizationPrisma.$transaction(
      async (tx) => {
        const { report, products } = await analyzeProductImport(tx, input.rows);
        if (!report.canImport) {
          return { importedCount: 0, report };
        }
        const { count } = await tx.product.createMany({ data: products });
        return { importedCount: count, report };
      },
      { timeout: 15_000 },
    );
  } catch (error) {
    // A simultaneous import won the race; the unique code constraint rolled this one back.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new MenuError(
        'PRODUCT_CODE_ALREADY_EXISTS',
        409,
        'Some of these product codes were just added. Nothing was imported by this request.',
      );
    }
    throw error;
  }
}
