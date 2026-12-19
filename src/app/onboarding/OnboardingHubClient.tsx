'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import OnboardingProgress, { OnboardingStatusValue } from '@/components/OnboardingProgress';

type Language = {
  code: string;
  name: string;
  automatedSupported: boolean;
  attemptId: string | null;
  attemptStatus: string | null;
  decision: string | null;
  attemptsMade: number;
};

type Summary = {
  activated: boolean;
  status?: OnboardingStatusValue;
  documentsSigned?: boolean;
  languageSelectable?: boolean;
  languages?: Language[];
};

function languageState(l: Language): { label: string; tone: string; action: 'start' | 'continue' | 'retest' | null } {
  if (l.decision === 'APPROVED') return { label: 'Approved', tone: 'text-green-700 bg-green-50', action: null };
  if (l.decision === 'REJECTED') return { label: 'Not approved', tone: 'text-red-700 bg-red-50', action: null };
  if (l.decision === 'RETEST_REQUESTED') return { label: 'Retest required', tone: 'text-amber-700 bg-amber-50', action: 'retest' };
  if (l.attemptStatus === 'IN_PROGRESS') return { label: 'In progress', tone: 'text-brand-700 bg-brand-50', action: 'continue' };
  if (l.attemptStatus === 'SUBMITTED' || l.attemptStatus === 'GRADING') return { label: 'Submitted', tone: 'text-slate-700 bg-slate-100', action: null };
  if (l.attemptStatus) return { label: 'Under review', tone: 'text-slate-700 bg-slate-100', action: null };
  return { label: 'Not started', tone: 'text-slate-600 bg-slate-100', action: 'start' };
}

export default function OnboardingHubClient() {
  const router = useRouter();
  const [data, setData] = useState<Summary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [pickCode, setPickCode] = useState('');

  const load = useCallback(() => {
    fetch('/api/interpreter/onboarding')
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ activated: false }));
  }, []);
  useEffect(load, [load]);

  const start = async (code: string) => {
    setBusy(code);
    setError('');
    try {
      const res = await fetch('/api/onboarding/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetLanguage: code }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not start the assessment');
      router.push(`/onboarding/assessment/${json.attemptId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the assessment');
      setBusy(null);
    }
  };

  if (!data) return <div className="text-slate-600">Loading…</div>;

  if (!data.activated || !data.status) {
    return (
      <div className="p-6 bg-white border border-slate-200 rounded-xl">
        <h1 className="text-xl font-bold text-slate-900 mb-2">Onboarding</h1>
        <p className="text-slate-600">Your onboarding has not been activated yet. We will notify you when your documents are ready.</p>
        <Link href="/interpreter" className="inline-block mt-4 text-brand-700 font-medium hover:underline">Back to dashboard</Link>
      </div>
    );
  }

  const languages = data.languages ?? [];
  const canAssess = !!data.documentsSigned;
  const shown = data.languageSelectable ? languages.filter((l) => l.attemptId || l.code === pickCode) : languages;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Interpreter onboarding</h1>
        <p className="text-slate-600 mt-1">Complete these steps so our team can review your qualifications.</p>
      </div>

      <section className="p-5 bg-white rounded-xl border border-slate-200" aria-label="Progress">
        <OnboardingProgress status={data.status} />
      </section>

      <section className="p-5 bg-white rounded-xl border border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Step 1 — Sign your agreements</h2>
            <p className="text-sm text-slate-600 mt-1">Review and electronically sign the confidentiality agreement (NDA) and the independent contractor agreement.</p>
          </div>
          {data.documentsSigned ? (
            <Link href="/onboarding/documents" className="shrink-0 px-4 py-2 border border-slate-200 rounded-xl font-medium text-slate-700 hover:bg-slate-50 text-center text-sm">
              ✓ Signed — view copies
            </Link>
          ) : (
            <Link href="/onboarding/documents" className="shrink-0 px-5 py-2.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 text-center">
              Review and sign
            </Link>
          )}
        </div>
      </section>

      <section className={`p-5 bg-white rounded-xl border border-slate-200 ${canAssess ? '' : 'opacity-60'}`}>
        <h2 className="font-semibold text-slate-900">Step 2 — Interpreter assessment</h2>
        <p className="text-sm text-slate-600 mt-1">
          A short English speaking test followed by a consecutive interpreting exercise (you listen and take notes, then interpret). It takes about 15–20 minutes per language, is recorded on video,
          and requires a camera, a microphone, a quiet room, and a stable connection.
        </p>
        {!canAssess && <p className="mt-3 text-sm text-amber-700 bg-amber-50 rounded-lg p-3">Sign both documents to unlock the assessment.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700 bg-red-50 rounded-lg p-3">{error}</p>}

        {canAssess && (
          <div className="mt-4 space-y-3">
            {data.languageSelectable && (
              <div className="flex flex-col sm:flex-row gap-2">
                <label className="sr-only" htmlFor="lang-pick">Language to be assessed</label>
                <select id="lang-pick" value={pickCode} onChange={(e) => setPickCode(e.target.value)} className="flex-1 px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="">Choose a language to be assessed…</option>
                  {languages.filter((l) => !l.attemptId).map((l) => (
                    <option key={l.code} value={l.code}>{l.name}</option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 self-center">Tip: add your language pairs in your profile to see them here automatically.</p>
              </div>
            )}
            {shown.length === 0 && !data.languageSelectable && <p className="text-sm text-slate-600">Add language pairs to your profile to see which languages you can be assessed in.</p>}
            {shown.map((l) => {
              const st = languageState(l);
              return (
                <div key={l.code} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border border-slate-200 rounded-xl">
                  <div>
                    <p className="font-medium text-slate-900">English ↔ {l.name}</p>
                    <span className={`inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full ${st.tone}`}>{st.label}</span>
                    {!l.automatedSupported && <p className="text-xs text-slate-500 mt-1">The automated assessment is not yet available for this language. Our team will arrange a manual assessment.</p>}
                  </div>
                  {st.action && l.automatedSupported && (
                    <button
                      onClick={() => start(l.code)}
                      disabled={busy !== null}
                      className="shrink-0 px-5 py-2.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 disabled:opacity-50"
                    >
                      {busy === l.code ? 'Starting…' : st.action === 'continue' ? 'Continue assessment' : st.action === 'retest' ? 'Start retest' : 'Start assessment'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {data.status === 'APPROVED' && (
        <p className="text-sm text-slate-600 bg-green-50 border border-green-200 rounded-xl p-4">
          Congratulations, you passed! Rolling Connect is still in its launch phase, so you will not receive live requests yet. We will email you when calls are enabled for your account.
        </p>
      )}
    </div>
  );
}
