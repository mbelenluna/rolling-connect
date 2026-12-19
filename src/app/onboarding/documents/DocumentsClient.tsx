'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';

type Doc = {
  type: string;
  title: string;
  version: string;
  sections: { heading: string; body: string }[];
  signed: boolean;
  signedId: string | null;
  signedName: string | null;
  signedAt: string | null;
};

export default function DocumentsClient() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [error, setError] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const [agree, setAgree] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch('/api/onboarding/documents')
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Could not load documents');
        setDocs(j.documents);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load documents'));
  }, []);
  useEffect(load, [load]);

  const sign = async (type: string) => {
    setBusy(type);
    setError('');
    try {
      const res = await fetch('/api/onboarding/documents/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, typedName: names[type] ?? '', agree: !!agree[type] }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'Could not sign the document');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign the document');
    } finally {
      setBusy(null);
    }
  };

  if (error && !docs) return <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700">{error}</div>;
  if (!docs) return <div className="text-slate-600">Loading…</div>;

  const allSigned = docs.every((d) => d.signed);

  return (
    <div className="space-y-8">
      <div>
        <Link href="/onboarding" className="text-sm text-slate-600 hover:text-brand-600">← Back to onboarding</Link>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">Sign your agreements</h1>
        <p className="text-slate-600 mt-1">Read each document, then type your full legal name to sign. You and Rolling Translations will both receive a signed PDF copy.</p>
      </div>

      {error && <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}

      {docs.map((d, idx) => (
        <section key={d.type} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">{idx + 1}. {d.title}</h2>
              <p className="text-xs text-slate-500">Version {d.version}</p>
            </div>
            {d.signed && <span className="text-xs font-medium px-2 py-1 rounded-full bg-green-50 text-green-700">✓ Signed</span>}
          </div>
          <div className="px-5 py-4 max-h-80 overflow-y-auto space-y-4 text-sm text-slate-700" tabIndex={0} aria-label={`${d.title} text`}>
            {d.sections.map((s) => (
              <div key={s.heading}>
                <h3 className="font-semibold text-slate-900">{s.heading}</h3>
                <p className="mt-1 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50">
            {d.signed ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <p className="text-slate-700">
                  Signed by <strong>{d.signedName}</strong> on {d.signedAt ? new Date(d.signedAt).toLocaleString() : ''}
                </p>
                <a href={`/api/onboarding/documents/${d.signedId}/pdf`} className="px-4 py-2 border border-slate-200 bg-white rounded-lg font-medium text-slate-700 hover:bg-slate-50 text-center">
                  Download signed PDF
                </a>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" className="mt-1" checked={!!agree[d.type]} onChange={(e) => setAgree((a) => ({ ...a, [d.type]: e.target.checked }))} />
                  <span>I have read and agree to this document, and I understand that typing my name is a legally binding electronic signature.</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <label className="sr-only" htmlFor={`name-${d.type}`}>Full legal name</label>
                  <input
                    id={`name-${d.type}`}
                    value={names[d.type] ?? ''}
                    onChange={(e) => setNames((n) => ({ ...n, [d.type]: e.target.value }))}
                    placeholder="Type your full legal name"
                    autoComplete="name"
                    className="flex-1 px-3 py-2 border border-slate-200 rounded-lg bg-white focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                  />
                  <button
                    onClick={() => sign(d.type)}
                    disabled={busy !== null || !agree[d.type] || (names[d.type] ?? '').trim().length < 3}
                    className="px-5 py-2 bg-brand-600 text-white rounded-lg font-semibold hover:bg-brand-700 disabled:opacity-50"
                  >
                    {busy === d.type ? 'Signing…' : 'Sign document'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      ))}

      {allSigned && (
        <div className="p-5 bg-green-50 border border-green-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-green-900 font-medium">Both documents are signed. The assessment is now unlocked.</p>
          <Link href="/onboarding" className="px-5 py-2.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 text-center">Continue to the assessment</Link>
        </div>
      )}
    </div>
  );
}
