export type FcmMulticastMessage = {
  token: string;
  deviceTokenRowId: string;
  title: string;
  body: string;
  data: Record<string, string>;
  platform: 'android' | 'ios';
};

export type FcmSendBatchResult = {
  successCount: number;
  failureCount: number;
  invalidDeviceTokenRowIds: string[];
};

export interface FcmMessagingPort {
  sendBatch(messages: FcmMulticastMessage[]): Promise<FcmSendBatchResult>;
}
