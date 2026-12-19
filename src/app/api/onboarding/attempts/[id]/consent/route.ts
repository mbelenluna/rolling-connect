import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireInterpreterApi, loadOwnAttempt } from '@/lib/api-auth';
import { RECORDING_CONSENT_VERSION } from '@/lib/onboarding-documents';
import { clientIp } from '@/lib/onboarding';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const attempt = await loadOwnAttempt(id, auth.userId);
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (attempt.status !== 'IN_PROGRESS') return NextResponse.json({ error: 'Assessment already submitted' }, { status: 409 });

  const { agree } = (await req.json().catch(() => ({}))) as { agree?: boolean };
  if (agree !== true) return NextResponse.json({ error: 'Consent is required to continue.' }, { status: 400 });

  if (!attempt.consentedAt) {
    await prisma.assessmentAttempt.update({ where: { id }, data: { consentedAt: new Date(), consentVersion: RECORDING_CONSENT_VERSION } });
    logAudit({ userId: auth.userId, action: 'assessment_consent_given', entityType: 'assessment_attempt', entityId: id, ipAddress: clientIp(req) });
  }
  return NextResponse.json({ ok: true });
}
