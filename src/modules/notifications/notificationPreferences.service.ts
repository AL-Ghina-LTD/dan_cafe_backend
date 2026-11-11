import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import type { CustomerNotificationPreference } from '@prisma/client-organization';

import type { NotificationCategory } from './notificationCategories';
import { DEFAULT_NOTIFICATION_PREFERENCES } from './notificationCategories';

export type CustomerNotificationPreferencesPublic = {
  orderManagement: boolean;
  systemAlerts: boolean;
  loyaltyRewards: boolean;
  promotions: boolean;
  generalUpdates: boolean;
  promotionsOptedInAt: string | null;
};

function toPublic(row: CustomerNotificationPreference): CustomerNotificationPreferencesPublic {
  return {
    orderManagement: row.orderManagementEnabled,
    systemAlerts: row.systemAlertsEnabled,
    loyaltyRewards: row.loyaltyRewardsEnabled,
    promotions: row.promotionsEnabled,
    generalUpdates: row.generalUpdatesEnabled,
    promotionsOptedInAt: row.promotionsOptedInAt?.toISOString() ?? null,
  };
}

export async function ensureCustomerNotificationPreferences(
  prisma: OrganizationPrismaClient,
  customerUserId: string,
): Promise<CustomerNotificationPreference> {
  return prisma.customerNotificationPreference.upsert({
    where: { customerUserId },
    create: {
      customerUserId,
      orderManagementEnabled: DEFAULT_NOTIFICATION_PREFERENCES.order_management,
      systemAlertsEnabled: DEFAULT_NOTIFICATION_PREFERENCES.system_alerts,
      loyaltyRewardsEnabled: DEFAULT_NOTIFICATION_PREFERENCES.loyalty_rewards,
      promotionsEnabled: DEFAULT_NOTIFICATION_PREFERENCES.promotions,
      generalUpdatesEnabled: DEFAULT_NOTIFICATION_PREFERENCES.general_updates,
    },
    update: {},
  });
}

export async function getCustomerNotificationPreferences(
  prisma: OrganizationPrismaClient,
  customerUserId: string,
): Promise<CustomerNotificationPreferencesPublic> {
  const row = await ensureCustomerNotificationPreferences(prisma, customerUserId);
  return toPublic(row);
}

export function isCategoryEnabledForCustomer(
  preference: CustomerNotificationPreference,
  category: NotificationCategory,
): boolean {
  switch (category) {
    case 'order_management':
      return preference.orderManagementEnabled;
    case 'system_alerts':
      return preference.systemAlertsEnabled;
    case 'loyalty_rewards':
      return preference.loyaltyRewardsEnabled;
    case 'promotions':
      return preference.promotionsEnabled;
    case 'general_updates':
      return preference.generalUpdatesEnabled;
    default:
      return false;
  }
}

export async function updateCustomerNotificationPreferences(input: {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  patch: Partial<{
    orderManagement: boolean;
    systemAlerts: boolean;
    loyaltyRewards: boolean;
    promotions: boolean;
    generalUpdates: boolean;
  }>;
  now?: Date;
}): Promise<CustomerNotificationPreferencesPublic> {
  const now = input.now ?? new Date();
  await ensureCustomerNotificationPreferences(input.organizationPrisma, input.customerUserId);

  const data: Record<string, unknown> = {};
  if (input.patch.orderManagement !== undefined) {
    data.orderManagementEnabled = input.patch.orderManagement;
  }
  if (input.patch.systemAlerts !== undefined) {
    data.systemAlertsEnabled = input.patch.systemAlerts;
  }
  if (input.patch.loyaltyRewards !== undefined) {
    data.loyaltyRewardsEnabled = input.patch.loyaltyRewards;
  }
  if (input.patch.generalUpdates !== undefined) {
    data.generalUpdatesEnabled = input.patch.generalUpdates;
  }
  if (input.patch.promotions !== undefined) {
    data.promotionsEnabled = input.patch.promotions;
    data.promotionsOptedInAt = input.patch.promotions ? now : null;
  }

  const row = await input.organizationPrisma.customerNotificationPreference.update({
    where: { customerUserId: input.customerUserId },
    data,
  });

  return toPublic(row);
}
