import type { FcmMulticastMessage } from './fcmMessaging.port';

/** Must match Flutter `PushConstants.androidChannelId` and Android native channel. */
export const ANDROID_ORDER_NOTIFICATION_CHANNEL_ID = 'dan_cafe_order_updates_v2';

export function buildFirebaseSendMessage(message: FcmMulticastMessage) {
  return {
    token: message.token,
    notification: {
      title: message.title,
      body: message.body,
    },
    data: message.data,
    android: {
      priority: 'high' as const,
      notification: {
        channelId: ANDROID_ORDER_NOTIFICATION_CHANNEL_ID,
        sound: 'default',
        defaultSound: true,
        defaultVibrateTimings: true,
        visibility: 'public' as const,
        priority: 'high' as const,
      },
    },
    apns: {
      headers: {
        'apns-priority': '10',
      },
      payload: {
        aps: {
          sound: 'default',
        },
      },
    },
  };
}
