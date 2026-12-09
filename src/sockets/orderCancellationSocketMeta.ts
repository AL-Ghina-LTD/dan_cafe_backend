/** Who completed the cancellation (from trusted transaction actor). */
export const CANCELLED_BY_ACTOR = {
  customer: 'CUSTOMER',
  staff: 'STAFF',
} as const;

export type CancelledByActor =
  (typeof CANCELLED_BY_ACTOR)[keyof typeof CANCELLED_BY_ACTOR];

/** Why the order was cancelled for staff notification copy. */
export const CANCELLATION_SOURCE = {
  directCustomerCancel: 'DIRECT_CUSTOMER_CANCEL',
  approvedCustomerRequest: 'APPROVED_CUSTOMER_REQUEST',
} as const;

export type CancellationSource =
  (typeof CANCELLATION_SOURCE)[keyof typeof CANCELLATION_SOURCE];