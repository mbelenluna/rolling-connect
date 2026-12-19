import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { requireInterpreterApi, loadOwnAttempt } from '@/lib/api-auth';
import { recomputeOnboardingStatus, type RecordingPart } from '@/lib/onboarding';
import { queueGrading } from '@/lib/assessment-grading';
import { concatChunks, listObjects } from '@/lib/assessment-storage';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const attempt = await loadOwnAttempt(id, auth.userId);
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (attempt.status !== 'IN_PROGRESS') return NextResponse.json({ ok: true, alreadySubmitted: true });
  if (!attempt.consentedAt) return NextResponse.json({ error: 'Consent required' }, { status: 403 });

  const segments = await prisma.assessmentSegment.findMany({ where: { attemptId: id } });
  const pending = segments.filter((s) => !s.responseAudioKey);
  if (segments.filter((s) => s.kind === 'INTERPRET').length === 0 || pending.length > 0) {
    return NextResponse.json({ error: 'Please complete every part of the assessment before submitting.' }, { status: 400 });
  }

  // Make sure no recording chunks are left un-stitched.
  let parts = (attempt.recordingParts as unknown as RecordingPart[]) ?? [];
  const known = new Set(parts.map((p) => p.part));
  for (const name of await listObjects(`attempts/${id}/rec`)) {
    const m = /^part-(\d+)$/.exec(name);
    if (!m || known.has(parseInt(m[1], 10))) continue;
    const n = parseInt(m[1], 10);
    const key = `attempts/${id}/rec/part-${n}.webm`;
    const bytes = await concatChunks(`attempts/${id}/rec/part-${n}`, key);
    if (bytes > 0) parts = [...parts, { part: n, key, mimeType: 'video/webm', bytes, durationMs: 0 }];
  }
  parts.sort((a, b) => a.part - b.part);

  await prisma.assessmentAttempt.update({
    where: { id },
    data: { status: 'SUBMITTED', submittedAt: new Date(), recordingParts: parts as unknown as Prisma.InputJsonValue },
  });
  await recomputeOnboardingStatus(attempt.onboardingId);
  queueGrading(id);
  logAudit({ userId: auth.userId, action: 'assessment_submitted', entityType: 'assessment_attempt', entityId: id });
  return NextResponse.json({ ok: true });
}
