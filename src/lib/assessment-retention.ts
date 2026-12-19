import { prisma } from './prisma';
import { deletePrefix } from './assessment-storage';
import { getAssessmentConfig } from './assessment-config-store';

/** Deletes recordings, response audio, and cached prompt audio for an attempt. Transcripts/reports remain. */
export async function purgeAttemptMedia(attemptId: string): Promise<boolean> {
  const attempt = await prisma.assessmentAttempt.findUnique({ where: { id: attemptId }, select: { id: true, status: true } });
  if (!attempt || attempt.status === 'IN_PROGRESS') return false;
  await deletePrefix(`attempts/${attemptId}`);
  await prisma.assessmentSegment.updateMany({ where: { attemptId }, data: { responseAudioKey: null, promptAudioKey: null } });
  await prisma.assessmentAttempt.update({ where: { id: attemptId }, data: { mediaDeletedAt: new Date(), recordingParts: [] } });
  return true;
}

/** Purges media for graded attempts older than the configured retention period. Returns how many were purged. */
export async function purgeExpiredMedia(): Promise<number> {
  const { retentionDays } = await getAssessmentConfig();
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const expired = await prisma.assessmentAttempt.findMany({
    where: { mediaDeletedAt: null, status: { in: ['GRADED', 'GRADING_FAILED'] }, submittedAt: { lt: cutoff } },
    select: { id: true },
    take: 200,
  });
  let n = 0;
  for (const a of expired) if (await purgeAttemptMedia(a.id)) n++;
  return n;
}
