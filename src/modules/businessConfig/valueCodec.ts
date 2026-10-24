import { BusinessConfigError } from './errors';
import type { BusinessConfigKey, BusinessSettingDefinition } from './registry';
import { getBusinessSettingDefinition } from './registry';

export function valuesEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function coerceIncomingValue(
  definition: BusinessSettingDefinition,
  raw: unknown,
): boolean | number {
  if (definition.type === 'boolean') {
    if (typeof raw !== 'boolean') {
      throw new BusinessConfigError(
        'BUSINESS_CONFIG_INVALID_VALUE',
        400,
        `${definition.key} must be a boolean`,
      );
    }
    return raw;
  }

  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return raw;
  }
  if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }

  throw new BusinessConfigError(
    'BUSINESS_CONFIG_INVALID_VALUE',
    400,
    `${definition.key} must be an integer`,
  );
}

export function validateCoercedValue(
  definition: BusinessSettingDefinition,
  value: boolean | number,
): boolean | number {
  if (definition.type === 'boolean') {
    return value as boolean;
  }

  const intValue = value as number;
  if (!Number.isSafeInteger(intValue)) {
    throw new BusinessConfigError(
      'BUSINESS_CONFIG_INVALID_VALUE',
      400,
      `${definition.key} must be a safe integer`,
    );
  }
  if (definition.minimum !== undefined && intValue < definition.minimum) {
    throw new BusinessConfigError(
      'BUSINESS_CONFIG_INVALID_VALUE',
      400,
      `${definition.key} must be at least ${definition.minimum}`,
    );
  }
  return intValue;
}

export function parseStoredJsonValue(
  key: BusinessConfigKey,
  valueJson: unknown,
): boolean | number {
  const definition = getBusinessSettingDefinition(key);
  try {
    const coerced = coerceIncomingValue(definition, valueJson);
    return validateCoercedValue(definition, coerced);
  } catch (error) {
    if (error instanceof BusinessConfigError) {
      throw error;
    }
    throw new BusinessConfigError(
      'BUSINESS_CONFIG_INVALID_VALUE',
      500,
      `Stored value for ${key} is invalid`,
    );
  }
}
