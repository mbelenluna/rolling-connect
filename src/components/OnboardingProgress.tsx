'use client';

export type OnboardingStatusValue =
  | 'ACTIVATED'
  | 'DOCUMENTS_SIGNED'
  | 'ASSESSMENT_SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'RETEST_REQUIRED'
  | 'REJECTED';

/** Number of completed steps for each status (out of 7). */
function completedSteps(status: OnboardingStatusValue): number {
  switch (status) {
    case 'ACTIVATED': return 0;
    case 'DOCUMENTS_SIGNED': return 2;
    case 'ASSESSMENT_SUBMITTED': return 3;
    case 'UNDER_REVIEW': return 4;
    case 'RETEST_REQUIRED':
    case 'REJECTED':
    case 'APPROVED': return 6;
  }
}

export function onboardingStatusLabel(status: OnboardingStatusValue): string {
  switch (status) {
    case 'ACTIVATED': return 'Documents pending';
    case 'DOCUMENTS_SIGNED': return 'Assessment pending';
    case 'ASSESSMENT_SUBMITTED': return 'Assessment submitted';
    case 'UNDER_REVIEW': return 'Under review';
    case 'APPROVED': return 'Approved';
    case 'RETEST_REQUIRED': return 'Retest required';
    case 'REJECTED': return 'Not approved';
  }
}

export default function OnboardingProgress({ status, compact = false }: { status: OnboardingStatusValue; compact?: boolean }) {
  const done = completedSteps(status);
  const finalLabel = status === 'RETEST_REQUIRED' ? 'Retest required' : status === 'REJECTED' ? 'Not approved' : 'Approved';
  const finalTone = status === 'RETEST_REQUIRED' ? 'amber' : status === 'REJECTED' ? 'red' : 'green';
  const steps = [
    'Documents pending',
    'Documents signed',
    'Assessment pending',
    'Assessment submitted',
    'Under review',
    'Assessment completed',
    finalLabel,
  ];
  const isFinal = status === 'APPROVED' || status === 'RETEST_REQUIRED' || status === 'REJECTED';

  return (
    <ol className={`grid gap-2 ${compact ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-7'}`} aria-label="Onboarding progress">
      {steps.map((label, i) => {
        const isLast = i === steps.length - 1;
        const complete = isLast ? isFinal : i < done;
        const current = !complete && i === (isFinal ? -1 : done);
        const tone = isLast && isFinal ? finalTone : 'brand';
        const circle = complete
          ? tone === 'amber' ? 'bg-amber-500 text-white' : tone === 'red' ? 'bg-red-600 text-white' : tone === 'green' ? 'bg-green-600 text-white' : 'bg-brand-600 text-white'
          : current ? 'bg-brand-100 text-brand-700 ring-2 ring-brand-600' : 'bg-slate-100 text-slate-400';
        return (
          <li key={label} className="flex lg:flex-col items-center lg:text-center gap-2" aria-current={current ? 'step' : undefined}>
            <span className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold ${circle}`}>
              {complete ? '✓' : i + 1}
            </span>
            <span className={`text-xs leading-tight ${complete || current ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
