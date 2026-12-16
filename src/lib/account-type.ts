import type { Prisma } from '@prisma/client';
import {
  clientOrganization, newEmailConfirmation, newInterpreterAvailability, newInterpreterProfile,
} from './account-registration';
import { generateClientId } from './client-id';
import { prisma } from './prisma';

const accountTypeFields = {
  id: true,
  role: true,
  name: true,
  email: true,
  emailConfirmedAt: true,
  approvedAt: true,
  rejectedAt: true,
  registrationPath: true,
  subscriptionStatus: true,
  subscriptionPlan: true,
  currentPeriodEnd: true,
  billingDisabledAt: true,
  goCardlessCustomerId: true,
  goCardlessMandateId: true,
  goCardlessBankAccountId: true,
  interpreterProfile: {
    select: { languagePairs: true, specialties: true, createdAt: true, updatedAt: true, equipmentTestedAt: true, poolId: true, opiRateCents: true, vriRateCents: true },
  },
  organizationMembers: {
    select: {
      role: true,
      organization: {
        select: {
          id: true,
          billingEmail: true,
          billingAddress: true,
          costCenters: true,
          opiRateCentsSpanish: true,
          vriRateCentsSpanish: true,
          opiRateCentsOther: true,
          vriRateCentsOther: true,
          _count: { select: { members: true, requests: true, invoices: true } },
        },
      },
    },
  },
  _count: { select: { createdRequests: true, assignedJobs: true } },
} satisfies Prisma.UserSelect;

type Account = Prisma.UserGetPayload<{ select: typeof accountTypeFields }>;
export type SelfServeRole = 'client' | 'interpreter';

function otherAccountType(role: Account['role']): SelfServeRole | null {
  if (role === 'client') return 'interpreter';
  if (role === 'interpreter') return 'client';
  return null;
}

function canChangeAccountType(account: Account) {
  if (!otherAccountType(account.role) || account.approvedAt || account.rejectedAt ||
      account._count.createdRequests || account._count.assignedJobs) return false;

  if (account.registrationPath === 'contract' || account.subscriptionStatus !== 'INCOMPLETE' ||
      account.subscriptionPlan || account.currentPeriodEnd || account.billingDisabledAt ||
      account.goCardlessCustomerId || account.goCardlessMandateId || account.goCardlessBankAccountId) return false;

  const profile = account.interpreterProfile;
  if (profile?.equipmentTestedAt || profile?.poolId || profile?.opiRateCents != null || profile?.vriRateCents != null ||
      (profile && profile.updatedAt.getTime() > profile.createdAt.getTime() && Array.isArray(profile.languagePairs) && profile.languagePairs.length > 0 &&
       Array.isArray(profile.specialties) && profile.specialties.length > 0)) return false;

  // An invited member, shared team, or organization with business activity requires support.
  return account.organizationMembers.length <= 1 && account.organizationMembers.every(({ role, organization }) => {
    const counts = organization._count;
    return account.role === 'client' && role === 'owner' && organization.billingEmail === account.email &&
      organization.billingAddress == null && organization.costCenters == null &&
      organization.opiRateCentsSpanish == null && organization.vriRateCentsSpanish == null &&
      organization.opiRateCentsOther == null && organization.vriRateCentsOther == null &&
      counts.members === 1 && !counts.requests && !counts.invoices;
  });
}

export async function getAccountTypeStatus(userId: string) {
  const account = await prisma.user.findUnique({ where: { id: userId }, select: accountTypeFields });
  if (!account) return null;
  const target = canChangeAccountType(account) && !await hasBillingHandoff(prisma, userId)
    ? otherAccountType(account.role)
    : null;
  return {
    role: account.role,
    target,
    hasWorkspace: account.organizationMembers.length > 0,
    needsVerification: !account.emailConfirmedAt,
  };
}

async function hasBillingHandoff(db: Pick<typeof prisma, 'goCardlessRedirectSession'>, userId: string) {
  const session = await db.goCardlessRedirectSession.findFirst({
    where: {
      userId,
      OR: [{ completedAt: { not: null } }, { createdAt: { gt: new Date(Date.now() - 30 * 60 * 1000) } }],
    },
    select: { id: true },
  });
  return !!session;
}

export async function changeAccountType(userId: string, target: SelfServeRole) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    if (!locked.length) return null;

    const memberships = await tx.organizationMember.findMany({ where: { userId }, select: { organizationId: true } });
    if (memberships.length === 1) {
      await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${memberships[0].organizationId} FOR UPDATE`;
    }
    await tx.$queryRaw`SELECT "id" FROM "InterpreterProfile" WHERE "user_id" = ${userId} FOR UPDATE`;
    const account = await tx.user.findUnique({ where: { id: userId }, select: accountTypeFields });
    if (!account || target !== otherAccountType(account.role) || !canChangeAccountType(account)) return null;
    if (await hasBillingHandoff(tx, userId)) return null;

    const verification = target === 'client' && !account.emailConfirmedAt ? newEmailConfirmation() : null;
    const organization = account.organizationMembers[0]?.organization;
    const setup = target === 'interpreter' ? {
      interpreterProfile: { upsert: { create: newInterpreterProfile, update: {} } },
      interpreterAvailability: { upsert: { create: newInterpreterAvailability, update: newInterpreterAvailability } },
    } : {
      organizationMembers: {
        create: {
          role: 'owner' as const,
          organization: { create: clientOrganization(account.email, `${account.name}'s Organization`, await generateClientId(tx)) },
        },
      },
    };
    if (target === 'interpreter') {
      if (organization) await tx.organization.delete({ where: { id: organization.id } });
      await tx.emailConfirmationToken.deleteMany({ where: { userId } });
      await tx.goCardlessRedirectSession.deleteMany({ where: { userId, completedAt: null } });
    } else {
      await tx.interpreterProfile.deleteMany({ where: { userId } });
      await tx.interpreterAvailability.deleteMany({ where: { userId } });
    }

    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        role: target,
        registrationPath: null,
        ...setup,
        ...(verification && {
          emailConfirmationToken: { upsert: { create: verification, update: verification } },
        }),
      },
      select: { id: true, name: true, email: true },
    });
    await tx.auditLog.create({
      data: {
        userId, action: 'account_type_changed', entityType: 'user', entityId: userId,
        metadata: { previousRole: account.role, role: target },
      },
    });
    return { ...updated, verification };
  });
}
