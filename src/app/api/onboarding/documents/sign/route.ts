import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireInterpreterApi } from '@/lib/api-auth';
import { getDocument, documentHash } from '@/lib/onboarding-documents';
import { renderSignedPdf } from '@/lib/signed-document-pdf';
import { putObject } from '@/lib/assessment-storage';
import { clientIp, recomputeOnboardingStatus } from '@/lib/onboarding';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { type?: string; typedName?: string; agree?: boolean };
  const doc = body.type ? getDocument(body.type) : undefined;
  if (!doc) return NextResponse.json({ error: 'Unknown document' }, { status: 400 });
  const typedName = (body.typedName ?? '').trim().replace(/\s+/g, ' ');
  if (typedName.length < 3 || !typedName.includes(' ')) {
    return NextResponse.json({ error: 'Please type your full legal name (first and last name).' }, { status: 400 });
  }
  if (typedName.length > 120) return NextResponse.json({ error: 'Name is too long' }, { status: 400 });
  if (body.agree !== true) return NextResponse.json({ error: 'You must confirm that you have read and agree to this document.' }, { status: 400 });

  const onboarding = await prisma.interpreterOnboarding.findUnique({ where: { userId: auth.userId } });
  if (!onboarding) return NextResponse.json({ error: 'Onboarding has not been activated' }, { status: 403 });

  const existing = await prisma.signedDocument.findUnique({
    where: { userId_type_version: { userId: auth.userId, type: doc.type, version: doc.version } },
  });
  if (existing) return NextResponse.json({ ok: true, signedId: existing.id, alreadySigned: true });

  const signedAt = new Date();
  const ip = clientIp(req);
  const hash = documentHash(doc);
  const pdf = await renderSignedPdf({ doc, signedName: typedName, signedAt, ipAddress: ip, contentHash: hash, accountEmail: auth.email });
  const record = await prisma.signedDocument.create({
    data: {
      onboardingId: onboarding.id,
      userId: auth.userId,
      type: doc.type,
      version: doc.version,
      signedName: typedName,
      signedAt,
      ipAddress: ip,
      userAgent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
      contentHash: hash,
      pdfKey: `documents/${auth.userId}/${doc.type}-${doc.version}.pdf`,
    },
  });
  await putObject(record.pdfKey, pdf);

  const status = await recomputeOnboardingStatus(onboarding.id);
  logAudit({ userId: auth.userId, action: 'onboarding_document_signed', entityType: 'signed_document', entityId: record.id, metadata: { type: doc.type, version: doc.version }, ipAddress: ip });
  return NextResponse.json({ ok: true, signedId: record.id, status });
}
