import { prisma } from '@/lib/prisma';
import { requireInterpreterApi, loadOwnAttempt } from '@/lib/api-auth';
import { getObject, objectExists, putObject, streamObject } from '@/lib/assessment-storage';
import { synthesizeSpeech } from '@/lib/assessment-speech';

export const dynamic = 'force-dynamic';

/**
 * Streams the AI speaker's audio for a segment. Text is never returned to the browser.
 * A turn is only playable once every earlier turn has been answered, so the script can't be previewed.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; segId: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id, segId } = await params;
  const attempt = await loadOwnAttempt(id, auth.userId);
  if (!attempt || !attempt.consentedAt || attempt.status !== 'IN_PROGRESS') return new Response('Not found', { status: 404 });

  const segments = await prisma.assessmentSegment.findMany({ where: { attemptId: id }, orderBy: { orderIndex: 'asc' } });
  const seg = segments.find((s) => s.id === segId);
  if (!seg) return new Response('Not found', { status: 404 });
  if (seg.kind === 'INTERPRET') {
    const blocked = segments.some((s) => s.kind === 'INTERPRET' && s.orderIndex < seg.orderIndex && !s.responseAudioKey);
    if (blocked) return new Response('Previous turns must be completed first', { status: 409 });
  }

  const key = `attempts/${id}/prompt/${seg.id}.mp3`;
  try {
    if (!(await objectExists(key))) {
      const audio = await synthesizeSpeech(seg.sourceText, seg.speakerLanguage, seg.kind === 'ENGLISH' ? 'PROMPT' : seg.speaker === 'PROVIDER' ? 'PROVIDER' : 'CLIENT');
      await putObject(key, audio);
      await prisma.assessmentSegment.update({ where: { id: seg.id }, data: { promptAudioKey: key } });
    } else {
      await getObject(key); // surfaces unreadable files as errors
    }
  } catch (e) {
    console.error('[assessment] prompt synthesis failed', e);
    return new Response('Could not generate audio', { status: 502 });
  }
  return streamObject(key, 'audio/mpeg', req.headers.get('range'));
}
