import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminApi } from '@/lib/api-auth';
import { ONBOARDING_DOCUMENTS, DOCUMENT_VERSION } from '@/lib/onboarding-documents';
import { sendOnboardingActivatedEmail } from '@/lib/email';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** Onboarding rows with document and per-language assessment progress. */
export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const rows = await prisma.interpreterOnboarding.findMany({
    orderBy: { activatedAt: 'desc' },
    include: {
      user: { select: { id: true, name: true, email: true, approvedAt: true } },
      documents: { select: { id: true, type: true, version: true, signedName: true, signedAt: true } },
      attempts: {
        orderBy: { createdAt: 'asc' },
        select: { id: true, targetLanguage: true, attemptNumber: true, status: true, overallScore: true, recommendation: true, adminDecision: true },
      },
    },
  });

  return NextResponse.json(
    rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      name: r.user.name,
      email: r.user.email,
      accountApproved: r.user.approvedAt != null,
      status: r.status,
      activatedAt: r.activatedAt,
      documentsSignedAt: r.documentsSignedAt,
      documentsComplete: ONBOARDING_DOCUMENTS.every((d) => r.documents.some((s) => s.type === d.type && s.version === DOCUMENT_VERSION)),
      documents: r.documents,
      attempts: r.attempts,
    }))
  );
}

/** Activate onboarding for one or many interpreters. Idempotent: already-activated interpreters are skipped. */
export async function POST(req: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { userIds?: unknown; notify?: boolean };
  const userIds = Array.isArray(body.userIds) ? body.userIds.filter((x): x is string => typeof x === 'string').slice(0, 500) : [];
  if (userIds.length === 0) return NextResponse.json({ error: 'userIds required' }, { status: 400 });

  const users = await prisma.user.findMany({
    where: { id: { in: userIds }, role: 'interpreter' },
    select: { id: true, name: true, email: true, interpreterOnboarding: { select: { id: true } } },
  });

  let activated = 0;
  let skipped = 0;
  let emailed = 0;
  for (const u of users) {
    if (u.interpreterOnboarding) {
      skipped++;
      continue;
    }
    await prisma.interpreterOnboarding.create({ data: { userId: u.id, activatedById: auth.userId } });
    activated++;
    logAudit({ userId: auth.userId, action: 'onboarding_activated', entityType: 'user', entityId: u.id, metadata: { targetEmail: u.email } });
    if (body.notify === true) {
      const r = await sendOnboardingActivatedEmail(u.email, u.name);
      if (r.ok) emailed++;
    }
  }
  return NextResponse.json({ ok: true, activated, skipped, notFound: userIds.length - users.length, emailed });
}
