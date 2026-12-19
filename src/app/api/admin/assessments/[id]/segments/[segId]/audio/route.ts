import { prisma } from '@/lib/prisma';
import { requireAdminApi } from '@/lib/api-auth';
import { streamObject } from '@/lib/assessment-storage';

export const dynamic = 'force-dynamic';

/** Streams the interpreter's recorded response (default) or the AI speaker's prompt (?kind=prompt). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; segId: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const { id, segId } = await params;
  const wantPrompt = new URL(req.url).searchParams.get('kind') === 'prompt';

  const [seg, requested] = await Promise.all([
    prisma.assessmentSegment.findUnique({ where: { id: segId }, include: { attempt: { select: { mediaDeletedAt: true } } } }),
    prisma.assessmentAttempt.findUnique({ where: { id }, select: { englishFromAttemptId: true } }),
  ]);
  // An attempt may reuse the English answer recorded in an earlier attempt of the same onboarding.
  const belongs = !!seg && !!requested && (seg.attemptId === id || (seg.kind === 'ENGLISH' && seg.attemptId === requested.englishFromAttemptId));
  if (!seg || !belongs || seg.attempt.mediaDeletedAt) return new Response('Not found', { status: 404 });

  const key = wantPrompt ? seg.promptAudioKey : seg.responseAudioKey;
  if (!key) return new Response('Not found', { status: 404 });
  const mime = wantPrompt ? 'audio/mpeg' : seg.responseMimeType || 'audio/webm';
  return streamObject(key, mime, req.headers.get('range'));
}
