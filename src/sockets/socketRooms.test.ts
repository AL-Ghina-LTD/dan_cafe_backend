import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StaffAuthorizationContext } from '../middleware/authorization/loadStaffAuthorization';
import {
  branchRoomName,
  buildAuthorizedSocketRooms,
  customerRoomName,
  staffMaySubscribeToBranchRoom,
} from './socketRooms';
import type { SocketPrincipal } from './socketTypes';

const ORG_ID = 'org-uuid';

function staffCtx(
  partial: Partial<StaffAuthorizationContext> & Pick<StaffAuthorizationContext, 'userId'>,
): StaffAuthorizationContext {
  return {
    roles: ['EMPLOYEE'],
    assignedBranchIds: [],
    isOrganizationAdmin: false,
    ...partial,
  };
}

describe('socketRooms', () => {
  it('formats organization-scoped room names', () => {
    assert.equal(branchRoomName(ORG_ID, 'branch-1'), 'org:org-uuid:branch:branch-1');
    assert.equal(customerRoomName(ORG_ID, 'user-1'), 'org:org-uuid:customer:user-1');
  });

  it('staffMaySubscribeToBranchRoom follows branch access rules', () => {
    const manager = staffCtx({
      userId: 'mgr',
      roles: ['MANAGER'],
      assignedBranchIds: ['b1'],
    });
    assert.equal(staffMaySubscribeToBranchRoom(manager, 'b1'), true);
    assert.equal(staffMaySubscribeToBranchRoom(manager, 'b2'), false);

    const admin = staffCtx({
      userId: 'admin',
      roles: ['ADMIN'],
      assignedBranchIds: [],
      isOrganizationAdmin: true,
    });
    assert.equal(staffMaySubscribeToBranchRoom(admin, 'any-branch'), true);
  });

  it('buildAuthorizedSocketRooms assigns customer room only', async () => {
    const principal: SocketPrincipal = { kind: 'customer', userId: 'cust-1' };
    const rooms = await buildAuthorizedSocketRooms(ORG_ID, {} as never, principal);
    assert.deepEqual(rooms, [customerRoomName(ORG_ID, 'cust-1')]);
  });

  it('buildAuthorizedSocketRooms assigns branch rooms for staff', async () => {
    const principal: SocketPrincipal = {
      kind: 'staff',
      userId: 'emp',
      staff: staffCtx({
        userId: 'emp',
        roles: ['EMPLOYEE'],
        assignedBranchIds: ['b1', 'b2'],
      }),
    };
    const organizationPrisma = {
      branch: { findMany: async () => [] },
    };
    const rooms = await buildAuthorizedSocketRooms(
      ORG_ID,
      organizationPrisma as never,
      principal,
    );
    assert.deepEqual(rooms, [
      branchRoomName(ORG_ID, 'b1'),
      branchRoomName(ORG_ID, 'b2'),
    ]);
  });
});
