'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { SelfServeRole } from '@/lib/account-type';
import { useLanguage } from '@/contexts/LanguageContext';
import { registrationCopy } from '@/lib/registration-copy';
import { getTranslation } from '@/lib/translations';

export default function AccountTypeForm({ role, target, hasWorkspace, needsVerification }: {
  role: SelfServeRole | 'admin';
  target: SelfServeRole | null;
  hasWorkspace: boolean;
  needsVerification: boolean;
}) {
  const { locale } = useLanguage();
  const copy = registrationCopy[locale];
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleChange() {
    if (!target) return;
    setError('');
    setSaving(true);
    try {
      const response = await fetch('/api/auth/account-type', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      // Reload so the current tab also refreshes its cached NextAuth session.
      window.location.replace(result.redirectTo);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change your account type.');
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">{copy.changeType}</h1>
        {target ? (
          <>
            <p className="text-slate-700">Change your {getTranslation(locale, role).toLowerCase()} account to a {getTranslation(locale, target).toLowerCase()} account. You’ll keep your email and current sign-in method.</p>
            {target === 'interpreter' && hasWorkspace && <p className="text-slate-700">Your unused client organization will be removed.</p>}
            {target === 'interpreter' && <p className="text-slate-700">We’ll send the interpreter onboarding steps by email.</p>}
            {target === 'client' && <p className="text-slate-700">{copy.clientWarning}{needsVerification && ' Check your email for a verification link after switching.'}</p>}
            <button type="button" onClick={handleChange} disabled={saving} className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white disabled:opacity-50">
              {saving ? getTranslation(locale, 'pleaseWait') : target === 'client' ? 'Switch to Client' : 'Switch to Interpreter'}
            </button>
          </>
        ) : (
          <p className="text-slate-700">This account can’t switch through self-service. Contact <a href="mailto:info@rolling-translations.com" className="font-medium text-brand-700 underline">Rolling Connect support</a> for help.</p>
        )}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <Link href="/dashboard" className="block text-sm font-medium text-brand-700 hover:underline">{getTranslation(locale, 'backToDashboard')}</Link>
      </section>
    </main>
  );
}
