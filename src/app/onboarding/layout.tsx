import { requireRole } from '@/lib/rbac';
import Link from 'next/link';
import Image from 'next/image';
import { SystemBanner } from '@/app/components/SystemBanner';

export const dynamic = 'force-dynamic';

/** Onboarding is available to interpreters before their account is approved, so it does not use the billing gate. */
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  await requireRole('interpreter');

  return (
    <div className="min-h-screen bg-slate-50">
      <SystemBanner />
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
        <div className="h-1 bg-brand-600" />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link href="/onboarding" className="flex items-center gap-2 sm:gap-3 hover:opacity-90 transition min-w-0">
            <Image src="/rolling-translations-logo.png" alt="Rolling Translations" width={40} height={40} className="rounded-full shrink-0 w-9 h-9 sm:w-10 sm:h-10" />
            <span className="text-lg sm:text-xl font-semibold text-slate-900 truncate">Rolling Connect</span>
            <span className="text-sm text-slate-500 font-normal hidden sm:inline">— Interpreter onboarding</span>
          </Link>
          <Link href="/interpreter" className="text-sm font-medium text-slate-600 hover:text-brand-600">
            Back to dashboard
          </Link>
        </div>
      </header>
      <main id="main-content" className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">{children}</main>
    </div>
  );
}
