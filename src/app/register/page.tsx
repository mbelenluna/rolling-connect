'use client';

import Link from 'next/link';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useLanguage } from '@/contexts/LanguageContext';
import { registrationCopy } from '@/lib/registration-copy';
import { getTranslation } from '@/lib/translations';

export default function RegisterPage() {
  const { locale } = useLanguage();
  const copy = registrationCopy[locale];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 sm:py-20">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex justify-end"><LanguageSwitcher /></div>
        <h1 className="mb-8 text-center text-3xl font-bold text-slate-900">{copy.chooseTitle}</h1>
        <div className="grid gap-5 sm:grid-cols-2">
          {(['client', 'interpreter'] as const).map((role) => (
            <section key={role} className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="mb-2 text-xl font-semibold text-slate-900">
                <span className="mr-2" aria-hidden>{role === 'client' ? '🏢' : '🎧'}</span>
                {copy[role].title}
              </h2>
              <p className="mb-6 flex-1 text-slate-600">{copy[role].description}</p>
              <Link href={`/register/${role}`} className="rounded-lg bg-brand-600 px-4 py-2.5 font-semibold text-white hover:bg-brand-700">
                {copy[role].register}
              </Link>
            </section>
          ))}
        </div>
        <p className="mt-6 text-center text-sm">
          <Link href="/login" className="font-medium text-brand-700 hover:underline">{getTranslation(locale, 'alreadyHaveAccount')}</Link>
        </p>
      </div>
    </main>
  );
}
