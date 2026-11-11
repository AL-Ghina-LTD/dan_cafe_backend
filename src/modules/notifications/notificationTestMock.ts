/** Minimal notification outbox stub for order lifecycle unit tests. */
export function attachNotificationOutboxMockToTx(
  tx: Record<string, unknown>,
  rows: Array<Record<string, unknown>> = [],
): Array<Record<string, unknown>> {
  tx.notificationOutbox = {
    findUnique: async (args: { where: { idempotencyKey: string } }) =>
      rows.find((row) => row.idempotencyKey === args.where.idempotencyKey) ?? null,
    create: async (args: { data: Record<string, unknown> }) => {
      rows.push(args.data);
      return args.data;
    },
  };
  return rows;
}
