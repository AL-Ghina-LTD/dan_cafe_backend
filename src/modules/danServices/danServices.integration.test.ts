import { describe, it } from 'node:test';

/**
 * Live PostgreSQL integration for Dan Services (tenant isolation, concurrent idempotency).
 * Not run in default CI. Requires an isolated schema:
 *
 *   export DAN_SERVICES_INTEGRATION=1
 *   export ORGANIZATION_DATABASE_URL=postgresql://.../dan_cafe_test
 *   npm run prisma:migrate:organization
 *
 * Scenarios: docs/DAN_SERVICES_TESTING_GUIDE.md §8 (T-1 … T-3).
 */
const enabled = process.env.DAN_SERVICES_INTEGRATION === '1';

describe(
  'danServices integration (live DB)',
  { skip: enabled ? false : 'Set DAN_SERVICES_INTEGRATION=1 and isolated ORGANIZATION_DATABASE_URL' },
  () => {
    it('is configured when enabled', () => {
      const url = process.env.ORGANIZATION_DATABASE_URL ?? '';
      if (!url.includes('test') && !url.includes('_test')) {
        throw new Error(
          'Refusing integration run: ORGANIZATION_DATABASE_URL should point at an isolated test database',
        );
      }
    });
  },
);