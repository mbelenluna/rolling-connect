import { prisma } from '@/lib/prisma';
import { requireInterpreterApi } from '@/lib/api-auth';
import { streamObject } from '@/lib/assessment-storage';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const doc = await prisma.signedDocument.findUnique({ where: { id } });
  if (!doc || doc.userId !== auth.userId) return new Response('Not found', { status: 404 });
  return streamObject(doc.pdfKey, 'application/pdf', null, `${doc.type}-${doc.version}-signed.pdf`);
}
