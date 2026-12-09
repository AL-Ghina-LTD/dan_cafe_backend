import { randomUUID } from 'node:crypto';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { BranchStatus, OrderStatus, type Prisma } from '@prisma/client-organization';

import { assertCustomerSessionUser } from '../../auth/session/assertCustomerSessionUser';
import { ORGANIZATION_ROLE_KEYS } from '../../auth/roles/organizationRoleKeys';
import { parseBranchIdParam } from '../../branches/parseBranchId';
import { buildCreateOrderFingerprint } from '../idempotency';
import { mergeOrderLines } from '../mergeOrderLines';
import { decimalPriceToMinorUnits } from '../money';
import { OrderError } from '../errors';
import { toCustomerOrderPublic, type OrderCustomerPublic } from '../orderDto';
import { allocateOrderNumber } from '../orderNumber';
import {
  defaultOrderPaymentSettlement,
  type OrderPaymentSettlementPort,
} from '../payment/orderPaymentSettlement.port';
import { validatePickupAt } from '../pickupSchedule';
import { loadLoyaltyRedemptionConfig } from '../../loyalty/loyaltyRedemptionConfig';
import { validateRedemptionPoints } from '../../loyalty/loyaltyRedemptionCalc';
import { redeemPointsForOrder } from '../../loyalty/redeemPointsForOrder.service';
import { ensureCustomerLoyaltyWallet } from '../../loyalty/wallet.service';
import { loadCupRewardConfig } from '../../cupRewards/cupRewardConfig';
import { redeemCupRewardForOrder } from '../../cupRewards/redeemCupRewardForOrder.service';
import { resolveCupRewardRedemption } from '../../cupRewards/validateCupRewardRedemption';
import { createPickupQrTokenPair } from '../pickup/pickupQrToken';
import { enqueueOrderCustomerNotification } from '../../notifications/enqueueOrderCustomerNotification.service';
import { ORDER_NOTIFICATION_EVENTS } from '../../notifications/orderNotificationEvents';
import { emitOrderSocketAfterCommit } from '../orderSocketAfterCommit';
import { ORDER_SOCKET_EVENTS } from '../../../sockets/orderSocketEvents';

const orderInclude = {
  items: true,
  statusEvents: { orderBy: { createdAt: 'asc' as const } },
  cancellationRequest: true,
};

export type CreateOrderInput = {
  organizationPrisma: OrganizationPrismaClient;
  organizationId?: string;
  customerUserId: string;
  idempotencyKey: string;
  branchId: string;
  pickupAt: string;
  items: Array<{ productId: string; quantity: number }>;
  customerNote?: string | null;
  loyaltyPointsToRedeem?: number;
  useCupReward?: boolean;
  now?: Date;
  paymentSettlement?: OrderPaymentSettlementPort;
};

export type CreateOrderResult = {
  order: OrderCustomerPublic;
  created: boolean;
};

export async function createCustomerOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const now = input.now ?? new Date();
  const settlement = input.paymentSettlement ?? defaultOrderPaymentSettlement;
  const branchId = parseBranchIdParam(input.branchId);
  const mergedLines = mergeOrderLines(input.items);

  const loyaltyPointsToRedeem = input.loyaltyPointsToRedeem ?? 0;
  const useCupReward = input.useCupReward ?? false;

  const fingerprint = buildCreateOrderFingerprint({
    branchId,
    pickupAt: input.pickupAt,
    items: mergedLines,
    customerNote: input.customerNote,
    loyaltyPointsToRedeem,
    useCupReward,
  });

  const result = await input.organizationPrisma.$transaction(async (tx) => {
    await assertCustomerSessionUser(tx, input.customerUserId, now);

    const existingKey = await tx.orderCreateIdempotencyKey.findUnique({
      where: {
        customerUserId_idempotencyKey: {
          customerUserId: input.customerUserId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: { order: { include: orderInclude } },
    });

    if (existingKey) {
      if (existingKey.requestFingerprint !== fingerprint) {
        throw new OrderError(
          'ORDER_IDEMPOTENCY_KEY_REUSE_CONFLICT',
          409,
          'Idempotency-Key was already used with a different request body',
        );
      }
      return { order: toCustomerOrderPublic(existingKey.order, now), created: false };
    }

    const branch = await tx.branch.findUnique({
      where: { id: branchId },
      include: { openingHours: true },
    });

    if (!branch) {
      throw new OrderError('ORDER_BRANCH_NOT_FOUND', 404, 'Branch not found');
    }
    if (branch.status !== BranchStatus.ACTIVE) {
      throw new OrderError('ORDER_BRANCH_INACTIVE', 400, 'Branch is not active');
    }
    if (!branch.isPickupEnabled) {
      throw new OrderError('ORDER_PICKUP_DISABLED', 400, 'Pickup is not enabled for this branch');
    }

    const pickupAt = validatePickupAt({
      pickupAtIso: input.pickupAt,
      branchTimezone: branch.timezone,
      openingHours: branch.openingHours,
      now,
    });

    const productIds = mergedLines.map((line) => line.productId);
    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      include: { category: { select: { isActive: true } } },
    });

    if (products.length !== productIds.length) {
      throw new OrderError('ORDER_PRODUCT_NOT_FOUND', 400, 'One or more products were not found');
    }

    const productById = new Map(products.map((p) => [p.id, p]));

    const branchProducts = await tx.branchProduct.findMany({
      where: { branchId, productId: { in: productIds } },
    });
    const branchProductByProductId = new Map(branchProducts.map((bp) => [bp.productId, bp]));

    let subtotalMinor = 0;
    const lineRows: Array<{
      productId: string;
      productCode: string;
      productNameEn: string;
      productNameAr: string;
      unitPriceAmountMinor: number;
      quantity: number;
      lineTotalAmountMinor: number;
      sortOrder: number;
    }> = [];

    mergedLines.forEach((line, index) => {
      const product = productById.get(line.productId);
      if (!product || !product.isActive || !product.category.isActive) {
        throw new OrderError('ORDER_PRODUCT_INACTIVE', 400, 'One or more products are not available');
      }

      const offering = branchProductByProductId.get(line.productId);
      if (!offering || !offering.isAvailable) {
        throw new OrderError(
          'ORDER_PRODUCT_UNAVAILABLE',
          400,
          'One or more products are unavailable at this branch',
        );
      }

      const unitMinor = decimalPriceToMinorUnits(product.price);
      const lineTotal = unitMinor * line.quantity;
      subtotalMinor += lineTotal;

      lineRows.push({
        productId: product.id,
        productCode: product.code,
        productNameEn: product.nameEn,
        productNameAr: product.nameAr,
        unitPriceAmountMinor: unitMinor,
        quantity: line.quantity,
        lineTotalAmountMinor: lineTotal,
        sortOrder: index,
      });
    });

    const cupConfig = await loadCupRewardConfig(tx);
    const cupRedemption = await resolveCupRewardRedemption(tx, {
      useCupReward,
      config: cupConfig,
      branchCupRewardsEnabled: branch.cupRewardsEnabled,
      customerUserId: input.customerUserId,
      orderSubtotalMinor: subtotalMinor,
    });
    const cupRewardDiscountMinor = cupRedemption?.discountMinor ?? 0;
    const subtotalAfterCupMinor = subtotalMinor - cupRewardDiscountMinor;

    const redemptionConfig = await loadLoyaltyRedemptionConfig(tx);
    await ensureCustomerLoyaltyWallet(tx, input.customerUserId);
    const wallet = await tx.customerLoyaltyWallet.findUnique({
      where: { customerUserId: input.customerUserId },
      select: { pointsBalance: true },
    });
    const pointsBalance = wallet?.pointsBalance ?? 0;

    const { pointsRedeemed, discountMinor } = validateRedemptionPoints({
      loyaltyPointsToRedeem,
      pointsBalance,
      orderSubtotalMinor: subtotalAfterCupMinor,
      config: redemptionConfig,
    });

    const totalAmountMinor = subtotalAfterCupMinor - discountMinor;
    const redemptionSnapshot =
      pointsRedeemed > 0
        ? {
            pointsPerBlock: redemptionConfig.pointsPerBlock,
            valueMinorPerBlock: redemptionConfig.valueMinorPerBlock,
          }
        : null;

    const paymentFields = settlement.settlementForNewOrder(now);
    const orderNumber = await allocateOrderNumber(tx, branch.timezone, now);
    const orderId = randomUUID();
    const pickupQr = createPickupQrTokenPair();

    const order = await tx.order.create({
      data: {
        id: orderId,
        orderNumber,
        customerUserId: input.customerUserId,
        branchId,
        status: OrderStatus.PENDING,
        paymentStatus: paymentFields.paymentStatus,
        branchAcceptanceStatus: paymentFields.branchAcceptanceStatus,
        branchResponseDeadlineAt: paymentFields.branchResponseDeadlineAt,
        paidAt: paymentFields.paidAt,
        currencyCode: 'SAR',
        subtotalAmountMinor: subtotalMinor,
        totalAmountMinor,
        cupRewardUsed: Boolean(cupRedemption),
        cupRewardDiscountMinor,
        ...(cupRedemption
          ? {
              cupRewardGrantId: cupRedemption.grantId,
              cupRewardValueMinor: cupRedemption.rewardValueMinor,
              cupRewardConfigSnapshotJson:
                cupRedemption.configSnapshotJson as Prisma.InputJsonValue,
            }
          : {}),
        loyaltyPointsRedeemed: pointsRedeemed,
        loyaltyDiscountMinor: discountMinor,
        ...(redemptionSnapshot
          ? {
              loyaltyRedemptionConfigSnapshotJson:
                redemptionSnapshot as Prisma.InputJsonValue,
            }
          : {}),
        pickupAt,
        branchTimezone: branch.timezone,
        branchCode: branch.code,
        branchNameEn: branch.nameEn,
        branchNameAr: branch.nameAr,
        customerNote: input.customerNote?.trim() || null,
        pickupQrToken: pickupQr.token,
        pickupQrTokenHash: pickupQr.tokenHash,
        items: {
          create: lineRows,
        },
        statusEvents: {
          create: {
            fromStatus: null,
            toStatus: OrderStatus.PENDING,
            actorUserId: input.customerUserId,
            actorRoleKey: ORGANIZATION_ROLE_KEYS.CUSTOMER,
            note: 'Order created',
          },
        },
        idempotencyKey: {
          create: {
            customerUserId: input.customerUserId,
            idempotencyKey: input.idempotencyKey,
            requestFingerprint: fingerprint,
          },
        },
      },
      include: orderInclude,
    });

    if (cupRedemption) {
      await redeemCupRewardForOrder(tx, {
        orderId,
        customerUserId: input.customerUserId,
        config: cupConfig,
        grantId: cupRedemption.grantId,
        rewardValueMinor: cupRedemption.rewardValueMinor,
        discountMinor: cupRedemption.discountMinor,
      });
    }

    if (pointsRedeemed > 0 && redemptionSnapshot) {
      await redeemPointsForOrder(tx, {
        orderId,
        customerUserId: input.customerUserId,
        pointsRedeemed,
        discountMinor,
        snapshot: redemptionSnapshot,
      });
    }

    await enqueueOrderCustomerNotification({
      db: tx,
      customerUserId: order.customerUserId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      event: ORDER_NOTIFICATION_EVENTS.placed,
      now,
    });

    return {
      order: toCustomerOrderPublic(order, now),
      created: true,
      orderId: order.id,
      branchId: order.branchId,
      customerUserId: order.customerUserId,
    };
  });

  if (result.created && input.organizationId) {
    emitOrderSocketAfterCommit({
      organizationId: input.organizationId,
      orderId: result.orderId!,
      branchId: result.branchId!,
      customerUserId: result.customerUserId!,
      event: ORDER_SOCKET_EVENTS.placed,
      occurredAt: now,
      orderNumber: result.order.orderNumber,
    });
  }

  return { order: result.order, created: result.created };
}
