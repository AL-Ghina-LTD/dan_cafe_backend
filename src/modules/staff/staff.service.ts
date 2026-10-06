import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrganizationUserStatus, type Prisma } from '@prisma/client-organization';

import { hashPassword } from '../auth/password/password.service';
import { BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH } from '../auth/password/password.config';
import { ORGANIZATION_ROLE_KEYS } from '../auth/roles/organizationRoleKeys';
import { StaffError } from './errors';
import {
  dbStatusMatchesApiFilter,
  staffApiStatusToDb,
  toStaffApiStatus,
  type StaffApiStatus,
  type StaffPublic,
} from './staff.dto';
import { parseStaffIdParam } from './parseStaffId';

const STAFF_LIST_ROLE_KEYS = [
  ORGANIZATION_ROLE_KEYS.ADMIN,
  ORGANIZATION_ROLE_KEYS.MANAGER,
  ORGANIZATION_ROLE_KEYS.EMPLOYEE,
] as const;

const STAFF_CREATABLE_ROLE_KEYS = [
  ORGANIZATION_ROLE_KEYS.MANAGER,
  ORGANIZATION_ROLE_KEYS.EMPLOYEE,
] as const;

export type CreateStaffPayload = {
  fullName: string;
  email: string;
  password: string;
  role: typeof STAFF_CREATABLE_ROLE_KEYS[number];
  branchIds: string[];
};

export type UpdateStaffPayload = {
  fullName?: string;
  email?: string;
};

export type StaffListFilters = {
  role?: string;
  status?: StaffApiStatus;
  search?: string;
};

type UserWithRolesAndBranches = Prisma.OrganizationUserGetPayload<{
  include: {
    userRoles: { include: { role: true } };
    staffBranchAssignments: {
      include: {
        branch: { select: { id: true; code: true; nameEn: true; nameAr: true } };
      };
    };
  };
}>;

function assertCreatableRole(role: string): typeof STAFF_CREATABLE_ROLE_KEYS[number] {
  if (role === ORGANIZATION_ROLE_KEYS.MANAGER || role === ORGANIZATION_ROLE_KEYS.EMPLOYEE) {
    return role;
  }
  if (role === ORGANIZATION_ROLE_KEYS.ADMIN || role === ORGANIZATION_ROLE_KEYS.CUSTOMER) {
    throw new StaffError('STAFF_INVALID_ROLE', 400, 'Role must be MANAGER or EMPLOYEE');
  }
  throw new StaffError('STAFF_INVALID_ROLE', 400, 'Role must be MANAGER or EMPLOYEE');
}

function roleKeysFromUser(user: UserWithRolesAndBranches): string[] {
  return user.userRoles.map((ur) => ur.role.key);
}

function isStaffManagementUser(user: UserWithRolesAndBranches): boolean {
  const keys = roleKeysFromUser(user);
  return keys.some((k) => STAFF_LIST_ROLE_KEYS.includes(k as (typeof STAFF_LIST_ROLE_KEYS)[number]));
}

function isCustomerOnlyUser(user: UserWithRolesAndBranches): boolean {
  const keys = roleKeysFromUser(user);
  return keys.length > 0 && keys.every((k) => k === ORGANIZATION_ROLE_KEYS.CUSTOMER);
}

function toStaffPublic(user: UserWithRolesAndBranches): StaffPublic {
  const branches = [...user.staffBranchAssignments]
    .sort(
      (a, b) =>
        a.branch.nameEn.localeCompare(b.branch.nameEn) || a.branch.code.localeCompare(b.branch.code),
    )
    .map((row) => ({
      id: row.branch.id,
      code: row.branch.code,
      nameEn: row.branch.nameEn,
      nameAr: row.branch.nameAr,
    }));

  return {
    id: user.id,
    fullName: user.fullName ?? '',
    email: user.email ?? '',
    status: toStaffApiStatus(user.status),
    roles: roleKeysFromUser(user),
    branches,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

const userInclude = {
  userRoles: { include: { role: true } },
  staffBranchAssignments: {
    include: {
      branch: { select: { id: true, code: true, nameEn: true, nameAr: true } },
    },
  },
} as const;

async function loadStaffUserOrThrow(
  prisma: OrganizationPrismaClient,
  staffIdParam: string,
): Promise<UserWithRolesAndBranches> {
  const staffId = parseStaffIdParam(staffIdParam);
  const user = await prisma.organizationUser.findFirst({
    where: { id: staffId, deletedAt: null },
    include: userInclude,
  });
  if (!user || isCustomerOnlyUser(user) || !isStaffManagementUser(user)) {
    throw new StaffError('STAFF_NOT_FOUND', 404, 'Staff member not found');
  }
  return user;
}

async function assertEmailAvailable(
  tx: Prisma.TransactionClient,
  email: string,
  excludeUserId?: string,
): Promise<void> {
  const existing = await tx.organizationUser.findFirst({
    where: {
      email: { equals: email, mode: 'insensitive' },
      deletedAt: null,
      ...(excludeUserId ? { NOT: { id: excludeUserId } } : {}),
    },
    select: { id: true },
  });
  if (existing) {
    throw new StaffError('STAFF_EMAIL_ALREADY_EXISTS', 409, 'A user with this email already exists');
  }
}

async function assertBranchesExist(
  tx: Prisma.TransactionClient,
  branchIds: string[],
): Promise<void> {
  const unique = [...new Set(branchIds)];
  if (unique.length !== branchIds.length) {
    throw new StaffError('VALIDATION_ERROR', 400, 'branchIds must not contain duplicates');
  }
  const found = await tx.branch.findMany({
    where: { id: { in: unique } },
    select: { id: true },
  });
  if (found.length !== unique.length) {
    throw new StaffError('STAFF_BRANCH_NOT_FOUND', 404, 'One or more branches were not found');
  }
}

function assertPasswordPolicy(password: string): void {
  if (password.length < BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH) {
    throw new StaffError(
      'VALIDATION_ERROR',
      400,
      `Password must be at least ${BOOTSTRAP_ADMIN_MIN_PASSWORD_LENGTH} characters`,
    );
  }
}

export async function createStaff(input: {
  organizationPrisma: OrganizationPrismaClient;
  assignedByUserId: string;
  payload: CreateStaffPayload;
}): Promise<StaffPublic> {
  const role = assertCreatableRole(input.payload.role);
  assertPasswordPolicy(input.payload.password);
  if (input.payload.branchIds.length < 1) {
    throw new StaffError('VALIDATION_ERROR', 400, 'At least one branch must be assigned');
  }

  const passwordHash = await hashPassword(input.payload.password);
  const email = input.payload.email;

  const created = await input.organizationPrisma.$transaction(async (tx) => {
    await assertEmailAvailable(tx, email);
    await assertBranchesExist(tx, input.payload.branchIds);

    const roleRow = await tx.role.findUnique({ where: { key: role } });
    if (!roleRow) {
      throw new StaffError('INTERNAL_ERROR', 500, 'Role configuration is missing');
    }

    const user = await tx.organizationUser.create({
      data: {
        email,
        fullName: input.payload.fullName,
        passwordHash,
        status: OrganizationUserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        userRoles: {
          create: {
            roleId: roleRow.id,
            assignedByUserId: input.assignedByUserId,
          },
        },
        staffBranchAssignments: {
          create: input.payload.branchIds.map((branchId) => ({ branchId })),
        },
      },
      include: userInclude,
    });
    return user;
  });

  return toStaffPublic(created);
}

export async function listStaff(input: {
  organizationPrisma: OrganizationPrismaClient;
  filters: StaffListFilters;
}): Promise<{ staff: StaffPublic[] }> {
  const where: Prisma.OrganizationUserWhereInput = {
    deletedAt: null,
    userRoles: {
      some: {
        role: { key: { in: [...STAFF_LIST_ROLE_KEYS] } },
      },
    },
    NOT: {
      userRoles: {
        every: { role: { key: ORGANIZATION_ROLE_KEYS.CUSTOMER } },
      },
    },
  };

  if (input.filters.role) {
    where.userRoles = {
      some: { role: { key: input.filters.role } },
    };
  }

  if (input.filters.search) {
    where.OR = [
      { fullName: { contains: input.filters.search, mode: 'insensitive' } },
      { email: { contains: input.filters.search, mode: 'insensitive' } },
    ];
  }

  const users = await input.organizationPrisma.organizationUser.findMany({
    where,
    include: userInclude,
    orderBy: [{ fullName: 'asc' }, { email: 'asc' }],
  });

  let staff = users.filter((u) => isStaffManagementUser(u) && !isCustomerOnlyUser(u));
  if (input.filters.status) {
    staff = staff.filter((u) => dbStatusMatchesApiFilter(u.status, input.filters.status!));
  }

  return { staff: staff.map(toStaffPublic) };
}

export async function getStaffById(input: {
  organizationPrisma: OrganizationPrismaClient;
  staffIdParam: string;
}): Promise<StaffPublic> {
  const user = await loadStaffUserOrThrow(input.organizationPrisma, input.staffIdParam);
  return toStaffPublic(user);
}

export async function updateStaff(input: {
  organizationPrisma: OrganizationPrismaClient;
  staffIdParam: string;
  payload: UpdateStaffPayload;
}): Promise<StaffPublic> {
  const staffId = parseStaffIdParam(input.staffIdParam);
  await loadStaffUserOrThrow(input.organizationPrisma, input.staffIdParam);

  const updated = await input.organizationPrisma.$transaction(async (tx) => {
    if (input.payload.email !== undefined) {
      await assertEmailAvailable(tx, input.payload.email, staffId);
    }

    return tx.organizationUser.update({
      where: { id: staffId },
      data: {
        ...(input.payload.fullName !== undefined ? { fullName: input.payload.fullName } : {}),
        ...(input.payload.email !== undefined ? { email: input.payload.email } : {}),
      },
      include: userInclude,
    });
  });

  return toStaffPublic(updated);
}

export async function patchStaffStatus(input: {
  organizationPrisma: OrganizationPrismaClient;
  staffIdParam: string;
  status: StaffApiStatus;
}): Promise<StaffPublic> {
  const staffId = parseStaffIdParam(input.staffIdParam);
  await loadStaffUserOrThrow(input.organizationPrisma, input.staffIdParam);

  const updated = await input.organizationPrisma.organizationUser.update({
    where: { id: staffId },
    data: { status: staffApiStatusToDb(input.status) },
    include: userInclude,
  });

  return toStaffPublic(updated);
}

export async function replaceStaffBranches(input: {
  organizationPrisma: OrganizationPrismaClient;
  staffIdParam: string;
  branchIds: string[];
}): Promise<StaffPublic> {
  const staffId = parseStaffIdParam(input.staffIdParam);

  if (input.branchIds.length < 1) {
    throw new StaffError('VALIDATION_ERROR', 400, 'At least one branch must be assigned');
  }

  const updated = await input.organizationPrisma.$transaction(async (tx) => {
    const user = await tx.organizationUser.findFirst({
      where: { id: staffId, deletedAt: null },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user || isCustomerOnlyUser(user as UserWithRolesAndBranches)) {
      throw new StaffError('STAFF_NOT_FOUND', 404, 'Staff member not found');
    }
    const keys = user.userRoles.map((ur) => ur.role.key);
    const isAdmin = keys.includes(ORGANIZATION_ROLE_KEYS.ADMIN);
    const isManagerOrEmployee =
      keys.includes(ORGANIZATION_ROLE_KEYS.MANAGER) ||
      keys.includes(ORGANIZATION_ROLE_KEYS.EMPLOYEE);
    if (isAdmin || !isManagerOrEmployee) {
      throw new StaffError(
        'STAFF_FORBIDDEN',
        403,
        'Branch assignments can only be updated for MANAGER or EMPLOYEE staff',
      );
    }

    await assertBranchesExist(tx, input.branchIds);
    await tx.staffBranchAssignment.deleteMany({ where: { userId: staffId } });
    await tx.staffBranchAssignment.createMany({
      data: input.branchIds.map((branchId) => ({ userId: staffId, branchId })),
    });

    return tx.organizationUser.findFirstOrThrow({
      where: { id: staffId },
      include: userInclude,
    });
  });

  return toStaffPublic(updated);
}
