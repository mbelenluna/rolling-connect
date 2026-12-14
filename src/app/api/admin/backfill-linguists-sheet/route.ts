import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { appendLinguistRow } from '@/lib/google-sheets';

export const dynamic = 'force-dynamic';

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session || (session.user as { role?: string }).role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const interpreters = await prisma.user.findMany({
    where: { role: 'interpreter' },
    include: { interpreterProfile: true },
    orderBy: { createdAt: 'asc' },
  });

  const results: { name: string; email: string; ok: boolean; error?: string }[] = [];

  for (const u of interpreters) {
    const profile = u.interpreterProfile;
    const pairs = (profile?.languagePairs as { source: string; target: string }[] | null) ?? [];
    const specs = (profile?.specialties as string[] | null) ?? [];
    try {
      await appendLinguistRow({
        registeredAt: u.createdAt.toISOString(),
        name: u.name,
        email: u.email,
        languagePairs: pairs.map((p) => `${p.source}→${p.target}`).join(', '),
        specialties: specs.join(', '),
        timezone: (profile as { timeZone?: string } | null)?.timeZone ?? '',
        userId: u.id,
      });
      results.push({ name: u.name, email: u.email, ok: true });
    } catch (e) {
      results.push({ name: u.name, email: u.email, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  const succeeded = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  return NextResponse.json({ total: interpreters.length, succeeded, failed });
}
