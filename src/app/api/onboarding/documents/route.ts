import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireInterpreterApi } from '@/lib/api-auth';
import { ONBOARDING_DOCUMENTS, DOCUMENT_VERSION } from '@/lib/onboarding-documents';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;

  const onboarding = await prisma.interpreterOnboarding.findUnique({ where: { userId: auth.userId } });
  if (!onboarding) return NextResponse.json({ error: 'Onboarding has not been activated' }, { status: 403 });

  const signed = await prisma.signedDocument.findMany({ where: { userId: auth.userId, version: DOCUMENT_VERSION } });
  return NextResponse.json({
    accountName: auth.name,
    documents: ONBOARDING_DOCUMENTS.map((d) => {
      const s = signed.find((x) => x.type === d.type);
      return {
        type: d.type,
        title: d.title,
        version: d.version,
        sections: d.sections,
        signed: !!s,
        signedId: s?.id ?? null,
        signedName: s?.signedName ?? null,
        signedAt: s?.signedAt ?? null,
      };
    }),
  });
}
