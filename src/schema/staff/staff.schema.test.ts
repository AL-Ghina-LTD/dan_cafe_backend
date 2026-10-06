import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { validateWithDomain } from '../../middleware/validation/joiDomainError';
import { StaffError } from '../../modules/staff/errors';
import { createStaffBodySchema } from './staff.schema';

const BRANCH_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('createStaffBodySchema', () => {
  it('rejects ADMIN role', () => {
    assert.throws(
      () =>
        validateWithDomain('staff', createStaffBodySchema, {
          fullName: 'X',
          email: 'x@dancafe.com',
          password: 'StrongPassword123!',
          role: 'ADMIN',
          branchIds: [BRANCH_A],
        }),
      (e: unknown) => e instanceof StaffError,
    );
  });

  it('accepts MANAGER payload shape', () => {
    const value = validateWithDomain('staff', createStaffBodySchema, {
      fullName: 'Manager',
      email: 'Manager@DanCafe.COM',
      password: 'StrongPassword123!',
      role: 'MANAGER',
      branchIds: [BRANCH_A],
    });
    assert.equal(value.email, 'manager@dancafe.com');
  });
});
