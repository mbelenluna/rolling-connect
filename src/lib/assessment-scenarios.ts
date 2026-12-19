import { randomInt } from 'crypto';
import { prisma } from './prisma';
import { claudeJson } from './assessment-ai';
import { getAssessmentLanguage } from './assessment-languages';

export const ENGLISH_QUESTIONS = [
  'What has been your most challenging interpreting experience, and how did you handle it?',
  'What qualities make an excellent professional interpreter?',
  'How would you handle a situation in which you cannot understand a speaker?',
  'Describe a time you had to stay calm and professional in a stressful situation.',
  'How do you prepare for an interpreting assignment in an unfamiliar subject area?',
  'What would you do if you realized you made an error while interpreting?',
  'Why is confidentiality so important for interpreters, and how do you protect it?',
  'How do you keep your language skills sharp and your terminology up to date?',
];

const DOMAINS = [
  'a hospital emergency-room intake and discharge instructions',
  'a primary-care follow-up visit about a new prescription',
  'a pharmacy conversation about medication dosage and side effects',
  'a school registration and parent-teacher meeting',
  'a tenant and landlord meeting about a lease and a repair request',
  'a social-services benefits eligibility interview',
  'a utility company call about a billing dispute and payment plan',
  'a bank appointment to open an account and set up a transfer',
  'a legal aid intake about a workplace wage issue',
  'a pediatric appointment about vaccinations and a fever',
  'a community clinic mental-health intake',
  'an insurance claim phone call after a minor car accident',
];

const FOCUS_ITEMS = [
  'a multi-digit number such as an account, case, or reference number',
  'a medication name with dosage and frequency',
  'a specific date and time of an appointment',
  'a street address and a phone number',
  'a monetary amount with a deadline',
  'a person\'s full name that must be spelled out',
  'a list of step-by-step instructions',
  'an age, weight, or measurement with units',
];

export function pickEnglishQuestion(): string {
  return ENGLISH_QUESTIONS[randomInt(ENGLISH_QUESTIONS.length)];
}

function pickMany<T>(arr: T[], n: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (out.length < n && copy.length) out.push(copy.splice(randomInt(copy.length), 1)[0]);
  return out;
}

type RawTurn = { speaker: 'provider' | 'client'; text: string; reference: string };
type RawScenario = { title: string; setting: string; turns: RawTurn[] };

export const SCENARIO_TURNS = 6;

export async function generateScenario(targetLanguageName: string, specialties: string[] = []): Promise<RawScenario> {
  const domain = DOMAINS[randomInt(DOMAINS.length)];
  const focus = pickMany(FOCUS_ITEMS, 4);
  const nonce = randomInt(1_000_000, 9_999_999);

  const scenario = await claudeJson<RawScenario>({
    system:
      'You write realistic, entirely fictional scripts for consecutive-interpreting skill assessments. ' +
      'Never use real people, organizations, phone numbers, or addresses. The script must be natural spoken dialogue and ' +
      'suitable for being read aloud by a text-to-speech voice (no stage directions, no emojis, no markdown, no abbreviations that cannot be read aloud).',
    user:
      `Write a scripted conversation for a consecutive interpreting assessment (variation seed ${nonce}).\n` +
      `Setting: ${domain}.\n` +
      (specialties.length ? `The interpreter's declared specialties are: ${specialties.join(', ')}; prefer vocabulary relevant to them when it fits the setting.\n` : '') +
      `Two speakers: an English-speaking service provider ("provider") and a ${targetLanguageName}-speaking person receiving the service ("client").\n` +
      `Produce exactly ${SCENARIO_TURNS} turns that strictly alternate, starting with the provider (provider, client, provider, client, ...).\n` +
      `Each turn is 3-4 sentences (about 40-60 words), a complete thought the interpreter can render consecutively.\n` +
      `Provider turns are written in English. Client turns are written in natural, idiomatic ${targetLanguageName} (use the standard written form of the language).\n` +
      `For each turn also write "reference": a faithful, natural interpretation of that turn into the other language (English for client turns, ${targetLanguageName} for provider turns).\n` +
      `Across the conversation naturally include: ${focus.join('; ')}. Include domain-specific terminology and at least two proper names.\n` +
      `Give the scenario a short English title and a one-sentence English setting description.`,
    toolName: 'submit_scenario',
    toolDescription: 'Submit the finished interpreting scenario.',
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        setting: { type: 'string' },
        turns: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              speaker: { type: 'string', enum: ['provider', 'client'] },
              text: { type: 'string' },
              reference: { type: 'string' },
            },
            required: ['speaker', 'text', 'reference'],
          },
        },
      },
      required: ['title', 'setting', 'turns'],
    },
    maxTokens: 8000,
  });

  const turns = scenario.turns ?? [];
  if (turns.length < 5) throw new Error('Scenario too short');
  turns.forEach((t, i) => {
    const expected = i % 2 === 0 ? 'provider' : 'client';
    if (t.speaker !== expected) throw new Error('Scenario turns do not alternate');
    if (!t.text?.trim() || !t.reference?.trim()) throw new Error('Scenario has an empty turn');
  });
  return { ...scenario, turns };
}

/**
 * Builds the segment rows for an attempt. Idempotent: does nothing if the scenario already exists.
 * Scenario text is never sent to the interpreter's browser; they only hear synthesized audio.
 */
export async function prepareAttemptScenario(attemptId: string): Promise<void> {
  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: { segments: { select: { id: true, kind: true } }, user: { select: { interpreterProfile: { select: { specialties: true } } } } },
  });
  if (!attempt) return;
  if (attempt.segments.some((s) => s.kind === 'INTERPRET')) return;

  const target = getAssessmentLanguage(attempt.targetLanguage);
  const specialties = Array.isArray(attempt.user.interpreterProfile?.specialties)
    ? (attempt.user.interpreterProfile!.specialties as unknown[]).filter((s): s is string => typeof s === 'string')
    : [];

  let scenario: RawScenario | null = null;
  let lastError: unknown;
  for (let i = 0; i < 3 && !scenario; i++) {
    try {
      scenario = await generateScenario(target.name, specialties);
    } catch (e) {
      lastError = e;
    }
  }
  if (!scenario) {
    await prisma.assessmentAttempt.update({
      where: { id: attemptId },
      data: { scenarioMeta: { state: 'FAILED', error: lastError instanceof Error ? lastError.message : 'Scenario generation failed' } },
    });
    return;
  }

  const hasEnglish = attempt.segments.some((s) => s.kind === 'ENGLISH');
  await prisma.$transaction([
    ...scenario.turns.map((t, i) =>
      prisma.assessmentSegment.create({
        data: {
          attemptId,
          kind: 'INTERPRET',
          orderIndex: i + 1,
          speaker: t.speaker === 'provider' ? 'PROVIDER' : 'CLIENT',
          speakerLanguage: t.speaker === 'provider' ? 'en' : attempt.targetLanguage,
          sourceText: t.text.trim(),
          referenceText: t.reference.trim(),
        },
      })
    ),
    prisma.assessmentAttempt.update({
      where: { id: attemptId },
      data: { scenarioMeta: { state: 'READY', title: scenario.title, setting: scenario.setting, hasEnglish } },
    }),
  ]);
}
