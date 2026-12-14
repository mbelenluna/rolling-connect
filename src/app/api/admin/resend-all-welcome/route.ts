import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendInterpreterWelcomeEmail } from '@/lib/email';

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session || (session.user as { role?: string }).role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const interpreters = await prisma.user.findMany({
    where: { role: 'interpreter' },
    select: { id: true, email: true, name: true },
    orderBy: { createdAt: 'asc' },
  });

  const results: { email: string; ok: boolean; error?: string }[] = [];

  for (const u of interpreters) {
    const r = await sendInterpreterWelcomeEmail(u.email, u.name ?? u.email);
    results.push({ email: u.email, ok: r.ok, error: r.error });
    // small delay to avoid SendGrid rate limits
    await new Promise(res => setTimeout(res, 200));
  }

  const succeeded = results.filter(r => r.ok).length;
  const failed = results.filter(r => !r.ok);
  return NextResponse.json({ total: results.length, succeeded, failed });
}
