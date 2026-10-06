import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AuthError } from '../../modules/auth/errors';
import { assertBranchAccess, userCanAccessBranch } from './branchAccess';

describe('branchAccess', () => {
  const branchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const branchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  it('allows ADMIN any branch', () => {
    assert.equal(userCanAccessBranch(['ADMIN'], [], branchA), true);
    assert.equal(userCanAccessBranch(['ADMIN', 'MANAGER'], [branchB], branchA), true);
  });

  it('allows MANAGER/EMPLOYEE only assigned branches', () => {
    assert.equal(userCanAccessBranch(['MANAGER'], [branchA], branchA), true);
    assert.equal(userCanAccessBranch(['MANAGER'], [branchA], branchB), false);
    assert.equal(userCanAccessBranch(['EMPLOYEE'], [branchB], branchB), true);
    assert.equal(userCanAccessBranch(['EMPLOYEE'], [branchB], branchA), false);
  });

  it('denies CUSTOMER staff branch access', () => {
    assert.equal(userCanAccessBranch(['CUSTOMER'], [branchA], branchA), false);
  });

  it('assertBranchAccess throws AUTH_BRANCH_ACCESS_DENIED', () => {
    assert.throws(
      () => assertBranchAccess(['EMPLOYEE'], [branchA], branchB),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_BRANCH_ACCESS_DENIED');
        return true;
      },
    );
  });
});
