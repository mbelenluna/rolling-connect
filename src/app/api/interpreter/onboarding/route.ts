import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireInterpreterApi } from '@/lib/api-auth';
import { ONBOARDING_DOCUMENTS, DOCUMENT_VERSION } from '@/lib/onboarding-documents';
import { assessableLanguagesFromPairs, getAssessmentLanguage, isAutomatedAssessmentSupported } from '@/lib/assessment-languages';
import { FORM_LANGUAGES } from '@/lib/form-languages';

export const dynamic = 'force-dynamic';

/** Interpreter-facing onboarding summary. Never exposes scores, reports, or scenario text. */
export async function GET() {
  const auth = await requireInterpreterApi();
  if (!auth.ok) return auth.response;

  const onboarding = await prisma.interpreterOnboarding.findUnique({
    where: { userId: auth.userId },
    include: {
      documents: true,
      attempts: { orderBy: { createdAt: 'asc' }, select: { id: true, targetLanguage: true, attemptNumber: true, status: true, adminDecision: true, submittedAt: true } },
    },
  });
  if (!onboarding) return NextResponse.json({ activated: false });

  const profile = await prisma.interpreterProfile.findUnique({ where: { userId: auth.userId }, select: { languagePairs: true } });
  let codes = assessableLanguagesFromPairs(profile?.languagePairs);
  const selectable = codes.length === 0;
  if (selectable) codes = FORM_LANGUAGES.filter((l) => l.code !== 'en' && !l.vriOnly).map((l) => l.code);

  const languages = codes.map((code) => {
    const lang = getAssessmentLanguage(code);
    const attempts = onboarding.attempts.filter((a) => a.targetLanguage === code);
    const latest = attempts[attempts.length - 1];
    return {
      code,
      name: lang.name,
      automatedSupported: isAutomatedAssessmentSupported(code),
      attemptId: latest?.id ?? null,
      attemptStatus: latest?.status ?? null,
      decision: latest?.adminDecision ?? null,
      attemptsMade: attempts.length,
    };
  });

  return NextResponse.json({
    activated: true,
    status: onboarding.status,
    documentsSigned: ONBOARDING_DOCUMENTS.every((d) => onboarding.documents.some((s) => s.type === d.type && s.version === DOCUMENT_VERSION)),
    documentsSignedAt: onboarding.documentsSignedAt,
    languageSelectable: selectable,
    languages,
  });
}
