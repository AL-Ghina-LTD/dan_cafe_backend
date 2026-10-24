import { randomUUID } from 'node:crypto';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import type { Prisma } from '@prisma/client-organization';

import { BusinessConfigError } from './errors';
import {
  ALL_BUSINESS_CONFIG_KEYS,
  BUSINESS_CONFIG_CATEGORIES,
  BUSINESS_CONFIG_REGISTRY,
  type BusinessConfigKey,
  type BusinessConfigValueMap,
  getBusinessSettingDefinition,
  isBusinessConfigKey,
} from './registry';
import {
  coerceIncomingValue,
  parseStoredJsonValue,
  validateCoercedValue,
  valuesEqual,
} from './valueCodec';

export type BusinessSettingPublic = {
  key: BusinessConfigKey;
  label: string;
  description: string;
  type: 'boolean' | 'integer';
  value: boolean | number;
  defaultValue: boolean | number;
  editable: boolean;
  displayFormat?: 'money_minor_sar';
  minimum?: number;
};

export type BusinessSettingsCategoryPublic = {
  key: string;
  label: string;
  settings: BusinessSettingPublic[];
};

export type BusinessSettingsSnapshotPublic = {
  categories: BusinessSettingsCategoryPublic[];
};

type BusinessConfigDbClient =
  | OrganizationPrismaClient
  | Parameters<Parameters<OrganizationPrismaClient['$transaction']>[0]>[0];

export async function getBusinessSetting<K extends BusinessConfigKey>(
  organizationPrisma: BusinessConfigDbClient,
  key: K,
): Promise<BusinessConfigValueMap[K]> {
  if (!isBusinessConfigKey(key)) {
    throw new BusinessConfigError('BUSINESS_CONFIG_UNKNOWN_KEY', 400, 'Unknown configuration key');
  }
  const definition = getBusinessSettingDefinition(key);
  const row = await organizationPrisma.businessSetting.findUnique({ where: { key } });
  if (!row) {
    return definition.defaultValue as BusinessConfigValueMap[K];
  }
  return parseStoredJsonValue(key, row.valueJson) as BusinessConfigValueMap[K];
}

async function loadEffectiveValuesMap(
  organizationPrisma: OrganizationPrismaClient,
): Promise<Map<BusinessConfigKey, boolean | number>> {
  const rows = await organizationPrisma.businessSetting.findMany({
    where: { key: { in: ALL_BUSINESS_CONFIG_KEYS } },
  });
  const byKey = new Map(rows.map((row) => [row.key as BusinessConfigKey, row.valueJson]));

  const result = new Map<BusinessConfigKey, boolean | number>();
  for (const key of ALL_BUSINESS_CONFIG_KEYS) {
    const definition = getBusinessSettingDefinition(key);
    const stored = byKey.get(key);
    result.set(
      key,
      stored === undefined ? definition.defaultValue : parseStoredJsonValue(key, stored),
    );
  }
  return result;
}

function toSettingPublic(
  key: BusinessConfigKey,
  effectiveValue: boolean | number,
): BusinessSettingPublic {
  const definition = getBusinessSettingDefinition(key);
  return {
    key,
    label: definition.label,
    description: definition.description,
    type: definition.type,
    value: effectiveValue,
    defaultValue: definition.defaultValue,
    editable: definition.editable,
    displayFormat: definition.displayFormat,
    minimum: definition.minimum,
  };
}

export async function getBusinessSettingsForErp(
  organizationPrisma: OrganizationPrismaClient,
): Promise<BusinessSettingsSnapshotPublic> {
  const effective = await loadEffectiveValuesMap(organizationPrisma);

  const categories = Object.values(BUSINESS_CONFIG_CATEGORIES)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({
      key: category.key,
      label: category.label,
      settings: ALL_BUSINESS_CONFIG_KEYS.filter(
        (key) =>
          BUSINESS_CONFIG_REGISTRY[key].erpVisible &&
          BUSINESS_CONFIG_REGISTRY[key].categoryKey === category.key,
      ).map((key) => toSettingPublic(key, effective.get(key)!)),
    }))
    .filter((category) => category.settings.length > 0);

  return { categories };
}

export type BusinessSettingUpdateInput = {
  key: string;
  value: unknown;
};

export async function updateBusinessSettingsBatch(input: {
  organizationPrisma: OrganizationPrismaClient;
  updatedByUserId: string;
  settings: BusinessSettingUpdateInput[];
}): Promise<BusinessSettingsSnapshotPublic> {
  if (!input.settings.length) {
    throw new BusinessConfigError(
      'BUSINESS_CONFIG_VALIDATION_ERROR',
      400,
      'At least one setting is required',
    );
  }

  const seen = new Set<string>();
  const normalized: Array<{ key: BusinessConfigKey; value: boolean | number }> = [];

  for (const item of input.settings) {
    if (typeof item.key !== 'string' || !item.key.trim()) {
      throw new BusinessConfigError(
        'BUSINESS_CONFIG_VALIDATION_ERROR',
        400,
        'Each setting must include a key',
      );
    }
    const key = item.key.trim();
    if (!isBusinessConfigKey(key)) {
      throw new BusinessConfigError(
        'BUSINESS_CONFIG_UNKNOWN_KEY',
        400,
        `Unknown configuration key: ${key}`,
      );
    }
    if (seen.has(key)) {
      throw new BusinessConfigError(
        'BUSINESS_CONFIG_VALIDATION_ERROR',
        400,
        `Duplicate key in request: ${key}`,
      );
    }
    seen.add(key);

    const definition = getBusinessSettingDefinition(key);
    if (!definition.editable) {
      throw new BusinessConfigError(
        'BUSINESS_CONFIG_FORBIDDEN',
        403,
        `${key} cannot be updated`,
      );
    }

    const coerced = coerceIncomingValue(definition, item.value);
    const validated = validateCoercedValue(definition, coerced);
    normalized.push({ key, value: validated });
  }

  await input.organizationPrisma.$transaction(async (tx) => {
    for (const { key, value } of normalized) {
      const definition = getBusinessSettingDefinition(key);
      const existing = await tx.businessSetting.findUnique({ where: { key } });
      const previousEffective = existing
        ? parseStoredJsonValue(key, existing.valueJson)
        : definition.defaultValue;

      if (valuesEqual(previousEffective, value)) {
        continue;
      }

      await tx.businessSetting.upsert({
        where: { key },
        create: {
          key,
          valueJson: value as Prisma.InputJsonValue,
          updatedByUserId: input.updatedByUserId,
        },
        update: {
          valueJson: value as Prisma.InputJsonValue,
          updatedByUserId: input.updatedByUserId,
        },
      });

      await tx.businessConfigurationAudit.create({
        data: {
          id: randomUUID(),
          configKey: key,
          previousValueJson:
            existing === null
              ? (definition.defaultValue as Prisma.InputJsonValue)
              : (previousEffective as Prisma.InputJsonValue),
          newValueJson: value as Prisma.InputJsonValue,
          changedByUserId: input.updatedByUserId,
        },
      });
    }
  });

  return getBusinessSettingsForErp(input.organizationPrisma);
}
