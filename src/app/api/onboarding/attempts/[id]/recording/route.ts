import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { requireInterpreterApi, loadOwnAttempt } from '@/lib/api-auth';
import { putObject, concatChunks, listObjects } from '@/lib/assessment-storage';
import type { RecordingPart } from '@/lib/onboarding';

export const dynamic = 'force-dynamic';

const MAX_CHUNK_BYTES = 25 * 1024 * 1024;

function extFor(mime: string): string {
  return mime.includes('mp4') ? 'mp4' : 'webm';
}

/** Turns any chunk directory that was never finalized (browser closed mid-assessment) into a playable part file. */
async function finalizeDanglingParts(attemptId: string, parts: RecordingPart[]): Promise<RecordingPart[]> {
  const known = new Set(parts.map((p) => p.part));
  const entries = await listObjects(`attempts/${attemptId}/rec`);
  const next = [...parts];
  for (const name of entries) {
    const m = /^part-(\d+)$/.exec(name);
    if (!m) continue;
    const n = parseInt(m[1], 10);
    if (known.has(n)) continue;
    const key = `attempts/${attemptId}/rec/part-${n}.webm`;
    const bytes = await concatChunks(`attempts/${attemptId}/rec/part-${n}`, key);
    if (bytes > 0) next.push({ part: n, key, mimeType: 'video/webm', bytes, durationMs: 0 });
  }
  return next.sort((a, b) => a.part - b.part);
}

/** Upload one recorded chunk. Idempotent per (part, seq), so the client can safely retry. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const attempt = await loadOwnAttempt(id, auth.userId);
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!attempt.consentedAt) return NextResponse.json({ error: 'Consent required' }, { status: 403 });
  if (attempt.status !== 'IN_PROGRESS' || attempt.mediaDeletedAt) return NextResponse.json({ error: 'Assessment is closed' }, { status: 409 });

  const url = new URL(req.url);
  const part = parseInt(url.searchParams.get('part') ?? '', 10);
  const seq = parseInt(url.searchParams.get('seq') ?? '', 10);
  if (!Number.isInteger(part) || part < 1 || part > 50 || !Number.isInteger(seq) || seq < 0 || seq > 100000) {
    return NextResponse.json({ error: 'Invalid chunk parameters' }, { status: 400 });
  }
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length === 0 || data.length > MAX_CHUNK_BYTES) return NextResponse.json({ error: 'Invalid chunk size' }, { status: 400 });

  await putObject(`attempts/${id}/rec/part-${part}/${String(seq).padStart(6, '0')}.chunk`, data);
  return NextResponse.json({ ok: true });
}

/**
 * POST { action: 'start' } -> finalizes leftovers from interrupted sessions and returns the next part number.
 * POST { action: 'complete', part, mimeType, durationMs } -> stitches the uploaded chunks into one file.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const attempt = await loadOwnAttempt(id, auth.userId);
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!attempt.consentedAt) return NextResponse.json({ error: 'Consent required' }, { status: 403 });
  if (attempt.status !== 'IN_PROGRESS') return NextResponse.json({ error: 'Assessment is closed' }, { status: 409 });

  const body = (await req.json().catch(() => ({}))) as { action?: string; part?: number; mimeType?: string; durationMs?: number };
  let parts = (attempt.recordingParts as unknown as RecordingPart[]) ?? [];

  if (body.action === 'start') {
    parts = await finalizeDanglingParts(id, parts);
    await prisma.assessmentAttempt.update({ where: { id }, data: { recordingParts: parts as unknown as Prisma.InputJsonValue } });
    const nextPart = Math.max(0, ...parts.map((p) => p.part), ...(await listObjects(`attempts/${id}/rec`)).map((n) => parseInt(/^part-(\d+)/.exec(n)?.[1] ?? '0', 10))) + 1;
    return NextResponse.json({ part: nextPart });
  }

  if (body.action === 'complete') {
    const part = body.part;
    if (!Number.isInteger(part) || (part as number) < 1) return NextResponse.json({ error: 'Invalid part' }, { status: 400 });
    const mimeType = typeof body.mimeType === 'string' && body.mimeType ? body.mimeType.slice(0, 80) : 'video/webm';
    if (!parts.some((p) => p.part === part)) {
      const key = `attempts/${id}/rec/part-${part}.${extFor(mimeType)}`;
      const bytes = await concatChunks(`attempts/${id}/rec/part-${part}`, key);
      if (bytes > 0) {
        parts = [...parts, { part: part as number, key, mimeType, bytes, durationMs: Math.max(0, Math.round(body.durationMs ?? 0)) }].sort((a, b) => a.part - b.part);
        await prisma.assessmentAttempt.update({ where: { id }, data: { recordingParts: parts as unknown as Prisma.InputJsonValue } });
      }
    }
    return NextResponse.json({ ok: true, parts: parts.length });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
