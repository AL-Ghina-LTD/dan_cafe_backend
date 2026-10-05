export type TenantErrorCode =
  | 'TENANT_IDENTIFIER_REQUIRED'
  | 'TENANT_NOT_FOUND'
  | 'TENANT_DOMAIN_DISABLED'
  | 'TENANT_ORGANIZATION_INACTIVE'
  | 'TENANT_DATABASE_NOT_CONFIGURED'
  | 'TENANT_RESOLUTION_FAILED';

export class TenantResolutionError extends Error {
  readonly code: TenantErrorCode;
  readonly statusCode: number;
  readonly exposeMessage: boolean;

  constructor(
    code: TenantErrorCode,
    statusCode: number,
    message: string,
    options?: { exposeMessage?: boolean },
  ) {
    super(message);
    this.name = 'TenantResolutionError';
    this.code = code;
    this.statusCode = statusCode;
    this.exposeMessage = options?.exposeMessage ?? true;
  }
}
