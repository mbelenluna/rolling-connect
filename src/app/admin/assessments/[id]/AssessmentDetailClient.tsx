'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { CRITERIA } from '@/lib/assessment-scoring';
import { recommendationBadge } from '../AssessmentsClient';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Detail = any;

const STATUS_STYLE: Record<string, string> = {
  accurate: 'bg-green-50 text-green-700',
  minor_issues: 'bg-amber-50 text-amber-700',
  major_issues: 'bg-red-50 text-red-700',
  omitted: 'bg-red-50 text-red-700',
};

export default function AssessmentDetailClient({ id }: { id: string }) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [part, setPart] = useState(1);
  const [notes, setNotes] = useState('');
  const [notify, setNotify] = useState(true);
  const [alsoApprove, setAlsoApprove] = useState(false);
  const [alsoReject, setAlsoReject] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    fetch(`/api/admin/assessments/${id}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Failed to load');
        setD(j);
        setNotes((n) => n || j.adminNotes || '');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'));
  }, [id]);
  useEffect(load, [load]);

  // Poll while grading is in flight.
  useEffect(() => {
    if (!d || !['SUBMITTED', 'GRADING'].includes(d.status)) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [d, load]);

  const post = async (url: string, body: unknown, ok: string) => {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Action failed');
      setMsg(ok);
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const decide = (decision: string) => {
    if (decision === 'REJECTED' && !confirm('Reject this assessment and notify the interpreter?')) return;
    post(`/api/admin/assessments/${id}/decision`, { decision, notes, notify, alsoApproveAccount: decision === 'APPROVED' && alsoApprove, alsoRejectAccount: decision === 'REJECTED' && alsoReject }, 'Decision saved.');
  };

  if (error) return <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700">{error}</div>;
  if (!d) return <div className="text-slate-500">Loading…</div>;

  const report = d.report as any | null;
  const rec = recommendationBadge(d.recommendation);
  const pct = report?.scores?.pct ?? {};
  const pts = report?.scores?.points ?? {};
  const sumMax = (group: string) => CRITERIA.filter((c) => c.group === group).reduce((a, c) => a + (pts[c.key]?.max ?? 0), 0);
  const card = 'p-5 bg-white border border-slate-200 rounded-xl';

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/assessments" className="text-sm text-slate-600 hover:text-brand-600">← All assessments</Link>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">{d.user.name} — English ↔ {d.languageName}</h1>
        <p className="text-slate-600 text-sm">{d.user.email} · Attempt {d.attemptNumber} · Onboarding: {d.onboardingStatus.replace(/_/g, ' ').toLowerCase()}{d.user.approvedAt ? ' · Account approved' : ' · Account not yet approved'}</p>
      </div>

      {/* Summary */}
      <section className={card}>
        {['SUBMITTED', 'GRADING'].includes(d.status) && <p className="text-slate-600">AI grading in progress… this page refreshes automatically.</p>}
        {d.status === 'GRADING_FAILED' && <p className="text-red-700">Grading failed after {d.gradingAttempts} attempt(s): {d.gradingError}</p>}
        {d.status === 'IN_PROGRESS' && <p className="text-slate-600">The interpreter has not submitted this assessment yet.</p>}
        {report && (
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-xs text-slate-500">Overall score</p>
              <p className="text-4xl font-bold text-slate-900">{Math.round(d.overallScore)}<span className="text-lg text-slate-400">/100</span></p>
            </div>
            <div className="text-sm space-y-1">
              <p>English: <strong>{Math.round(report.scores.englishScore)}</strong>/{Math.round(sumMax('english'))} · Interpretation: <strong>{Math.round(report.scores.interpretationScore)}</strong>/{Math.round(sumMax('interpretation'))}</p>
              <p>AI confidence: <strong>{Math.round((d.aiConfidence ?? 0) * 100)}%</strong> · Critical errors: <strong className={d.criticalErrorCount ? 'text-red-700' : ''}>{d.criticalErrorCount}</strong></p>
            </div>
            <span className={`px-3 py-1 rounded-full text-sm font-semibold ${rec.cls}`}>AI recommendation: {rec.label}</span>
          </div>
        )}
        {report?.recommendationReasons?.length > 0 && (
          <ul className="mt-3 list-disc pl-5 text-sm text-slate-700">{report.recommendationReasons.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
        )}
        {report?.reliabilityFlags?.length > 0 && (
          <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
            <p className="font-semibold">Flagged for manual review</p>
            <ul className="list-disc pl-5">{report.reliabilityFlags.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">The AI evaluates language and interpreting performance only — not appearance, expressions, personality, or emotions. A human makes the final decision.</p>
      </section>

      {/* Decision */}
      {d.status !== 'IN_PROGRESS' && (
        <section className={card}>
          <h2 className="font-semibold text-slate-900 mb-3">Decision</h2>
          {d.adminDecision && <p className="mb-3 text-sm">Current decision: <strong>{d.adminDecision.replace(/_/g, ' ').toLowerCase()}</strong>{d.reviewedAt ? ` on ${new Date(d.reviewedAt).toLocaleString()}` : ''}</p>}
          <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="notes">Internal notes</label>
          <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <div className="mt-3 space-y-2 text-sm text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email the interpreter about this decision</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={alsoApprove} onChange={(e) => setAlsoApprove(e.target.checked)} /> When approving: also activate the interpreter&apos;s account (enables availability and calls)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={alsoReject} onChange={(e) => setAlsoReject(e.target.checked)} /> When rejecting: also reject the interpreter&apos;s account</label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => decide('APPROVED')} className="px-4 py-2 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 disabled:opacity-50">Approve</button>
            <button disabled={busy} onClick={() => decide('RETEST_REQUESTED')} className="px-4 py-2 bg-amber-500 text-white rounded-lg font-medium hover:bg-amber-600 disabled:opacity-50">Request retest</button>
            <button disabled={busy} onClick={() => decide('REJECTED')} className="px-4 py-2 border border-red-300 text-red-700 rounded-lg font-medium hover:bg-red-50 disabled:opacity-50">Reject</button>
          </div>
          {msg && <p role="status" className="mt-3 text-sm text-slate-700">{msg}</p>}
        </section>
      )}

      {/* Rubric */}
      {report && (
        <section className={card}>
          <h2 className="font-semibold text-slate-900 mb-3">Score breakdown</h2>
          <div className="space-y-2">
            {CRITERIA.map((c) => (
              <div key={c.key} className="flex items-center gap-3 text-sm">
                <span className="w-64 shrink-0 text-slate-700">{c.label}</span>
                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-brand-600" style={{ width: `${Math.round(pct[c.key] ?? 0)}%` }} /></div>
                <span className="w-24 text-right text-slate-900 font-medium">{(pts[c.key]?.score ?? 0).toFixed(1)} / {pts[c.key]?.max ?? '—'}</span>
              </div>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 mt-5 text-sm">
            <div><h3 className="font-semibold text-green-800 mb-1">Strengths</h3><ul className="list-disc pl-5 text-slate-700">{(report.strengths ?? []).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
            <div><h3 className="font-semibold text-amber-800 mb-1">Areas to improve</h3><ul className="list-disc pl-5 text-slate-700">{(report.improvements ?? []).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
          </div>
          {report.criticalErrors?.length > 0 && (
            <div className="mt-5">
              <h3 className="font-semibold text-red-800 mb-2">Critical errors</h3>
              <div className="space-y-2">
                {report.criticalErrors.map((e: any, i: number) => (
                  <div key={i} className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm">
                    <p className="font-medium text-red-900">Segment {e.turnIndex}: {e.description}</p>
                    <p className="text-slate-700 mt-1"><span className="font-medium">Original:</span> {e.original}</p>
                    <p className="text-slate-700"><span className="font-medium">Interpreted:</span> {e.rendered}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Recording */}
      <section className={card}>
        <h2 className="font-semibold text-slate-900 mb-3">Recording</h2>
        {d.mediaDeletedAt ? (
          <p className="text-sm text-slate-500">Recordings were deleted on {new Date(d.mediaDeletedAt).toLocaleDateString()} (retention policy).</p>
        ) : d.recordingParts.length === 0 ? (
          <p className="text-sm text-slate-500">No recording available.</p>
        ) : (
          <div className="space-y-2">
            {d.recordingParts.length > 1 && (
              <div className="flex flex-wrap gap-2 text-sm">
                {d.recordingParts.map((p: any) => (
                  <button key={p.part} onClick={() => setPart(p.part)} className={`px-3 py-1 rounded-lg border ${part === p.part ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-200 text-slate-700'}`}>Part {p.part}</button>
                ))}
              </div>
            )}
            <video key={part} controls preload="metadata" className="w-full max-w-2xl rounded-lg bg-black" src={`/api/admin/assessments/${id}/media?part=${part}`} />
            <p className="text-xs text-slate-500">Consent recorded {d.consentedAt ? new Date(d.consentedAt).toLocaleString() : '—'} (v{d.consentVersion}). Each recording view is logged.</p>
          </div>
        )}
      </section>

      {/* English */}
      {d.english && (
        <section className={card}>
          <h2 className="font-semibold text-slate-900 mb-1">English test{d.englishReusedFrom ? ' (reused from an earlier attempt)' : ''}</h2>
          <p className="text-sm text-slate-600 mb-2">Question: {d.english.question}</p>
          {d.english.hasAudio && !d.mediaDeletedAt && <audio controls preload="none" className="w-full max-w-md mb-2" src={`/api/admin/assessments/${id}/segments/${d.english.segmentId}/audio`} />}
          <p className="text-sm text-slate-700 whitespace-pre-wrap p-3 bg-slate-50 rounded-lg">{d.english.transcript || 'No transcript.'}</p>
          <p className="text-xs text-slate-500 mt-1">Speaking time (silence excluded): {d.english.speechSeconds}s</p>
          {report?.english?.errors?.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">
              {report.english.errors.map((e: any, i: number) => <li key={i}><strong>{e.issue}</strong> — “{e.excerpt}”</li>)}
            </ul>
          )}
        </section>
      )}

      {/* Interpretation compare */}
      <section className={card}>
        <h2 className="font-semibold text-slate-900 mb-3">Interpretation — original vs. candidate</h2>
        <div className="space-y-4">
          {d.segments.map((s: any) => {
            const turn = report?.interpretation?.turns?.find((t: any) => t.index === s.index);
            return (
              <div key={s.id} className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-slate-800">Segment {s.index} · {s.speaker === 'PROVIDER' ? 'Provider' : 'Client'} ({s.speakerLanguage === 'en' ? 'English' : d.languageName})</span>
                  {turn && <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[turn.status] ?? 'bg-slate-100'}`}>{String(turn.status).replace(/_/g, ' ')}</span>}
                </div>
                <div className="grid md:grid-cols-3 gap-4 p-4 text-sm">
                  <div><p className="text-xs font-semibold text-slate-500 mb-1">ORIGINAL</p><p className="text-slate-800 whitespace-pre-wrap">{s.sourceText}</p></div>
                  <div><p className="text-xs font-semibold text-slate-500 mb-1">REFERENCE INTERPRETATION</p><p className="text-slate-800 whitespace-pre-wrap">{s.referenceText}</p></div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500 mb-1">CANDIDATE (TRANSCRIPT)</p>
                    <p className="text-slate-800 whitespace-pre-wrap">{s.transcript || <em className="text-slate-400">No transcript</em>}</p>
                    {s.hasAudio && !d.mediaDeletedAt && <audio controls preload="none" className="w-full mt-2" src={`/api/admin/assessments/${id}/segments/${s.id}/audio`} />}
                  </div>
                </div>
                {turn && (turn.notes || turn.errors?.length > 0) && (
                  <div className="px-4 pb-4 text-sm space-y-1">
                    {turn.notes && <p className="text-slate-700">{turn.notes}</p>}
                    {turn.errors?.map((e: any, i: number) => (
                      <p key={i} className={e.severity === 'critical' ? 'text-red-700' : e.severity === 'major' ? 'text-amber-800' : 'text-slate-600'}>
                        <strong>[{e.severity}] {e.type}:</strong> {e.explanation} (“{e.rendered}” for “{e.original}”)
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {d.segments.length === 0 && <p className="text-sm text-slate-500">The scenario has not been generated yet.</p>}
        </div>
      </section>

      {/* Documents + tools */}
      <section className={card}>
        <h2 className="font-semibold text-slate-900 mb-3">Signed documents</h2>
        {d.documents.length === 0 ? <p className="text-sm text-slate-500">None signed.</p> : (
          <ul className="space-y-2 text-sm">
            {d.documents.map((doc: any) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{doc.type.replace(/_/g, ' ').toLowerCase()} · v{doc.version} · signed by {doc.signedName} on {new Date(doc.signedAt).toLocaleString()}</span>
                <a className="text-brand-600 hover:underline" href={`/api/admin/interpreters/${d.user.id}/documents/${doc.id}/pdf`}>Download PDF</a>
              </li>
            ))}
          </ul>
        )}
        {d.status !== 'IN_PROGRESS' && (
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap gap-2 text-sm">
            <button disabled={busy || !report} onClick={() => post(`/api/admin/assessments/${id}/regrade`, { mode: 'rescore' }, 'Re-scored with current settings.')} className="px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">Re-score with current settings</button>
            <button disabled={busy || !!d.mediaDeletedAt} onClick={() => confirm('Re-transcribe and re-grade this assessment from the recordings?') && post(`/api/admin/assessments/${id}/regrade`, { mode: 'regrade' }, 'Re-grading started.')} className="px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">Re-run AI grading</button>
            <button disabled={busy || !!d.mediaDeletedAt} onClick={() => confirm('Permanently delete the recordings for this assessment? This cannot be undone.') && post(`/api/admin/assessments/${id}/purge`, {}, 'Recordings deleted.')} className="px-3 py-1.5 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50">Delete recordings</button>
          </div>
        )}
      </section>
    </div>
  );
}
