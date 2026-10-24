/** Staff-facing masked phone: last 4 digits visible, no full E.164 exposure. */
export function maskPhoneE164(phoneE164: string | null | undefined): string | null {
  if (!phoneE164?.trim()) {
    return null;
  }
  const digits = phoneE164.replace(/\D/g, '');
  if (digits.length < 4) {
    return '****';
  }
  const last4 = digits.slice(-4);
  return `*** *** ${last4}`;
}
