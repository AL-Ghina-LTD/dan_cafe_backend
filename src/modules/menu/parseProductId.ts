import { FavouriteError } from '../favourites/errors';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseProductIdParam(raw: string): string {
  const id = raw.trim();
  if (!UUID_RE.test(id)) {
    throw new FavouriteError('VALIDATION_ERROR', 400, 'Product id must be a valid UUID');
  }
  return id;
}