import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/api-auth';
import { getAssessmentConfig, saveAssessmentConfig } from '@/lib/assessment-config-store';
import { purgeExpiredMedia } from '@/lib/assessment-retention';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  return NextResponse.json(await getAssessmentConfig());
}

export async function PUT(req: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  const config = await saveAssessmentConfig(body);
  logAudit({ userId: auth.userId, action: 'assessment_config_changed', entityType: 'system', metadata: { passThreshold: config.passThreshold, reviewThreshold: config.reviewThreshold, retentionDays: config.retentionDays } });
  return NextResponse.json(config);
}

/** POST: delete recordings older than the retention period now. */
export async function POST() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const purged = await purgeExpiredMedia();
  logAudit({ userId: auth.userId, action: 'assessment_retention_purge', entityType: 'system', metadata: { purged } });
  return NextResponse.json({ ok: true, purged });
}
