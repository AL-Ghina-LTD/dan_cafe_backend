/** Category/name tokens treated as bakery/pastry for event drink filtering. */
export const BAKERY_EXCLUSION_TOKENS = [
  'bakery',
  'pastry',
  'dessert',
  'cake',
  'sweet',
  'croissant',
  'cookie',
  'مخبز',
  'مخبوز',
  'حلويات',
  'كيك',
  'معجن',
  'بيكري',
  'حلى',
  'الحلي',
] as const;

export function textLooksLikeBakery(...parts: Array<string | null | undefined>): boolean {
  const haystack = parts
    .filter((p): p is string => typeof p === 'string' && p.length > 0)
    .join(' ')
    .toLowerCase();
  if (!haystack) return false;
  return BAKERY_EXCLUSION_TOKENS.some((token) => haystack.includes(token.toLowerCase()));
}

export function normalizeExcludeCategoryCodes(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  const list = Array.isArray(raw) ? raw : [raw];
  const codes = list
    .map((v) => String(v).trim())
    .filter((v) => v.length > 0);
  return codes.length > 0 ? codes : undefined;
}
