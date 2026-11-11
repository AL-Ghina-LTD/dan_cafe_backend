import { firebaseMessaging } from '../../config/firebase';
import { fcmTokenFingerprint } from '../deviceTokens/deviceTokenInput';
import { buildFirebaseSendMessage } from './fcmSendPayload';
import type { FcmMessagingPort, FcmMulticastMessage, FcmSendBatchResult } from './fcmMessaging.port';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

export class FirebaseFcmMessagingAdapter implements FcmMessagingPort {
  async sendBatch(messages: FcmMulticastMessage[]): Promise<FcmSendBatchResult> {
    if (messages.length === 0) {
      return { successCount: 0, failureCount: 0, invalidDeviceTokenRowIds: [] };
    }

    const messaging = firebaseMessaging();
    const response = await messaging.sendEach(messages.map(buildFirebaseSendMessage));

    const invalidDeviceTokenRowIds: string[] = [];
    let successCount = 0;
    let failureCount = 0;

    response.responses.forEach((entry, index) => {
      const original = messages[index];
      if (entry.success) {
        successCount += 1;
        return;
      }
      failureCount += 1;
      const code = entry.error?.code;
      if (code && INVALID_TOKEN_CODES.has(code)) {
        invalidDeviceTokenRowIds.push(original.deviceTokenRowId);
        console.info(
          `FCM invalid token revoked candidate ${fcmTokenFingerprint(original.token)} code=${code}`,
        );
      } else if (entry.error) {
        console.warn(
          `FCM send failed for ${fcmTokenFingerprint(original.token)} code=${entry.error.code}`,
        );
      }
    });

    return { successCount, failureCount, invalidDeviceTokenRowIds };
  }
}

export const defaultFcmMessagingPort: FcmMessagingPort = new FirebaseFcmMessagingAdapter();
