import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/api-auth';
import { purgeAttemptMedia } from '@/lib/assessment-retention';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** Permanently deletes the recordings and audio clips for one attempt (transcripts and the report are kept). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const ok = await purgeAttemptMedia(id);
  if (!ok) return NextResponse.json({ error: 'Not found or still in progress' }, { status: 404 });
  logAudit({ userId: auth.userId, action: 'assessment_media_deleted', entityType: 'assessment_attempt', entityId: id });
  return NextResponse.json({ ok: true });
}
