import { MenuError } from '../errors';
import { readBoolean } from '../sharedInput';

export type UpsertBranchProductPayload = {
  isOffered: boolean;
  isAvailable: boolean;
};

export function parseUpsertBranchProductBody(body: unknown): UpsertBranchProductPayload {
  if (typeof body !== 'object' || body === null) {
    throw new MenuError('BRANCH_PRODUCT_INVALID_DATA', 400, 'Request body is required');
  }
  const raw = body as Record<string, unknown>;
  if (raw.isOffered === undefined) {
    throw new MenuError('BRANCH_PRODUCT_INVALID_DATA', 400, 'isOffered is required');
  }
  const isOffered = readBoolean(raw.isOffered, 'isOffered', false);
  const isAvailable =
    raw.isAvailable === undefined
      ? isOffered
      : readBoolean(raw.isAvailable, 'isAvailable', true);
  if (!isOffered && isAvailable) {
    throw new MenuError(
      'BRANCH_PRODUCT_INVALID_DATA',
      400,
      'isAvailable must be false when isOffered is false',
    );
  }
  return { isOffered, isAvailable };
}
