import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireInterpreterApi } from '@/lib/api-auth';
import { allDocumentsSigned } from '@/lib/onboarding';
import { FORM_LANGUAGES } from '@/lib/form-languages';
import { getAssessmentLanguage, isAutomatedAssessmentSupported } from '@/lib/assessment-languages';
import { aiConfigured } from '@/lib/assessment-ai';
import { speechConfigured } from '@/lib/assessment-speech';
import { pickEnglishQuestion, prepareAttemptScenario } from '@/lib/assessment-scenarios';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** Follows the "reuse English from" chain back to the attempt that owns the English recording. */
async function findReusableEnglishAttemptId(onboardingId: string, excludeLanguage: string): Promise<string | null> {
  const candidates = await prisma.assessmentAttempt.findMany({
    where: {
      onboardingId,
      mediaDeletedAt: null,
      NOT: [{ targetLanguage: excludeLanguage }, { adminDecision: 'RETEST_REQUESTED' }],
      status: { not: 'IN_PROGRESS' },
    },
    orderBy: { createdAt: 'desc' },
    include: { segments: { where: { kind: 'ENGLISH' }, select: { responseAudioKey: true } } },
  });
  for (const c of candidates) {
    if (c.segments[0]?.responseAudioKey) return c.id;
    if (c.englishFromAttemptId) return c.englishFromAttemptId;
  }
  return null;
}

export async function POST(req: Request) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;

  const { targetLanguage } = (await req.json().catch(() => ({}))) as { targetLanguage?: string };
  if (!targetLanguage || targetLanguage === 'en' || !FORM_LANGUAGES.some((l) => l.code === targetLanguage && !l.vriOnly)) {
    return NextResponse.json({ error: 'Choose a valid language' }, { status: 400 });
  }
  if (!aiConfigured() || !speechConfigured()) {
    return NextResponse.json({ error: 'The assessment is temporarily unavailable. Please try again later.' }, { status: 503 });
  }

  const onboarding = await prisma.interpreterOnboarding.findUnique({ where: { userId: auth.userId } });
  if (!onboarding) return NextResponse.json({ error: 'Onboarding has not been activated' }, { status: 403 });
  if (!(await allDocumentsSigned(auth.userId))) {
    return NextResponse.json({ error: 'Please sign your documents before starting the assessment.' }, { status: 403 });
  }
  if (!isAutomatedAssessmentSupported(targetLanguage)) {
    logAudit({ userId: auth.userId, action: 'assessment_language_unsupported', entityType: 'onboarding', entityId: onboarding.id, metadata: { language: targetLanguage } });
    return NextResponse.json(
      { error: `The automated assessment is not yet available for ${getAssessmentLanguage(targetLanguage).name}. Our team will contact you about a manual assessment.`, code: 'MANUAL_ASSESSMENT' },
      { status: 409 }
    );
  }

  const previous = await prisma.assessmentAttempt.findMany({
    where: { onboardingId: onboarding.id, targetLanguage },
    orderBy: { createdAt: 'asc' },
  });
  const latest = previous[previous.length - 1];
  if (latest) {
    if (latest.status === 'IN_PROGRESS') return NextResponse.json({ attemptId: latest.id, resumed: true });
    if (latest.adminDecision !== 'RETEST_REQUESTED') {
      return NextResponse.json({ error: 'You have already submitted an assessment for this language.' }, { status: 409 });
    }
  }

  const englishFrom = await findReusableEnglishAttemptId(onboarding.id, targetLanguage);
  const question = englishFrom ? null : pickEnglishQuestion();

  const attempt = await prisma.assessmentAttempt.create({
    data: {
      onboardingId: onboarding.id,
      userId: auth.userId,
      targetLanguage,
      attemptNumber: previous.length + 1,
      englishQuestion: question,
      englishFromAttemptId: englishFrom,
      scenarioMeta: { state: 'PREPARING' },
      segments: question
        ? { create: { kind: 'ENGLISH', orderIndex: 0, speakerLanguage: 'en', sourceText: question } }
        : undefined,
    },
  });

  // Scenario generation takes a while; run it in the background while the candidate does the device check.
  setTimeout(() => {
    prepareAttemptScenario(attempt.id).catch((e) => console.error('[assessment] scenario preparation failed', e));
  }, 0);

  logAudit({ userId: auth.userId, action: 'assessment_started', entityType: 'assessment_attempt', entityId: attempt.id, metadata: { language: targetLanguage, attemptNumber: attempt.attemptNumber } });
  return NextResponse.json({ attemptId: attempt.id });
}
