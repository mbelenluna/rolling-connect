import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from './prisma';
import { createSelfServeAccount } from './account-registration';
import { cookies } from 'next/headers';
import { logAudit } from './audit';

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

const googleProviderConfig = {
  clientId: googleClientId!,
  clientSecret: googleClientSecret!,
  authorization: { params: { prompt: 'consent' } },
};

export const authOptions: NextAuthOptions = {
  providers: [
    ...(googleClientId && googleClientSecret
      ? [
          GoogleProvider({ ...googleProviderConfig, id: 'google-client' }),
          GoogleProvider({ ...googleProviderConfig, id: 'google-interpreter' }),
        ]
      : []),
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
        mfaCode: { label: 'Verification Code', type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const user = await prisma.user.findUnique({ where: { email: credentials.email } });
        if (!user) return null;
        const valid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valid) return null;

        if (user.mfaEnabled) {
          const mfaCode = (credentials as { mfaCode?: string }).mfaCode;
          if (!mfaCode) return null;
          const validCode = await prisma.mfaCode.findFirst({
            where: { userId: user.id, code: mfaCode, used: false, expiresAt: { gt: new Date() } },
          });
          if (!validCode) return null;
          await prisma.mfaCode.update({ where: { id: validCode.id }, data: { used: true } });
        }

        logAudit({ userId: user.id, action: 'login', entityType: 'user', entityId: user.id, metadata: { method: 'credentials', mfa: user.mfaEnabled } });
        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      const isGoogle = account?.provider === 'google-client' || account?.provider === 'google-interpreter';
      if (isGoogle) {
        const email = user.email;
        if (!email || (profile as { email_verified?: boolean } | undefined)?.email_verified !== true) return false;

        const existing = await prisma.user.findUnique({ where: { email } });
        if (existing) {
          if (existing.role !== 'client' && existing.role !== 'interpreter') {
            return '/login?error=GoogleSignInClientOnly';
          }
          logAudit({ userId: existing.id, action: 'login', entityType: 'user', entityId: existing.id, metadata: { method: 'google', provider: account.provider } });
          return true;
        }

        const role = account.provider === 'google-interpreter' ? 'interpreter' : 'client';
        // NextAuth sets this HTTP-only cookie when starting OAuth. Only a dedicated
        // registration form chooses a callback containing the matching registration role.
        const jar = await cookies();
        const callbackUrl = (jar.get('__Secure-next-auth.callback-url') ?? jar.get('next-auth.callback-url'))?.value;
        const registration = callbackUrl ? new URL(callbackUrl, process.env.NEXTAUTH_URL || 'http://localhost:3000') : null;
        if (registration?.pathname !== '/dashboard' || registration.searchParams.get('registration') !== role) {
          return '/login?error=GoogleRegistrationRequired';
        }
        await createSelfServeAccount({
          email,
          name: user.name ?? email.split('@')[0],
          role,
          passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
        });
        return true;
      }
      return true;
    },
    async jwt({ token, user, account }) {
      const credentialsId = account?.provider === 'credentials' ? user?.id : undefined;
      const googleEmail = account?.provider === 'google-client' || account?.provider === 'google-interpreter'
        ? token.email
        : undefined;
      const userId = credentialsId ?? token.id;
      const lookup = userId ? { id: userId } : googleEmail ? { email: googleEmail } : null;
      const current = lookup ? await prisma.user.findUnique({ where: lookup, select: { id: true, role: true } }) : null;
      // Sessions must use the current account type, including sessions issued before a correction.
      token.id = current?.id;
      token.role = current?.role;
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: string }).id = token.id as string;
        (session.user as { role?: string }).role = token.role as string;
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  debug: process.env.NEXTAUTH_DEBUG === '1',
  session: { strategy: 'jwt', maxAge: 24 * 60 * 60 },
  secret: process.env.NEXTAUTH_SECRET,
};
