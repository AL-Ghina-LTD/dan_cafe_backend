/** Which OpenAPI paths appear in each Swagger surface (documentation only). */

export type SwaggerSurfaceId = 'customer' | 'erp';

/** Every path in the master spec must be listed on at least one surface. */
export const MASTER_PATH_ASSIGNMENTS: Record<string, readonly SwaggerSurfaceId[]> = {
  '/api/health': ['customer', 'erp'],

  '/api/auth/customer/otp/request': ['customer'],
  '/api/auth/customer/otp/verify': ['customer'],
  '/api/auth/me': ['customer'],
  '/api/auth/token/refresh': ['customer', 'erp'],
  '/api/auth/logout': ['customer', 'erp'],

  '/api/mobile-config': ['customer'],
  '/api/branches': ['customer'],
  '/api/branches/{id}': ['customer'],
  '/api/branches/{branchId}/menu/categories': ['customer'],
  '/api/branches/{branchId}/menu': ['customer'],
  '/api/branches/{branchId}/products/latest': ['customer'],
  '/api/branches/{branchId}/products/best-selling': ['customer'],

  '/api/membership': ['customer'],
  '/api/me/device-tokens': ['customer'],
  '/api/me/notification-preferences': ['customer'],
  '/api/loyalty': ['customer'],
  '/api/loyalty/transactions': ['customer'],
  '/api/cup-rewards': ['customer'],
  '/api/orders': ['customer'],
  '/api/orders/{orderId}': ['customer'],
  '/api/orders/{orderId}/cancel': ['customer'],
  '/api/orders/{orderId}/cancellation-request': ['customer'],

  '/api/customer/services': ['customer'],
  '/api/customer/services/business': ['customer'],
  '/api/customer/services/roastery': ['customer'],
  '/api/customer/services/crops': ['customer'],
  '/api/customer/services/crops/{id}': ['customer'],
  '/api/customer/services/hospitality': ['customer'],
  '/api/customer/services/corners': ['customer'],
  '/api/customer/services/corners/{id}': ['customer'],
  '/api/customer/services/corner-choices': ['customer'],
  '/api/customer/services/packages': ['customer'],
  '/api/customer/services/packages/{id}': ['customer'],
  '/api/customer/services/enquiries': ['customer'],
  '/api/customer/services/enquiries/{id}': ['customer'],
  '/api/customer/favourites': ['customer'],
  '/api/customer/favourites/{productId}': ['customer'],

  '/api/auth/staff/login': ['erp'],
  '/api/auth/staff/me': ['erp'],

  '/api/admin/branches': ['erp'],
  '/api/admin/branches/{id}': ['erp'],
  '/api/admin/branches/{id}/status': ['erp'],
  '/api/admin/branches/{branchId}/products': ['erp'],
  '/api/admin/branches/{branchId}/products/{productId}': ['erp'],
  '/api/admin/branches/{branchId}/stock': ['erp'],
  '/api/admin/branches/{branchId}/stock/{productId}': ['erp'],
  '/api/admin/branches/{branchId}/pickup/lookup': ['erp'],

  '/api/admin/categories': ['erp'],
  '/api/admin/categories/{id}': ['erp'],
  '/api/admin/categories/{id}/status': ['erp'],

  '/api/admin/products': ['erp'],
  '/api/admin/products/import': ['erp'],
  '/api/admin/products/import/validate': ['erp'],
  '/api/admin/products/{id}': ['erp'],
  '/api/admin/products/{id}/status': ['erp'],

  '/api/admin/orders': ['erp'],
  '/api/admin/orders/{orderId}': ['erp'],
  '/api/admin/orders/{orderId}/accept': ['erp'],
  '/api/admin/orders/{orderId}/decline': ['erp'],
  '/api/admin/orders/{orderId}/status': ['erp'],
  '/api/admin/orders/{orderId}/confirm-pickup': ['erp'],
  '/api/admin/orders/{orderId}/cancellation-request/approve': ['erp'],
  '/api/admin/orders/{orderId}/cancellation-request/reject': ['erp'],

  '/api/admin/staff': ['erp'],
  '/api/admin/staff/{staffId}': ['erp'],
  '/api/admin/staff/{staffId}/status': ['erp'],
  '/api/admin/staff/{staffId}/branches': ['erp'],

  '/api/admin/settings/business': ['erp'],
  '/api/admin/settings/business/audits': ['erp'],
  '/api/admin/settings/geofence': ['erp'],
  '/api/admin/membership/lookup': ['erp'],
  '/api/admin/reports/branch-sales': ['erp'],

  '/api/staff/services/enquiries': ['erp'],
  '/api/staff/services/enquiries/{id}': ['erp'],

  '/api/admin/developer-otp/settings': ['erp'],
  '/api/admin/developer-otp/entries': ['erp'],
  '/api/admin/developer-otp/entries/{id}': ['erp'],
  '/api/admin/developer-otp/entries/{id}/otp': ['erp'],
  '/api/admin/developer-otp/audits': ['erp'],
  '/api/admin/dan-services/roastery': ['erp'],
  '/api/admin/dan-services/crops': ['erp'],
  '/api/admin/dan-services/crops/{id}': ['erp'],
  '/api/admin/dan-services/crops/{id}/status': ['erp'],
  '/api/admin/dan-services/crops-page': ['erp'],
  '/api/admin/dan-services/corners': ['erp'],
  '/api/admin/dan-services/corners/{id}': ['erp'],
  '/api/admin/dan-services/corners/{id}/status': ['erp'],
  '/api/admin/dan-services/corner-choices': ['erp'],
  '/api/admin/dan-services/corner-choices/{id}': ['erp'],
  '/api/admin/dan-services/corner-choices/{id}/status': ['erp'],
  '/api/admin/dan-services/packages': ['erp'],
  '/api/admin/dan-services/packages/{id}': ['erp'],
  '/api/admin/dan-services/packages/{id}/status': ['erp'],
};

export function pathsForSurface(surface: SwaggerSurfaceId): string[] {
  return Object.entries(MASTER_PATH_ASSIGNMENTS)
    .filter(([, surfaces]) => surfaces.includes(surface))
    .map(([pathKey]) => pathKey)
    .sort();
}

export function surfacesForPath(pathKey: string): readonly SwaggerSurfaceId[] {
  return MASTER_PATH_ASSIGNMENTS[pathKey] ?? [];
}
