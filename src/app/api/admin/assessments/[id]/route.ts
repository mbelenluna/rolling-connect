import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminApi } from '@/lib/api-auth';
import { getAssessmentLanguage } from '@/lib/assessment-languages';
import type { RecordingPart } from '@/lib/onboarding';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const a = await prisma.assessmentAttempt.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, approvedAt: true, rejectedAt: true } },
      onboarding: { include: { documents: { select: { id: true, type: true, version: true, signedName: true, signedAt: true, ipAddress: true } } } },
      segments: { orderBy: { orderIndex: 'asc' } },
    },
  });
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const english =
    a.segments.find((s) => s.kind === 'ENGLISH') ??
    (a.englishFromAttemptId
      ? await prisma.assessmentSegment.findFirst({ where: { attemptId: a.englishFromAttemptId, kind: 'ENGLISH' } })
      : null);

  const parts = (a.recordingParts as unknown as RecordingPart[]) ?? [];
  return NextResponse.json({
    id: a.id,
    user: a.user,
    onboardingStatus: a.onboarding.status,
    documents: a.onboarding.documents,
    language: a.targetLanguage,
    languageName: getAssessmentLanguage(a.targetLanguage).name,
    attemptNumber: a.attemptNumber,
    status: a.status,
    startedAt: a.startedAt,
    submittedAt: a.submittedAt,
    gradedAt: a.gradedAt,
    gradingError: a.gradingError,
    gradingAttempts: a.gradingAttempts,
    consentedAt: a.consentedAt,
    consentVersion: a.consentVersion,
    overallScore: a.overallScore,
    recommendation: a.recommendation,
    criticalErrorCount: a.criticalErrorCount,
    aiConfidence: a.aiConfidence,
    report: a.report,
    adminDecision: a.adminDecision,
    adminNotes: a.adminNotes,
    reviewedAt: a.reviewedAt,
    mediaDeletedAt: a.mediaDeletedAt,
    englishReusedFrom: a.englishFromAttemptId,
    scenario: a.scenarioMeta,
    recordingParts: parts.map((p) => ({ part: p.part, mimeType: p.mimeType, bytes: p.bytes, durationMs: p.durationMs })),
    english: english
      ? { segmentId: english.id, question: english.sourceText, transcript: english.transcript, hasAudio: !!english.responseAudioKey, speechSeconds: Math.round((english.speechDurationMs ?? 0) / 1000) }
      : null,
    segments: a.segments
      .filter((s) => s.kind === 'INTERPRET')
      .map((s) => ({
        id: s.id,
        index: s.orderIndex,
        speaker: s.speaker,
        speakerLanguage: s.speakerLanguage,
        sourceText: s.sourceText,
        referenceText: s.referenceText,
        transcript: s.transcript,
        transcriptConfidence: s.transcriptConfidence,
        sttStatus: s.sttStatus,
        hasAudio: !!s.responseAudioKey,
        responseDurationMs: s.responseDurationMs,
      })),
  });
}
