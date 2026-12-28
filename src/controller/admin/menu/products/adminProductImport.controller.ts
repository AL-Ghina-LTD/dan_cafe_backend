import type { Request, Response } from 'express';

import { sendControllerError } from '../../../../middleware/error/controllerError';
import {
  importProducts,
  validateProductImport,
} from '../../../../modules/menu/products/productImport.service';
import type { ProductImportPayload } from '../../../../schema/menu/productImport.schema';

/** Tenant and staff are set by the route's authorization middleware. */
function importInput(req: Request) {
  return {
    organizationPrisma: req.tenant!.organizationPrisma,
    staff: req.staffAuth!,
    rows: (req.body as ProductImportPayload).rows,
  };
}

export async function postAdminProductImportValidate(req: Request, res: Response): Promise<void> {
  try {
    const report = await validateProductImport(importInput(req));
    res.status(200).json({ success: true, data: { report } });
  } catch (error) {
    sendControllerError(error, res, 'postAdminProductImportValidate');
  }
}

export async function postAdminProductImport(req: Request, res: Response): Promise<void> {
  try {
    const { importedCount, report } = await importProducts(importInput(req));
    if (!report.canImport) {
      res.status(400).json({
        success: false,
        error: 'PRODUCT_IMPORT_INVALID',
        message: 'The file has problems. No products were imported.',
        data: { report },
      });
      return;
    }
    res.status(201).json({ success: true, data: { importedCount } });
  } catch (error) {
    sendControllerError(error, res, 'postAdminProductImport');
  }
}
