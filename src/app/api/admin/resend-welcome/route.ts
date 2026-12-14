import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendInterpreterWelcomeEmail, sendEmailConfirmation } from '@/lib/email';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user as { role?: string }).role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { email } = await request.json();
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 });

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

  if (user.role === 'client') {
    // resend email confirmation link for clients
    const crypto = await import('crypto');
    const token = crypto.randomBytes(32).toString('hex');
    await prisma.emailConfirmationToken.create({
      data: { userId: user.id, token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });
    const result = await sendEmailConfirmation(email, user.name ?? email, token);
    return NextResponse.json({ ok: result.ok, error: result.error });
  }

  const result = await sendInterpreterWelcomeEmail(email, user.name ?? email);
  return NextResponse.json({ ok: result.ok, error: result.error });
}
