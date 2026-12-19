import { prisma } from '@/lib/prisma';
import { requireAdminApi } from '@/lib/api-auth';
import { streamObject } from '@/lib/assessment-storage';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; docId: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const { id, docId } = await params;
  const doc = await prisma.signedDocument.findUnique({ where: { id: docId } });
  if (!doc || doc.userId !== id) return new Response('Not found', { status: 404 });
  return streamObject(doc.pdfKey, 'application/pdf', null, `${doc.type}-${doc.version}-signed.pdf`);
}
