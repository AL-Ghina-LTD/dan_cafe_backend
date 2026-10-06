/** bcrypt cost factor (see TECHNICAL_DOCUMENTATION §17.11). */
export const BCRYPT_COST_ROUNDS = 12;

/** Failed staff password attempts before temporary lockout. */
export const MAX_FAILED_PASSWORD_ATTEMPTS = 5;

/** Lockout duration after max failed attempts (15 minutes). */
export const PASSWORD_LOCKOUT_MS = 15 * 60 * 1000;

/** Minimum length for bootstrap admin password from environment. */
export const BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH = 12;
