import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendInterpreterWelcomeEmail, sendEmailConfirmation } from '@/lib/email';

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user as { role?: string }).role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { email } = body;
    if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    if (user.role === 'client') {
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
      await prisma.emailConfirmationToken.upsert({
        where: { userId: user.id },
        create: { userId: user.id, token, expiresAt },
        update: { token, expiresAt },
      });
      const result = await sendEmailConfirmation(email, user.name ?? email, token);
      return NextResponse.json({ ok: result.ok, error: result.error });
    }

    const result = await sendInterpreterWelcomeEmail(email, user.name ?? email);
    return NextResponse.json({ ok: result.ok, error: result.error });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[resend-welcome] error:', msg);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
