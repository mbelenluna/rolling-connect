import { randomBytes } from 'crypto';
import type { Prisma } from '@prisma/client';
import { generateClientId } from './client-id';
import { sendEmailConfirmation, sendInterpreterWelcomeEmail } from './email';
import { prisma } from './prisma';

export function newEmailConfirmation() {
  return { token: randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 14 * 86400000) };
}

export const newInterpreterProfile = { languagePairs: [], specialties: [] };
export const newInterpreterAvailability = { status: 'offline' } as const;

export function clientOrganization(email: string, name: string, phoneClientId: string) {
  return { name, billingEmail: email, phoneClientId };
}

export function sendAccountOnboarding(email: string, name: string, role: 'client' | 'interpreter', verificationToken?: string) {
  const delivery = role === 'interpreter'
    ? sendInterpreterWelcomeEmail(email, name)
    : verificationToken ? sendEmailConfirmation(email, name, verificationToken) : undefined;
  return delivery?.then((result) => {
    if (!result.ok) console.error('Account onboarding email failed:', result.error);
  }).catch((e) => console.error('Account onboarding email failed:', e));
}

export async function createSelfServeAccount(input: {
  email: string;
  name: string;
  passwordHash: string;
  role: 'client' | 'interpreter';
  organization?: string;
}) {
  const { organization, ...account } = input;
  const verification = account.role === 'client' ? newEmailConfirmation() : null;
  const setup: Prisma.UserCreateInput = verification
    ? {
        ...account,
        organizationMembers: {
          create: {
            role: 'owner',
            organization: {
              create: clientOrganization(account.email, organization?.trim() || `${account.name}'s Organization`, await generateClientId()),
            },
          },
        },
        emailConfirmationToken: { create: verification },
      }
    : {
        ...account,
        interpreterProfile: { create: newInterpreterProfile },
        interpreterAvailability: { create: newInterpreterAvailability },
      };
  const user = await prisma.user.create({
    data: setup,
    select: { id: true, email: true, name: true, role: true },
  });
  await sendAccountOnboarding(account.email, account.name, account.role, verification?.token);
  return user;
}
