import express from 'express';
import { createCorsMiddleware } from './middleware/cors/cors.middleware';
import {
  adminBranchesRoutes,
  adminCategoriesRoutes,
  adminOrdersRoutes,
  adminProductsRoutes,
  adminStaffRoutes,
  adminMembershipRoutes,
  adminReportsRoutes,
  adminDanServicesRoutes,
  adminDeveloperOtpRoutes,
  adminSettingsRoutes,
  authRoutes,
  branchesRoutes,
  mobileConfigRoutes,
  customerMembershipRoutes,
  customerDeviceTokensRoutes,
  customerNotificationPreferencesRoutes,
  customerLoyaltyRoutes,
  customerCupRewardsRoutes,
  customerOrdersRoutes,
  customerServicesRoutes,
  customerFavouritesRoutes,
  staffServicesRoutes,
  healthRoutes,
} from './routes';
import { mountSwaggerUi } from './swagger/swaggerUi';
import {
  tenantResolutionErrorHandler,
  tenantResolverMiddleware,
} from './tenant/tenantMiddleware';

const app = express();

app.use(createCorsMiddleware());

// Needed behind any reverse proxy; otherwise every client shares the proxy's IP limit.
const trustProxy = process.env.TRUST_PROXY;
if (trustProxy === 'true' || trustProxy === '1') {
  app.set('trust proxy', 1);
} else if (trustProxy && trustProxy !== 'false' && trustProxy !== '0') {
  app.set('trust proxy', trustProxy);
}

// Bulk import files exceed the default 100 KB body limit.
app.use('/api/admin/products/import', express.json({ limit: '2mb' }));
app.use(express.json());
mountSwaggerUi(app);
app.use(tenantResolverMiddleware);
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/branches', branchesRoutes);
app.use('/api/mobile-config', mobileConfigRoutes);
app.use('/api/orders', customerOrdersRoutes);
app.use('/api/membership', customerMembershipRoutes);
app.use('/api/me/device-tokens', customerDeviceTokensRoutes);
app.use('/api/me/notification-preferences', customerNotificationPreferencesRoutes);
app.use('/api/loyalty', customerLoyaltyRoutes);
app.use('/api/cup-rewards', customerCupRewardsRoutes);
app.use('/api/customer/services', customerServicesRoutes);
app.use('/api/customer/favourites', customerFavouritesRoutes);
app.use('/api/staff/services', staffServicesRoutes);
app.use('/api/admin/branches', adminBranchesRoutes);
app.use('/api/admin/orders', adminOrdersRoutes);
app.use('/api/admin/categories', adminCategoriesRoutes);
app.use('/api/admin/products', adminProductsRoutes);
app.use('/api/admin/staff', adminStaffRoutes);
app.use('/api/admin/settings', adminSettingsRoutes);
app.use('/api/admin/membership', adminMembershipRoutes);
app.use('/api/admin/reports', adminReportsRoutes);
app.use('/api/admin/dan-services', adminDanServicesRoutes);
app.use('/api/admin/developer-otp', adminDeveloperOtpRoutes);
app.use(tenantResolutionErrorHandler);

export default app;
