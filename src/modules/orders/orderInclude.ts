export const orderDetailInclude = {
  items: true,
  statusEvents: { orderBy: { createdAt: 'asc' as const } },
  cancellationRequest: true,
};
