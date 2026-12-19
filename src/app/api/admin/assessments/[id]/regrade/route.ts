import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminApi } from '@/lib/api-auth';
import { queueGrading, rescoreAttempt } from '@/lib/assessment-grading';
import { recomputeOnboardingStatus } from '@/lib/onboarding';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** POST { mode: 'rescore' } re-applies the current weights/thresholds; { mode: 'regrade' } re-runs transcription + AI grading. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const { mode } = (await req.json().catch(() => ({}))) as { mode?: string };

  const attempt = await prisma.assessmentAttempt.findUnique({ where: { id } });
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (attempt.status === 'IN_PROGRESS') return NextResponse.json({ error: 'Not submitted yet' }, { status: 409 });

  if (mode === 'rescore') {
    try {
      await rescoreAttempt(id);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Rescore failed' }, { status: 400 });
    }
    logAudit({ userId: auth.userId, action: 'assessment_rescored', entityType: 'assessment_attempt', entityId: id });
    return NextResponse.json({ ok: true });
  }

  if (mode === 'regrade') {
    if (attempt.mediaDeletedAt) return NextResponse.json({ error: 'Recordings were deleted; cannot re-grade' }, { status: 409 });
    await prisma.assessmentAttempt.update({
      where: { id },
      data: { status: 'SUBMITTED', gradingAttempts: 0, gradingError: null, overallScore: null, recommendation: null, report: undefined },
    });
    // Clear transcripts so they are regenerated too.
    await prisma.assessmentSegment.updateMany({ where: { attemptId: id }, data: { transcript: null, sttStatus: null, transcriptConfidence: null, speechDurationMs: null } });
    await recomputeOnboardingStatus(attempt.onboardingId);
    queueGrading(id);
    logAudit({ userId: auth.userId, action: 'assessment_regrade_requested', entityType: 'assessment_attempt', entityId: id });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Invalid mode' }, { status: 400 });
}
