import Link from 'next/link';
import { clientChargeCents, formatCents } from '@/lib/billing-rates';

export const metadata = {
  title: 'Client guide | Rolling Connect',
  description: 'Review interpreter qualifications, language coverage, HIPAA and BAA questions, call charges and support before your first call.',
};

const topics = [
  {
    id: 'coverage', title: 'Availability and first calls',
    answers: [
      ['Who operates Rolling Connect?', 'Rolling Translations LLC operates Rolling Connect. You can request audio-only interpretation by phone (OPI) or use video remote interpretation (VRI) when participants need to see each other. Choose human or AI interpretation when you request a session.'],
      ['Is an interpreter guaranteed for my language?', 'No. We send human requests to available interpreters who match the language. The first to accept takes the call. A language on our price list tells you the rate. Coverage varies by time of day, language and call type.'],
      ['How can we evaluate the service?', 'For a pilot, choose the languages and hours your team uses most. Run a short practice conversation with fictional details. Track how often you connect, how long it takes and whether both parties can hear each other clearly. Standard call charges apply unless agreed otherwise.'],
      ['Can we check client references?', 'Ask us about references for your industry and language needs. We can only share client details with permission. When reading reviews of Rolling Translations, check whether the reviewer used Rolling Connect for live calls.'],
    ],
  },
  {
    id: 'quality', title: 'Interpreter qualifications',
    answers: [
      ['How do you screen interpreters?', 'Our team reviews applicants’ résumés, interpreting experience and any certifications they submit. We look for at least two years of interpreting experience. Interpreters complete confidentiality and service agreements during onboarding.'],
      ['Can I request a specific medical or court credential?', 'Tell us the exact credential, language, jurisdiction and setting before you book time with participants. An on-demand match alone does not verify a particular credential. If a credential is essential, wait for written confirmation that we can meet that requirement.'],
      ['What if something sounds wrong?', 'Pause and ask the interpreter to clarify the disputed phrase with the speaker. Repeat important numbers, names or instructions back for confirmation. If the issue remains unresolved, stop the session and report it with the call ID.'],
    ],
  },
  {
    id: 'privacy', title: 'Privacy, HIPAA and security',
    answers: [
      ['What does “HIPAA-aware” mean for my organization?', 'It describes our approach to handling sensitive information. It does not establish that your particular call setup meets HIPAA requirements. Before sharing protected health information, have your privacy team review the service and confirm that all required agreements are in place.'],
      ['Can we request a business associate agreement (BAA)?', 'Yes. Send us your BAA requirements and specify phone or video, human or AI, and how participants will join. Ask us to confirm in writing which services we can cover. If you require a BAA, wait until it is signed before using those services with patient information.'],
      ['What security documentation can we review?', 'Send your vendor questionnaire to our team. Specify whether you need information about recording, transcripts, retention, access controls or third-party providers. Ask for separate answers for human and AI sessions so your team can review each data flow. Use fictional examples throughout the review.'],
    ],
  },
  {
    id: 'billing', title: 'Pricing and minimum charges',
    answers: [
      ['How much will a call cost?', `We round call duration up to whole minutes and charge the greater of the per-minute total or the call minimum. Standard minimums are ${formatCents(clientChargeCents(1, 'es'))} for human interpretation and ${formatCents(clientChargeCents(1, 'es', 'ai'))} for AI. The minimum is included in the total.`],
      ['How does that work for Spanish?', `At standard rates, a two-minute Spanish call with a human interpreter costs ${formatCents(clientChargeCents(120, 'es'))}. A call lasting six minutes and one second rounds up to seven minutes and costs ${formatCents(clientChargeCents(361, 'es'))}. Phone and video have the same standard rate.`],
      ['Are there connection or cancellation fees?', 'The standard rate calculation has no separate connection fee. For cancellations, unanswered requests or interrupted calls, ask us to confirm the billing terms for your account. You can review completed calls and download a report under Billing.'],
    ],
  },
  {
    id: 'support', title: 'Call problems and support',
    answers: [
      ['What if nobody accepts?', 'Check the requested language and try again. If audio is sufficient, try a phone request instead of video. For time-sensitive appointments, arrange a backup provider in advance.'],
      ['What if the call drops?', 'Check your connection and microphone permissions. Try rejoining the original session if it is still open. If you start a new request, it may reach a different interpreter and incur another minimum charge. Keep both call references for a billing review.'],
      ['Is support available 24/7?', 'We do not promise round-the-clock support or a specific response time. If you need live assistance during particular shifts, confirm coverage with us before your first call.'],
    ],
  },
];

export default function TrustPage() {
  return (
    <main id="main-content" lang="en" className="bg-slate-50 text-slate-900">
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8">
          <div className="flex justify-between font-semibold text-brand-700">
            <Link href="/">Rolling Connect</Link>
            <Link href="/pricing">View rates →</Link>
          </div>
          <p className="mt-12 uppercase tracking-widest text-xs font-bold text-brand-700">Client guide</p>
          <h1 className="mt-3 text-4xl sm:text-5xl font-bold tracking-tight">Before your first call</h1>
          <p className="mt-4 mb-5 max-w-2xl text-lg text-slate-600">Check coverage, review privacy requirements and estimate your costs before you invite someone to a conversation.</p>
        </div>
      </div>
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 grid gap-10 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Client guide" className="lg:sticky lg:top-8 self-start grid gap-4 text-sm font-semibold text-brand-700">
          {topics.map(({ id, title }) => <a className="hover:underline" key={id} href={`#${id}`}>{title}</a>)}
          <a href="#contact" className="hover:underline">Contact the team</a>
        </nav>
        <div className="space-y-12 min-w-0">
          {topics.map(({ id, title, answers }) => (
            <section key={id} id={id} className="scroll-mt-8">
              <h2 className="text-2xl font-bold mb-4">{title}</h2>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
                {answers.map(([question, answer]) => (
                  <div key={question} className="p-5 sm:p-6">
                    <h3 className="font-semibold text-lg">{question}</h3>
                    <p className="mt-2 leading-7 text-slate-600">{answer}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}
          <section id="contact" className="rounded-2xl bg-slate-900 text-white p-6 sm:p-8">
            <h2 className="text-2xl font-bold">Contact the team</h2>
            <p className="my-4 leading-7">For coverage questions, include your languages, time zone and expected hours. To report a problem, include the call ID if available, date, time, time zone and issue type. Leave out participant names, health information and conversation details.</p>
            <a className="underline underline-offset-4 break-words" href="mailto:info@rolling-translations.com">info@rolling-translations.com</a>
          </section>
        </div>
      </div>
    </main>
  );
}
