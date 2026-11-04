export const BUSINESS_CONFIG_KEYS = {
  CUPS_ENABLED: 'cups.enabled',
  CUPS_FREE_CUP_NUMBER: 'cups.free_cup_number',
  CUPS_REWARD_VALUE_MINOR: 'cups.reward_value_minor',
  LOYALTY_ENABLED: 'loyalty.enabled',
  LOYALTY_SPEND_AMOUNT_MINOR: 'loyalty.spend_amount_minor',
  LOYALTY_POINTS_PER_SPEND_BLOCK: 'loyalty.points_per_spend_block',
  LOYALTY_REDEMPTION_ENABLED: 'loyalty.redemption_enabled',
  LOYALTY_REDEMPTION_POINTS: 'loyalty.redemption_points',
  LOYALTY_REDEMPTION_VALUE_MINOR: 'loyalty.redemption_value_minor',
} as const;

export type BusinessConfigKey =
  (typeof BUSINESS_CONFIG_KEYS)[keyof typeof BUSINESS_CONFIG_KEYS];

export type BusinessConfigValueType = 'boolean' | 'integer';

export type BusinessConfigDisplayFormat = 'money_minor_sar';

export type BusinessConfigCategoryKey = 'cups' | 'loyalty';

export type BusinessSettingDefinition = {
  key: BusinessConfigKey;
  categoryKey: BusinessConfigCategoryKey;
  categoryLabel: string;
  label: string;
  description: string;
  type: BusinessConfigValueType;
  defaultValue: boolean | number;
  minimum?: number;
  editable: boolean;
  erpVisible: boolean;
  displayFormat?: BusinessConfigDisplayFormat;
};

export const BUSINESS_CONFIG_CATEGORIES: Record<
  BusinessConfigCategoryKey,
  { key: BusinessConfigCategoryKey; label: string; sortOrder: number }
> = {
  cups: { key: 'cups', label: 'Cup Reward Program', sortOrder: 5 },
  loyalty: { key: 'loyalty', label: 'Loyalty', sortOrder: 10 },
};

export const BUSINESS_CONFIG_REGISTRY: Record<BusinessConfigKey, BusinessSettingDefinition> = {
  [BUSINESS_CONFIG_KEYS.CUPS_ENABLED]: {
    key: BUSINESS_CONFIG_KEYS.CUPS_ENABLED,
    categoryKey: 'cups',
    categoryLabel: 'Cup Reward Program',
    label: 'Enable cup rewards',
    description:
      'When enabled, completed orders at participating branches earn purchase progress toward a fixed-value SAR reward.',
    type: 'boolean',
    defaultValue: false,
    editable: true,
    erpVisible: true,
  },
  [BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER]: {
    key: BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER,
    categoryKey: 'cups',
    categoryLabel: 'Cup Reward Program',
    label: 'Reward on every Nth purchase',
    description:
      'Purchase number that earns a reward. Example: 7 means complete 6 qualifying purchases, then earn a reward on the 7th cycle.',
    type: 'integer',
    defaultValue: 7,
    minimum: 2,
    editable: true,
    erpVisible: true,
  },
  [BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR]: {
    key: BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR,
    categoryKey: 'cups',
    categoryLabel: 'Cup Reward Program',
    label: 'Reward value (SAR)',
    description: 'Fixed monetary value of each earned cup reward (stored in halalas/minor units).',
    type: 'integer',
    defaultValue: 1500,
    minimum: 1,
    editable: true,
    erpVisible: true,
    displayFormat: 'money_minor_sar',
  },
  [BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED]: {
    key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED,
    categoryKey: 'loyalty',
    categoryLabel: 'Loyalty',
    label: 'Enable loyalty',
    description: 'When enabled, eligible completed orders earn loyalty points using the rates below.',
    type: 'boolean',
    defaultValue: false,
    editable: true,
    erpVisible: true,
  },
  [BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR]: {
    key: BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR,
    categoryKey: 'loyalty',
    categoryLabel: 'Loyalty',
    label: 'Spend amount required',
    description: 'Eligible purchase amount (in SAR) required to earn one block of points.',
    type: 'integer',
    defaultValue: 1000,
    minimum: 1,
    editable: true,
    erpVisible: true,
    displayFormat: 'money_minor_sar',
  },
  [BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK]: {
    key: BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK,
    categoryKey: 'loyalty',
    categoryLabel: 'Loyalty',
    label: 'Points earned',
    description: 'Points awarded for each full spend block on an eligible completed order.',
    type: 'integer',
    defaultValue: 1,
    minimum: 1,
    editable: true,
    erpVisible: true,
  },
  [BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_ENABLED]: {
    key: BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_ENABLED,
    categoryKey: 'loyalty',
    categoryLabel: 'Loyalty',
    label: 'Enable point redemption',
    description: 'When enabled, customers can redeem loyalty points as a discount on new app orders.',
    type: 'boolean',
    defaultValue: false,
    editable: true,
    erpVisible: true,
  },
  [BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_POINTS]: {
    key: BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_POINTS,
    categoryKey: 'loyalty',
    categoryLabel: 'Loyalty',
    label: 'Points per redemption block',
    description: 'Points required for each redemption block (must redeem in whole blocks).',
    type: 'integer',
    defaultValue: 10,
    minimum: 1,
    editable: true,
    erpVisible: true,
  },
  [BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_VALUE_MINOR]: {
    key: BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_VALUE_MINOR,
    categoryKey: 'loyalty',
    categoryLabel: 'Loyalty',
    label: 'SAR value per redemption block',
    description: 'Discount amount (in SAR) granted for each full redemption block of points.',
    type: 'integer',
    defaultValue: 100,
    minimum: 1,
    editable: true,
    erpVisible: true,
    displayFormat: 'money_minor_sar',
  },
};

export const ALL_BUSINESS_CONFIG_KEYS = Object.keys(
  BUSINESS_CONFIG_REGISTRY,
) as BusinessConfigKey[];

export function isBusinessConfigKey(raw: string): raw is BusinessConfigKey {
  return raw in BUSINESS_CONFIG_REGISTRY;
}

export function getBusinessSettingDefinition(key: BusinessConfigKey): BusinessSettingDefinition {
  return BUSINESS_CONFIG_REGISTRY[key];
}

export type BusinessConfigValueMap = {
  [BUSINESS_CONFIG_KEYS.CUPS_ENABLED]: boolean;
  [BUSINESS_CONFIG_KEYS.CUPS_FREE_CUP_NUMBER]: number;
  [BUSINESS_CONFIG_KEYS.CUPS_REWARD_VALUE_MINOR]: number;
  [BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED]: boolean;
  [BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR]: number;
  [BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK]: number;
  [BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_ENABLED]: boolean;
  [BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_POINTS]: number;
  [BUSINESS_CONFIG_KEYS.LOYALTY_REDEMPTION_VALUE_MINOR]: number;
};
