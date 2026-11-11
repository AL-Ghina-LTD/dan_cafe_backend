/**
 * Customer push delivery (FCM).
 * Firebase Admin is configured in `src/config/firebase.ts`.
 */
export type {
  FcmDataPayload,
  NotificationCategory,
  NotificationPreferenceSnapshot,
} from '../modules/notifications/notificationCategories';

export {
  DEFAULT_NOTIFICATION_PREFERENCES,
  ESSENTIAL_NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORIES,
  PROMOTIONS_REQUIRES_OPT_IN,
} from '../modules/notifications/notificationCategories';

export { enqueueCustomerNotification } from '../modules/notifications/enqueueCustomerNotification.service';
export type { EnqueueCustomerNotificationInput } from '../modules/notifications/enqueueCustomerNotification.service';
