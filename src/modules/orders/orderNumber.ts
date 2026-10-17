import { DateTime } from 'luxon';
import type { Prisma } from '@prisma/client-organization';

type Tx = Prisma.TransactionClient;

export async function allocateOrderNumber(
  tx: Tx,
  branchTimezone: string,
  now: Date,
): Promise<string> {
  const local = DateTime.fromJSDate(now, { zone: 'utc' }).setZone(branchTimezone);
  if (!local.isValid) {
    throw new Error('Invalid branch timezone for order number');
  }

  const sequenceDate = local.toISODate();
  if (!sequenceDate) {
    throw new Error('Could not derive branch-local sequence date');
  }

  const rows = await tx.$queryRaw<Array<{ last_value: number }>>`
    INSERT INTO order_number_daily_sequences (sequence_date, last_value, updated_at)
    VALUES (${sequenceDate}::date, 1, NOW())
    ON CONFLICT (sequence_date)
    DO UPDATE SET
      last_value = order_number_daily_sequences.last_value + 1,
      updated_at = NOW()
    RETURNING last_value
  `;

  const lastValue = rows[0]?.last_value;
  if (typeof lastValue !== 'number') {
    throw new Error('Order number sequence failed');
  }

  const yy = String(local.year).slice(-2);
  const mm = String(local.month).padStart(2, '0');
  const dd = String(local.day).padStart(2, '0');
  const suffix = String(lastValue).padStart(6, '0');
  return `DC-${yy}${mm}${dd}-${suffix}`;
}
