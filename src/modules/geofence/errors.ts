export class GeofenceConfigError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, statusCode: number, message: string) {
    super(message);
    this.name = 'GeofenceConfigError';
    this.code = code;
    this.statusCode = statusCode;
  }
}