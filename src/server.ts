import express from 'express';
import { createCorsMiddleware } from './middleware/cors/cors.middleware';
import {
  adminBranchesRoutes,
  adminCategoriesRoutes,
  adminOrdersRoutes,
  adminProductsRoutes,
  adminStaffRoutes,
  authRoutes,
  branchesRoutes,
  customerOrdersRoutes,
  healthRoutes,
} from './routes';
import { mountSwaggerUi } from './swagger/swaggerUi';
import {
  tenantResolutionErrorHandler,
  tenantResolverMiddleware,
} from './tenant/tenantMiddleware';

const app = express();

app.use(createCorsMiddleware());

if (process.env.NODE_ENV === 'production') {
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy === 'true' || trustProxy === '1') {
    app.set('trust proxy', 1);
  } else if (trustProxy && trustProxy !== 'false' && trustProxy !== '0') {
    app.set('trust proxy', trustProxy);
  }
}

app.use(express.json());
mountSwaggerUi(app);
app.use(tenantResolverMiddleware);
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/branches', branchesRoutes);
app.use('/api/orders', customerOrdersRoutes);
app.use('/api/admin/branches', adminBranchesRoutes);
app.use('/api/admin/orders', adminOrdersRoutes);
app.use('/api/admin/categories', adminCategoriesRoutes);
app.use('/api/admin/products', adminProductsRoutes);
app.use('/api/admin/staff', adminStaffRoutes);
app.use(tenantResolutionErrorHandler);

export default app;
