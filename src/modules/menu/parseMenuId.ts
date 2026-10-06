import { MenuError } from './errors';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseMenuIdParam(raw: string, label = 'id'): string {
  const id = raw.trim();
  if (!UUID_RE.test(id)) {
    throw new MenuError('VALIDATION_ERROR', 400, `${label} must be a valid UUID`);
  }
  return id;
}
