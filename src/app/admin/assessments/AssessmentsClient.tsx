'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { CRITERIA, type AssessmentConfig } from '@/lib/assessment-scoring';
import { FORM_LANGUAGES } from '@/lib/form-languages';

type Row = {
  id: string;
  name: string;
  email: string;
  language: string;
  languageName: string;
  attemptNumber: number;
  status: string;
  overallScore: number | null;
  recommendation: string | null;
  criticalErrorCount: number;
  aiConfidence: number | null;
  adminDecision: string | null;
  submittedAt: string | null;
  mediaDeleted: boolean;
};

export function recommendationBadge(r: string | null) {
  if (r === 'PASS') return { label: 'Pass', cls: 'bg-green-50 text-green-700' };
  if (r === 'HUMAN_REVIEW') return { label: 'Human review required', cls: 'bg-amber-50 text-amber-700' };
  if (r === 'RETEST') return { label: 'Retest recommended', cls: 'bg-red-50 text-red-700' };
  return { label: '—', cls: 'bg-slate-100 text-slate-500' };
}

function statusLabel(r: Row): { label: string; cls: string } {
  if (r.adminDecision === 'APPROVED') return { label: 'Approved', cls: 'text-green-700' };
  if (r.adminDecision === 'REJECTED') return { label: 'Rejected', cls: 'text-red-700' };
  if (r.adminDecision === 'RETEST_REQUESTED') return { label: 'Retest requested', cls: 'text-amber-700' };
  switch (r.status) {
    case 'IN_PROGRESS': return { label: 'In progress', cls: 'text-slate-500' };
    case 'SUBMITTED':
    case 'GRADING': return { label: 'Grading…', cls: 'text-slate-600' };
    case 'GRADING_FAILED': return { label: 'Grading failed', cls: 'text-red-700' };
    default: return { label: 'Awaiting review', cls: 'text-brand-700' };
  }
}

export default function AssessmentsClient() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ q: '', language: '', status: '', recommendation: '', minScore: '', maxScore: '' });
  const [showSettings, setShowSettings] = useState(false);

  const load = useCallback(() => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v));
    setLoading(true);
    fetch(`/api/admin/assessments?${p}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Failed to load');
        setRows(j);
        setError('');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const set = (k: keyof typeof filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const field = 'px-3 py-2 border border-slate-200 rounded-lg bg-white text-sm focus:ring-2 focus:ring-brand-600';

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Interpreter Assessments</h1>
        <button onClick={() => setShowSettings((s) => !s)} className="px-4 py-2 border border-slate-200 bg-white rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50">
          {showSettings ? 'Hide' : 'Scoring & retention settings'}
        </button>
      </div>

      {showSettings && <SettingsPanel />}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 mb-4">
        <input className={`${field} lg:col-span-2`} placeholder="Search name or email" value={filters.q} onChange={set('q')} aria-label="Search" />
        <select className={field} value={filters.language} onChange={set('language')} aria-label="Language">
          <option value="">All languages</option>
          {FORM_LANGUAGES.filter((l) => l.code !== 'en').map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
        <select className={field} value={filters.status} onChange={set('status')} aria-label="Status">
          <option value="">All statuses</option>
          <option value="PENDING_REVIEW">Awaiting review</option>
          <option value="SUBMITTED">Grading</option>
          <option value="GRADING_FAILED">Grading failed</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="RETEST_REQUESTED">Retest requested</option>
        </select>
        <select className={field} value={filters.recommendation} onChange={set('recommendation')} aria-label="AI recommendation">
          <option value="">Any recommendation</option>
          <option value="PASS">Pass</option>
          <option value="HUMAN_REVIEW">Human review</option>
          <option value="RETEST">Retest</option>
        </select>
        <div className="flex gap-2">
          <input className={`${field} w-full`} type="number" min={0} max={100} placeholder="Min score" value={filters.minScore} onChange={set('minScore')} aria-label="Minimum score" />
          <input className={`${field} w-full`} type="number" min={0} max={100} placeholder="Max" value={filters.maxScore} onChange={set('maxScore')} aria-label="Maximum score" />
        </div>
      </div>

      {error && <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto">
        <table className="min-w-[900px] w-full bg-white rounded-xl border border-slate-200">
          <thead>
            <tr className="border-b border-slate-200 text-left text-sm font-medium text-slate-900">
              <th className="p-4">Interpreter</th>
              <th className="p-4">Language</th>
              <th className="p-4">Score</th>
              <th className="p-4">AI recommendation</th>
              <th className="p-4">Critical</th>
              <th className="p-4">Status</th>
              <th className="p-4">Submitted</th>
              <th className="p-4" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const rec = recommendationBadge(r.recommendation);
              const st = statusLabel(r);
              return (
                <tr key={r.id} className="border-b border-slate-100 text-sm">
                  <td className="p-4"><div className="font-medium text-slate-900">{r.name}</div><div className="text-slate-500">{r.email}</div></td>
                  <td className="p-4 whitespace-nowrap">{r.languageName}{r.attemptNumber > 1 && <span className="text-slate-400"> · attempt {r.attemptNumber}</span>}</td>
                  <td className="p-4 font-semibold">{r.overallScore != null ? Math.round(r.overallScore) : '—'}</td>
                  <td className="p-4"><span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${rec.cls}`}>{rec.label}</span></td>
                  <td className="p-4">{r.criticalErrorCount > 0 ? <span className="text-red-700 font-medium">{r.criticalErrorCount}</span> : '0'}</td>
                  <td className={`p-4 font-medium ${st.cls}`}>{st.label}</td>
                  <td className="p-4 text-slate-500 whitespace-nowrap">{r.submittedAt ? new Date(r.submittedAt).toLocaleDateString() : '—'}</td>
                  <td className="p-4"><Link href={`/admin/assessments/${r.id}`} className="text-brand-600 font-medium hover:underline">Review</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 && <p className="text-slate-500 py-6">No assessments match these filters.</p>}
      {loading && <p className="text-slate-500 py-6">Loading…</p>}
    </div>
  );
}

function SettingsPanel() {
  const [cfg, setCfg] = useState<AssessmentConfig | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    fetch('/api/admin/assessments/config').then((r) => r.json()).then(setCfg).catch(() => setMsg('Failed to load settings'));
  }, []);
  if (!cfg) return <div className="mb-6 text-slate-500">{msg || 'Loading settings…'}</div>;

  const total = Object.values(cfg.weights).reduce((a, b) => a + b, 0);
  const num = (v: string) => (v === '' ? 0 : Number(v));
  const input = 'w-24 px-2 py-1 border border-slate-200 rounded-lg text-sm';

  const save = async () => {
    setMsg('');
    const r = await fetch('/api/admin/assessments/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) });
    const j = await r.json();
    if (!r.ok) return setMsg(j.error || 'Failed to save');
    setCfg(j);
    setMsg('Saved. Existing assessments can be re-scored from their detail page.');
  };
  const purge = async () => {
    if (!confirm(`Permanently delete all recordings older than ${cfg.retentionDays} days? Transcripts and reports are kept.`)) return;
    const r = await fetch('/api/admin/assessments/config', { method: 'POST' });
    const j = await r.json();
    setMsg(r.ok ? `Deleted recordings for ${j.purged} assessment(s).` : j.error || 'Failed');
  };

  return (
    <section className="mb-6 p-5 bg-white border border-slate-200 rounded-xl space-y-5">
      <div>
        <h2 className="font-semibold text-slate-900 mb-1">Rubric weights (maximum points)</h2>
        <p className="text-xs text-slate-500 mb-3">Scores are normalized to 100. Current total: {total}.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CRITERIA.map((c) => (
            <label key={c.key} className="text-sm text-slate-700 flex flex-col gap-1">
              {c.label}
              <input type="number" min={0} className={input} value={cfg.weights[c.key]} onChange={(e) => setCfg({ ...cfg, weights: { ...cfg.weights, [c.key]: num(e.target.value) } })} />
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm text-slate-700">
        <label className="flex flex-col gap-1">Pass threshold (score)<input type="number" className={input} value={cfg.passThreshold} onChange={(e) => setCfg({ ...cfg, passThreshold: num(e.target.value) })} /></label>
        <label className="flex flex-col gap-1">Human-review threshold<input type="number" className={input} value={cfg.reviewThreshold} onChange={(e) => setCfg({ ...cfg, reviewThreshold: num(e.target.value) })} /></label>
        <label className="flex flex-col gap-1">Min AI confidence (0–1)<input type="number" step="0.05" min={0} max={1} className={input} value={cfg.minAiConfidence} onChange={(e) => setCfg({ ...cfg, minAiConfidence: num(e.target.value) })} /></label>
        <label className="flex flex-col gap-1">Max critical errors for Pass<input type="number" min={0} className={input} value={cfg.maxCriticalErrorsForPass} onChange={(e) => setCfg({ ...cfg, maxCriticalErrorsForPass: num(e.target.value) })} /></label>
        <label className="flex flex-col gap-1">Min English speech (sec)<input type="number" min={10} className={input} value={cfg.minEnglishSpeechSeconds} onChange={(e) => setCfg({ ...cfg, minEnglishSpeechSeconds: num(e.target.value) })} /></label>
        <label className="flex flex-col gap-1">Min interpreting (sec)<input type="number" min={30} className={input} value={cfg.minInterpretingSeconds} onChange={(e) => setCfg({ ...cfg, minInterpretingSeconds: num(e.target.value) })} /></label>
        <label className="flex flex-col gap-1">Recording retention (days)<input type="number" min={1} className={input} value={cfg.retentionDays} onChange={(e) => setCfg({ ...cfg, retentionDays: num(e.target.value) })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={save} className="px-4 py-2 bg-brand-600 text-white rounded-lg font-medium hover:bg-brand-700">Save settings</button>
        <button onClick={purge} className="px-4 py-2 border border-red-300 text-red-700 rounded-lg font-medium hover:bg-red-50">Delete recordings past retention now</button>
        {msg && <span role="status" className="text-sm text-slate-700">{msg}</span>}
      </div>
    </section>
  );
}
