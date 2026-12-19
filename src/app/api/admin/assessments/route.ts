import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { requireAdminApi } from '@/lib/api-auth';
import { getAssessmentLanguage } from '@/lib/assessment-languages';
import { requeueStaleGrading } from '@/lib/assessment-grading';
import { purgeExpiredMedia } from '@/lib/assessment-retention';

let lastRetentionRun = 0;

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  // Opportunistic recovery for grading interrupted by a restart.
  requeueStaleGrading().catch(() => {});
  if (Date.now() - lastRetentionRun > 60 * 60 * 1000) {
    lastRetentionRun = Date.now();
    purgeExpiredMedia().catch(() => {});
  }

  const url = new URL(req.url);
  const language = url.searchParams.get('language');
  const status = url.searchParams.get('status'); // PENDING_REVIEW | APPROVED | REJECTED | RETEST_REQUESTED | IN_PROGRESS | GRADING | GRADING_FAILED
  const recommendation = url.searchParams.get('recommendation');
  const minScore = parseFloat(url.searchParams.get('minScore') ?? '');
  const maxScore = parseFloat(url.searchParams.get('maxScore') ?? '');
  const q = url.searchParams.get('q')?.trim();

  const where: Prisma.AssessmentAttemptWhereInput = {};
  if (language) where.targetLanguage = language;
  if (recommendation) where.recommendation = recommendation;
  if (Number.isFinite(minScore) || Number.isFinite(maxScore)) {
    where.overallScore = { ...(Number.isFinite(minScore) ? { gte: minScore } : {}), ...(Number.isFinite(maxScore) ? { lte: maxScore } : {}) };
  }
  if (q) where.user = { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] };
  if (status === 'PENDING_REVIEW') {
    where.status = 'GRADED';
    where.adminDecision = null;
  } else if (status === 'SUBMITTED') {
    where.status = { in: ['SUBMITTED', 'GRADING'] };
  } else if (status === 'APPROVED' || status === 'REJECTED' || status === 'RETEST_REQUESTED') {
    where.adminDecision = status;
  } else if (status === 'IN_PROGRESS' || status === 'GRADING_FAILED' || status === 'GRADED') {
    where.status = status;
  }

  const attempts = await prisma.assessmentAttempt.findMany({
    where,
    orderBy: [{ submittedAt: 'desc' }, { startedAt: 'desc' }],
    take: 300,
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  return NextResponse.json(
    attempts.map((a) => ({
      id: a.id,
      userId: a.userId,
      name: a.user.name,
      email: a.user.email,
      language: a.targetLanguage,
      languageName: getAssessmentLanguage(a.targetLanguage).name,
      attemptNumber: a.attemptNumber,
      status: a.status,
      overallScore: a.overallScore,
      recommendation: a.recommendation,
      criticalErrorCount: a.criticalErrorCount,
      aiConfidence: a.aiConfidence,
      adminDecision: a.adminDecision,
      submittedAt: a.submittedAt,
      startedAt: a.startedAt,
      mediaDeleted: !!a.mediaDeletedAt,
    }))
  );
}
