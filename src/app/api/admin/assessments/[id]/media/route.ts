import { prisma } from '@/lib/prisma';
import { requireAdminApi } from '@/lib/api-auth';
import { streamObject } from '@/lib/assessment-storage';
import type { RecordingPart } from '@/lib/onboarding';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** Streams one recording part (with Range support for seeking). Admin only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const partNo = parseInt(new URL(req.url).searchParams.get('part') ?? '1', 10);

  const a = await prisma.assessmentAttempt.findUnique({ where: { id }, select: { recordingParts: true, mediaDeletedAt: true } });
  if (!a || a.mediaDeletedAt) return new Response('Recording not available', { status: 404 });
  const part = ((a.recordingParts as unknown as RecordingPart[]) ?? []).find((p) => p.part === partNo);
  if (!part) return new Response('Not found', { status: 404 });

  if (!req.headers.get('range')) {
    logAudit({ userId: auth.userId, action: 'assessment_recording_viewed', entityType: 'assessment_attempt', entityId: id, metadata: { part: partNo } });
  }
  return streamObject(part.key, part.mimeType, req.headers.get('range'));
}
