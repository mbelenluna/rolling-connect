'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import OnboardingProgress, { OnboardingStatusValue } from './OnboardingProgress';

type Summary = {
  activated: boolean;
  status?: OnboardingStatusValue;
  languages?: { code: string; name: string; attemptStatus: string | null; decision: string | null }[];
};

/** Dashboard banner + progress for interpreters whose onboarding an admin has activated. Renders nothing otherwise. */
export default function OnboardingBanner() {
  const [data, setData] = useState<Summary | null>(null);

  useEffect(() => {
    fetch('/api/interpreter/onboarding')
      .then((r) => (r.ok ? r.json() : { activated: false }))
      .then(setData)
      .catch(() => setData({ activated: false }));
  }, []);

  if (!data?.activated || !data.status) return null;
  const status = data.status;

  if (status === 'ACTIVATED') {
    return (
      <div className="mb-8 p-5 rounded-xl border border-brand-200 bg-brand-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4" role="region" aria-label="Onboarding">
        <div>
          <p className="text-lg font-semibold text-brand-900">Your onboarding documents are ready!</p>
          <p className="text-sm text-brand-800 mt-1">Sign your agreements and complete the interpreter assessment to continue.</p>
        </div>
        <Link href="/onboarding" className="shrink-0 px-5 py-2.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 text-center">
          Start onboarding
        </Link>
      </div>
    );
  }

  const hasInProgress = data.languages?.some((l) => l.attemptStatus === 'IN_PROGRESS');
  const cta =
    status === 'DOCUMENTS_SIGNED' ? (hasInProgress ? 'Continue assessment' : 'Start assessment')
    : status === 'RETEST_REQUIRED' ? 'Start retest'
    : hasInProgress ? 'Continue assessment' : null;

  return (
    <div className="mb-8 p-5 rounded-xl border border-slate-200 bg-white" role="region" aria-label="Onboarding progress">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h2 className="font-semibold text-slate-900">Your onboarding</h2>
        {cta && (
          <Link href="/onboarding" className="px-4 py-2 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 text-center text-sm">
            {cta}
          </Link>
        )}
      </div>
      <OnboardingProgress status={status} compact />
      {status === 'APPROVED' && (
        <p className="mt-4 text-sm text-slate-600">
          You passed the assessment. Rolling Connect is still in its launch phase, so you will not receive live requests yet. We will email you when calls are enabled for your account.
        </p>
      )}
      {(status === 'ASSESSMENT_SUBMITTED' || status === 'UNDER_REVIEW') && (
        <p className="mt-4 text-sm text-slate-600">Your assessment has been submitted. We will email you when the review is complete.</p>
      )}
    </div>
  );
}
