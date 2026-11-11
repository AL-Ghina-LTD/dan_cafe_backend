export type NotificationErrorCode =
  | 'NOTIFICATION_VALIDATION_ERROR'
  | 'NOTIFICATION_TEMPLATE_NOT_FOUND'
  | 'NOTIFICATION_PREFERENCE_FORBIDDEN';

export class NotificationError extends Error {
  readonly code: NotificationErrorCode;
  readonly statusCode: number;

  constructor(code: NotificationErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'NotificationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
