import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireInterpreterApi, loadOwnAttempt } from '@/lib/api-auth';
import { putObject } from '@/lib/assessment-storage';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 40 * 1024 * 1024;

/** Receives the interpreter's recorded audio for one segment. Safe to retry (overwrites the same object). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; segId: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id, segId } = await params;
  const attempt = await loadOwnAttempt(id, auth.userId);
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!attempt.consentedAt) return NextResponse.json({ error: 'Consent required' }, { status: 403 });
  if (attempt.status !== 'IN_PROGRESS') return NextResponse.json({ error: 'Assessment is closed' }, { status: 409 });

  const seg = await prisma.assessmentSegment.findUnique({ where: { id: segId } });
  if (!seg || seg.attemptId !== id) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const url = new URL(req.url);
  const durationMs = Math.max(0, Math.min(15 * 60 * 1000, parseInt(url.searchParams.get('durationMs') ?? '0', 10) || 0));
  const voicedMs = Math.max(0, Math.min(durationMs, parseInt(url.searchParams.get('voicedMs') ?? '0', 10) || 0));
  const mimeType = (req.headers.get('content-type') || 'audio/webm').slice(0, 80);

  const data = Buffer.from(await req.arrayBuffer());
  if (data.length < 200 || data.length > MAX_BYTES) return NextResponse.json({ error: 'Invalid audio size' }, { status: 400 });

  const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';
  const key = `attempts/${id}/audio/${seg.id}.${ext}`;
  await putObject(key, data);
  await prisma.assessmentSegment.update({
    where: { id: seg.id },
    data: {
      responseAudioKey: key,
      responseMimeType: mimeType,
      responseDurationMs: durationMs,
      voicedMs,
      respondedAt: new Date(),
      transcript: null,
      sttStatus: null,
    },
  });
  return NextResponse.json({ ok: true });
}
