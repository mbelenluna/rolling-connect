import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireInterpreterApi } from '@/lib/api-auth';
import { getAssessmentLanguage } from '@/lib/assessment-languages';
import { prepareAttemptScenario } from '@/lib/assessment-scenarios';
import { getAssessmentConfig } from '@/lib/assessment-config-store';
import { RECORDING_CONSENT_TEXT } from '@/lib/onboarding-documents';

export const dynamic = 'force-dynamic';

/**
 * Session state used by the assessment runner (including resuming after an interruption).
 * Deliberately excludes all scenario text, reference interpretations, scores, and reports.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id },
    include: {
      segments: {
        orderBy: { orderIndex: 'asc' },
        select: { id: true, kind: true, orderIndex: true, speaker: true, speakerLanguage: true, responseAudioKey: true },
      },
    },
  });
  if (!attempt || attempt.userId !== auth.userId) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const meta = (attempt.scenarioMeta ?? {}) as { state?: string };
  const interpSegs = attempt.segments.filter((s) => s.kind === 'INTERPRET');
  let scenarioState: 'PREPARING' | 'READY' | 'FAILED' = interpSegs.length > 0 ? 'READY' : meta.state === 'FAILED' ? 'FAILED' : 'PREPARING';

  // Recover from a server restart that interrupted background scenario generation.
  if (scenarioState === 'PREPARING' && Date.now() - attempt.startedAt.getTime() > 3 * 60 * 1000) {
    setTimeout(() => prepareAttemptScenario(attempt.id).catch(() => {}), 0);
  }
  if (scenarioState === 'FAILED') {
    // Allow another try the next time the page is polled.
    await prisma.assessmentAttempt.update({ where: { id }, data: { scenarioMeta: { state: 'PREPARING' } } });
    setTimeout(() => prepareAttemptScenario(attempt.id).catch(() => {}), 0);
    scenarioState = 'PREPARING';
  }

  const english = attempt.segments.find((s) => s.kind === 'ENGLISH');
  const config = await getAssessmentConfig();
  const parts = (attempt.recordingParts as unknown[]) ?? [];

  return NextResponse.json({
    id: attempt.id,
    status: attempt.status,
    targetLanguage: attempt.targetLanguage,
    targetName: getAssessmentLanguage(attempt.targetLanguage).name,
    consented: !!attempt.consentedAt,
    consentText: RECORDING_CONSENT_TEXT,
    englishRequired: !!english,
    englishSegmentId: english?.id ?? null,
    englishQuestion: attempt.englishQuestion,
    englishDone: english ? !!english.responseAudioKey : true,
    minEnglishSeconds: config.minEnglishSpeechSeconds,
    scenarioState,
    turns: interpSegs.map((s) => ({
      id: s.id,
      index: s.orderIndex,
      speaker: s.speaker,
      language: s.speakerLanguage,
      responded: !!s.responseAudioKey,
    })),
    recordingParts: parts.length,
  });
}
