import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminApi } from '@/lib/api-auth';
import { recomputeOnboardingStatus } from '@/lib/onboarding';
import { sendAssessmentReviewedEmail } from '@/lib/email';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

const DECISIONS = ['APPROVED', 'REJECTED', 'RETEST_REQUESTED'] as const;

/**
 * Records the admin's decision on an assessment.
 * IMPORTANT: this never enables the interpreter to take calls. Account activation (User.approvedAt)
 * only changes when `alsoApproveAccount` / `alsoRejectAccount` is explicitly set, because the platform
 * is still in its launch phase.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const body = (await req.json().catch(() => ({}))) as {
    decision?: string;
    notes?: string;
    notify?: boolean;
    alsoApproveAccount?: boolean;
    alsoRejectAccount?: boolean;
  };
  const decision = DECISIONS.find((d) => d === body.decision);
  if (!decision) return NextResponse.json({ error: 'Invalid decision' }, { status: 400 });

  const attempt = await prisma.assessmentAttempt.findUnique({ where: { id }, include: { user: { select: { id: true, name: true, email: true } } } });
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (attempt.status === 'IN_PROGRESS') return NextResponse.json({ error: 'The interpreter has not submitted this assessment yet' }, { status: 409 });

  await prisma.assessmentAttempt.update({
    where: { id },
    data: {
      adminDecision: decision,
      adminNotes: body.notes?.trim().slice(0, 2000) || null,
      reviewedAt: new Date(),
      reviewedById: auth.userId,
    },
  });
  const onboardingStatus = await recomputeOnboardingStatus(attempt.onboardingId);

  if (decision === 'APPROVED' && body.alsoApproveAccount === true) {
    await prisma.user.update({ where: { id: attempt.userId }, data: { approvedAt: new Date(), rejectedAt: null } });
  }
  if (decision === 'REJECTED' && body.alsoRejectAccount === true) {
    await prisma.user.update({ where: { id: attempt.userId }, data: { rejectedAt: new Date(), approvedAt: null } });
  }

  let emailed = false;
  if (body.notify !== false) {
    emailed = (await sendAssessmentReviewedEmail(attempt.user.email, attempt.user.name, decision)).ok;
  }

  logAudit({
    userId: auth.userId,
    action: 'assessment_reviewed',
    entityType: 'assessment_attempt',
    entityId: id,
    metadata: { decision, targetEmail: attempt.user.email, accountChanged: decision === 'APPROVED' ? !!body.alsoApproveAccount : decision === 'REJECTED' ? !!body.alsoRejectAccount : false },
  });
  return NextResponse.json({ ok: true, onboardingStatus, emailed });
}
