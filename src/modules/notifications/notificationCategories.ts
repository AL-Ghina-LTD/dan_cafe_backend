/**
 * Central notification categories for future FCM data payloads.
 * Phase 1: type definitions only — no delivery or preference storage yet.
 */

export const NOTIFICATION_CATEGORIES = [
  'order_management',
  'promotions',
  'loyalty_rewards',
  'general_updates',
  'system_alerts',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** Categories that may be sent without marketing opt-in. */
export const ESSENTIAL_NOTIFICATION_CATEGORIES: ReadonlySet<NotificationCategory> = new Set([
  'order_management',
  'system_alerts',
]);

/** Promotions require explicit customer opt-in before delivery (future preference layer). */
export const PROMOTIONS_REQUIRES_OPT_IN = true;

/**
 * Future FCM `data` payload keys (all string values per FCM rules).
 */
export type FcmDataPayload = {
  type: NotificationCategory;
  event: string;
  entityType?: string;
  entityId?: string;
  orderId?: string;
  title: string;
  body: string;
};

export type NotificationPreferenceSnapshot = Record<NotificationCategory, boolean>;

/** Default preference snapshot when no user record exists (recommendation — not persisted in Phase 1). */
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferenceSnapshot = {
  order_management: true,
  system_alerts: true,
  loyalty_rewards: true,
  general_updates: false,
  promotions: false,
};
