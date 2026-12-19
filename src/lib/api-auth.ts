import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from './auth';
import { prisma } from './prisma';

type Ok = { ok: true; userId: string; name: string; email: string };
type Fail = { ok: false; response: NextResponse };

async function requireRoleApi(role: 'interpreter' | 'admin'): Promise<Ok | Fail> {
  const session = await getServerSession(authOptions);
  const user = session?.user as { id?: string; role?: string; name?: string | null; email?: string | null } | undefined;
  if (!user?.id) return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  if (user.role !== role) return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  return { ok: true, userId: user.id, name: user.name ?? '', email: user.email ?? '' };
}

export const requireInterpreterApi = () => requireRoleApi('interpreter');
export const requireAdminApi = () => requireRoleApi('admin');

/** Loads an attempt and verifies it belongs to the interpreter. */
export async function loadOwnAttempt(attemptId: string, userId: string) {
  const attempt = await prisma.assessmentAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt || attempt.userId !== userId) return null;
  return attempt;
}
