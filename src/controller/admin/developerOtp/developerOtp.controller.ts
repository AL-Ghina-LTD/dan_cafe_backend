import type { Request, Response } from 'express';

import { AuthError } from '../../../modules/auth/errors';
import {
  changeDeveloperOtp,
  createDeveloperOtpEntry,
  deleteDeveloperOtpEntry,
  getDeveloperOtpSettings,
  listDeveloperOtpAudits,
  listDeveloperOtpEntries,
  setDeveloperOtpEnabled,
  updateDeveloperOtpEntry,
  type DeveloperOtpAdminContext,
} from '../../../modules/developerOtp/developerOtp.service';
import { sendControllerError } from '../../../middleware/error/controllerError';

function adminContext(req: Request): DeveloperOtpAdminContext {
  if (!req.tenant) {
    throw new AuthError('AUTH_TENANT_REQUIRED', 500, 'Tenant context is required');
  }
  if (!req.staffAuth?.isOrganizationAdmin) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Organization administrator access is required');
  }
  return {
    organizationPrisma: req.tenant.organizationPrisma,
    organizationId: req.tenant.organizationId,
    actorUserId: req.staffAuth.userId,
    ipAddress: req.ip?.trim() || null,
  };
}

function handler(
  name: string,
  run: (context: DeveloperOtpAdminContext, req: Request) => Promise<unknown>,
  status = 200,
) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      const data = await run(adminContext(req), req);
      res.status(status).json({ success: true, data });
    } catch (error) {
      sendControllerError(error, res, name);
    }
  };
}

const entryId = (req: Request): string => String(req.params.id);

export const getAdminDeveloperOtpSettings = handler('getAdminDeveloperOtpSettings', (context) =>
  getDeveloperOtpSettings(context.organizationPrisma),
);

export const putAdminDeveloperOtpSettings = handler('putAdminDeveloperOtpSettings', (context, req) =>
  setDeveloperOtpEnabled(context, (req.body as { enabled: boolean }).enabled),
);

export const getAdminDeveloperOtpEntries = handler('getAdminDeveloperOtpEntries', (context) =>
  listDeveloperOtpEntries(context.organizationPrisma),
);

export const postAdminDeveloperOtpEntry = handler(
  'postAdminDeveloperOtpEntry',
  async (context, req) => ({ entry: await createDeveloperOtpEntry(context, req.body) }),
  201,
);

export const patchAdminDeveloperOtpEntry = handler(
  'patchAdminDeveloperOtpEntry',
  async (context, req) => ({
    entry: await updateDeveloperOtpEntry(context, entryId(req), req.body),
  }),
);

export const putAdminDeveloperOtpEntryOtp = handler(
  'putAdminDeveloperOtpEntryOtp',
  async (context, req) => ({
    entry: await changeDeveloperOtp(context, entryId(req), (req.body as { otp: string }).otp),
  }),
);

export const deleteAdminDeveloperOtpEntry = handler('deleteAdminDeveloperOtpEntry', (context, req) =>
  deleteDeveloperOtpEntry(context, entryId(req)),
);

export const getAdminDeveloperOtpAudits = handler('getAdminDeveloperOtpAudits', (context, req) => {
  const query = req.query as { page?: string | number; limit?: string | number };
  return listDeveloperOtpAudits(context.organizationPrisma, {
    page: Number(query.page ?? 1),
    limit: Number(query.limit ?? 20),
  });
});
