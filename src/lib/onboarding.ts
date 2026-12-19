import { prisma } from './prisma';
import { OnboardingStatus } from '@prisma/client';
import { DOCUMENT_VERSION, ONBOARDING_DOCUMENTS } from './onboarding-documents';

export async function signedDocumentTypes(userId: string): Promise<Set<string>> {
  const docs = await prisma.signedDocument.findMany({
    where: { userId, version: DOCUMENT_VERSION },
    select: { type: true },
  });
  return new Set(docs.map((d) => d.type));
}

export async function allDocumentsSigned(userId: string): Promise<boolean> {
  const signed = await signedDocumentTypes(userId);
  return ONBOARDING_DOCUMENTS.every((d) => signed.has(d.type));
}

/**
 * Derives the onboarding status from documents and the latest attempt per language.
 * Called after every event that can change it, so the status is never edited by hand.
 */
export async function recomputeOnboardingStatus(onboardingId: string): Promise<OnboardingStatus> {
  const onboarding = await prisma.interpreterOnboarding.findUnique({
    where: { id: onboardingId },
    include: { attempts: { orderBy: { createdAt: 'asc' } } },
  });
  if (!onboarding) throw new Error('Onboarding not found');

  const signed = await allDocumentsSigned(onboarding.userId);
  let status: OnboardingStatus;

  const latestByLang = new Map<string, (typeof onboarding.attempts)[number]>();
  for (const a of onboarding.attempts) latestByLang.set(a.targetLanguage, a);
  const submitted = Array.from(latestByLang.values()).filter((a) => a.status !== 'IN_PROGRESS');

  if (!signed) {
    status = 'ACTIVATED';
  } else if (submitted.length === 0) {
    status = 'DOCUMENTS_SIGNED';
  } else if (submitted.some((a) => a.adminDecision === 'RETEST_REQUESTED')) {
    status = 'RETEST_REQUIRED';
  } else if (submitted.some((a) => !a.adminDecision)) {
    status = submitted.some((a) => a.status === 'SUBMITTED' || a.status === 'GRADING') ? 'ASSESSMENT_SUBMITTED' : 'UNDER_REVIEW';
  } else if (submitted.some((a) => a.adminDecision === 'APPROVED')) {
    status = 'APPROVED';
  } else {
    status = 'REJECTED';
  }

  await prisma.interpreterOnboarding.update({
    where: { id: onboardingId },
    data: {
      status,
      documentsSignedAt: signed ? onboarding.documentsSignedAt ?? new Date() : null,
    },
  });
  return status;
}

export function clientIp(req: Request): string | null {
  const fwd = req.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0].trim() : req.headers.get('x-real-ip')) || null;
}

export type RecordingPart = { part: number; key: string; mimeType: string; bytes: number; durationMs: number };
