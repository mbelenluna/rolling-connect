import { prisma } from './prisma';
import { Prisma } from '@prisma/client';
import { getObject } from './assessment-storage';
import { transcribeAudio } from './assessment-speech';
import { claudeJson, aiConfigured, aiModel } from './assessment-ai';
import { getAssessmentLanguage } from './assessment-languages';
import { getAssessmentConfig } from './assessment-config-store';
import {
  AssessmentConfig,
  CriterionKey,
  CriterionScores,
  computeScore,
  decideRecommendation,
} from './assessment-scoring';
import { recomputeOnboardingStatus } from './onboarding';

const MAX_AUTO_GRADING_ATTEMPTS = 3;
const STALE_GRADING_MS = 15 * 60 * 1000;

type Segment = Awaited<ReturnType<typeof loadAttempt>>['segments'][number];

async function loadAttempt(attemptId: string) {
  const attempt = await prisma.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: { segments: { orderBy: { orderIndex: 'asc' } } },
  });
  if (!attempt) throw new Error('Attempt not found');
  return attempt;
}

/** Language the interpreter speaks when responding to a segment. */
function responseLanguage(seg: { kind: string; speakerLanguage: string }, targetLanguage: string): string {
  if (seg.kind === 'ENGLISH') return 'en';
  return seg.speakerLanguage === 'en' ? targetLanguage : 'en';
}

async function transcribeSegments(segments: Segment[], targetLanguage: string): Promise<void> {
  for (const seg of segments) {
    if (seg.sttStatus === 'OK' || seg.sttStatus === 'EMPTY') continue;
    if (!seg.responseAudioKey) continue;
    const lang = responseLanguage(seg, targetLanguage);
    try {
      const audio = await getObject(seg.responseAudioKey);
      const t = await transcribeAudio(audio, seg.responseMimeType || 'audio/webm', lang);
      await prisma.assessmentSegment.update({
        where: { id: seg.id },
        data: {
          transcript: t.text,
          transcriptConfidence: t.confidence,
          speechDurationMs: t.speechDurationMs,
          sttStatus: t.text ? 'OK' : 'EMPTY',
        },
      });
      seg.transcript = t.text;
      seg.transcriptConfidence = t.confidence;
      seg.speechDurationMs = t.speechDurationMs;
      seg.sttStatus = t.text ? 'OK' : 'EMPTY';
    } catch (e) {
      console.error('[assessment] transcription failed', seg.id, e);
      await prisma.assessmentSegment.update({ where: { id: seg.id }, data: { sttStatus: 'FAILED' } });
      seg.sttStatus = 'FAILED';
    }
  }
}

type EnglishEval = {
  fluency: number;
  grammarVocabulary: number;
  coherence: number;
  strengths: string[];
  improvements: string[];
  errors: { issue: string; excerpt: string }[];
  confidence: number;
};

type InterpEval = {
  accuracy: number;
  terminology: number;
  numbersNamesDates: number;
  omissionsAdditions: number;
  protocol: number;
  turns: {
    index: number;
    status: 'accurate' | 'minor_issues' | 'major_issues' | 'omitted';
    notes: string;
    errors: { type: string; severity: 'critical' | 'major' | 'minor'; original: string; rendered: string; explanation: string }[];
  }[];
  criticalErrors: { turnIndex: number; description: string; original: string; rendered: string }[];
  strengths: string[];
  improvements: string[];
  confidence: number;
};

const PCT = { type: 'number', minimum: 0, maximum: 100 };
const STR_LIST = { type: 'array', items: { type: 'string' } };

async function evaluateEnglish(question: string, transcript: string, speechSeconds: number, minSeconds: number): Promise<EnglishEval> {
  return claudeJson<EnglishEval>({
    system:
      'You are an expert evaluator of spoken English proficiency for professional interpreters. ' +
      'You evaluate ONLY the language shown in the transcript. Never comment on appearance, facial expressions, personality, or emotions. ' +
      'Intelligible regional or non-native accents must never lower any score. The transcript comes from automatic speech recognition, so ' +
      'isolated odd words may be recognition errors: do not penalize them unless the pattern clearly shows a language problem. ' +
      'Judge spontaneous spoken English, not written English: do not penalize filler words or minor self-corrections.',
    user:
      `Question asked: "${question}"\n` +
      `Detected speaking time (silence excluded): ${speechSeconds.toFixed(0)} seconds (required minimum ${minSeconds}).\n\n` +
      `Transcript of the candidate's answer:\n"""\n${transcript}\n"""\n\n` +
      'Score each criterion 0-100 (percentage of a perfect, native-professional performance):\n' +
      '- fluency: fluency and intelligibility of the speech\n' +
      '- grammarVocabulary: grammatical accuracy and range/precision of vocabulary\n' +
      '- coherence: organization, relevance to the question, ability to communicate spontaneously and develop ideas\n' +
      'Include concrete errors with the exact transcript excerpt, strengths, and improvements. confidence (0-1) is your confidence in this evaluation given transcript quality.',
    toolName: 'submit_english_evaluation',
    toolDescription: 'Submit the English proficiency evaluation.',
    schema: {
      type: 'object',
      properties: {
        fluency: PCT,
        grammarVocabulary: PCT,
        coherence: PCT,
        strengths: STR_LIST,
        improvements: STR_LIST,
        errors: {
          type: 'array',
          items: { type: 'object', properties: { issue: { type: 'string' }, excerpt: { type: 'string' } }, required: ['issue', 'excerpt'] },
        },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
      },
      required: ['fluency', 'grammarVocabulary', 'coherence', 'strengths', 'improvements', 'errors', 'confidence'],
    },
    maxTokens: 3000,
  });
}

async function evaluateInterpretation(
  targetName: string,
  turns: { index: number; speakerLanguage: string; source: string; reference: string | null; candidate: string | null; sttConfidence: number | null }[]
): Promise<InterpEval> {
  const body = turns
    .map(
      (t) =>
        `TURN ${t.index} (spoken in ${t.speakerLanguage === 'en' ? 'English' : targetName}; candidate interpreted into ${t.speakerLanguage === 'en' ? targetName : 'English'})\n` +
        `ORIGINAL: ${t.source}\n` +
        `REFERENCE INTERPRETATION: ${t.reference ?? '(none)'}\n` +
        `CANDIDATE (ASR transcript${t.sttConfidence != null ? `, confidence ${(t.sttConfidence * 100).toFixed(0)}%` : ''}): ${t.candidate?.trim() ? t.candidate : '(no response recorded)'}`
    )
    .join('\n\n');

  return claudeJson<InterpEval>({
    system:
      'You are a certified senior interpreter-trainer grading a consecutive interpreting assessment (English <-> ' + targetName + '). ' +
      'Evaluate SEMANTIC accuracy: the candidate does not need the original or reference wording, only equivalent meaning, register, and completeness. ' +
      'Accept valid paraphrases, reordering, and natural idiom. The candidate transcripts come from automatic speech recognition: isolated misrecognized words must not be counted as interpreter errors ' +
      'unless the surrounding context shows the interpreter really said something wrong; lower your confidence instead. ' +
      'Never comment on appearance, facial expressions, personality, or emotions. Accents must not lower any score. ' +
      'Interpreting protocol: first-person rendering ("I" stays "I"), no side commentary, no answering for a party, no advice; neutral conveyance of everything said. ' +
      'Flag as CRITICAL any error that could cause harm or materially change the outcome (wrong dosage/number/date/deadline, reversed or missing negation, omitted warning, wrong instruction, wrong name of a drug/person/place). ' +
      'Quote the original and the candidate text exactly in each error.',
    user:
      `Grade the candidate's interpretation of each turn.\n\n${body}\n\n` +
      'Scores 0-100 (percentage of a perfect performance):\n' +
      '- accuracy: accuracy and completeness of meaning overall\n' +
      '- terminology: correct specialized/domain terminology and register\n' +
      '- numbersNamesDates: correct numbers, names, dates, units, addresses\n' +
      '- omissionsAdditions: freedom from omissions and additions (100 = none)\n' +
      '- protocol: interpreting protocol and preservation of meaning (first person, no commentary, tone preserved)\n' +
      'For every turn return status and notes plus specific errors (type: omission | addition | mistranslation | terminology | number | name | date | register | protocol). A turn with no response is "omitted". ' +
      'List critical errors separately in criticalErrors. confidence (0-1) reflects how reliably you could grade given transcript quality and language.',
    toolName: 'submit_interpretation_evaluation',
    toolDescription: 'Submit the interpreting evaluation.',
    schema: {
      type: 'object',
      properties: {
        accuracy: PCT,
        terminology: PCT,
        numbersNamesDates: PCT,
        omissionsAdditions: PCT,
        protocol: PCT,
        turns: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'integer' },
              status: { type: 'string', enum: ['accurate', 'minor_issues', 'major_issues', 'omitted'] },
              notes: { type: 'string' },
              errors: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string' },
                    severity: { type: 'string', enum: ['critical', 'major', 'minor'] },
                    original: { type: 'string' },
                    rendered: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['type', 'severity', 'original', 'rendered', 'explanation'],
                },
              },
            },
            required: ['index', 'status', 'notes', 'errors'],
          },
        },
        criticalErrors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              turnIndex: { type: 'integer' },
              description: { type: 'string' },
              original: { type: 'string' },
              rendered: { type: 'string' },
            },
            required: ['turnIndex', 'description', 'original', 'rendered'],
          },
        },
        strengths: STR_LIST,
        improvements: STR_LIST,
        confidence: { type: 'number', minimum: 0, maximum: 1 },
      },
      required: ['accuracy', 'terminology', 'numbersNamesDates', 'omissionsAdditions', 'protocol', 'turns', 'criticalErrors', 'strengths', 'improvements', 'confidence'],
    },
    maxTokens: 12000,
  });
}

/** Atomically claims an attempt for grading so concurrent triggers never grade twice. */
async function claim(attemptId: string): Promise<boolean> {
  const res = await prisma.assessmentAttempt.updateMany({
    where: { id: attemptId, status: { in: ['SUBMITTED', 'GRADING_FAILED'] } },
    data: { status: 'GRADING', gradingStartedAt: new Date(), gradingError: null, gradingAttempts: { increment: 1 } },
  });
  return res.count === 1;
}

export async function gradeAttempt(attemptId: string, opts: { force?: boolean } = {}): Promise<void> {
  if (opts.force) {
    await prisma.assessmentAttempt.updateMany({
      where: { id: attemptId, status: { in: ['GRADED', 'GRADING'] } },
      data: { status: 'SUBMITTED' },
    });
  }
  if (!(await claim(attemptId))) return;

  try {
    if (!aiConfigured()) throw new Error('ANTHROPIC_API_KEY is not configured');
    const config = await getAssessmentConfig();
    const attempt = await loadAttempt(attemptId);
    const target = getAssessmentLanguage(attempt.targetLanguage);

    // English segment may belong to an earlier attempt of the same onboarding.
    let englishSeg: Segment | undefined = attempt.segments.find((s) => s.kind === 'ENGLISH');
    let englishQuestion = attempt.englishQuestion ?? '';
    if (!englishSeg && attempt.englishFromAttemptId) {
      const src = await loadAttempt(attempt.englishFromAttemptId);
      englishSeg = src.segments.find((s) => s.kind === 'ENGLISH');
      englishQuestion = src.englishQuestion ?? englishSeg?.sourceText ?? '';
    }
    const interpSegs = attempt.segments.filter((s) => s.kind === 'INTERPRET');
    if (interpSegs.length === 0) throw new Error('Attempt has no interpreting scenario');

    await transcribeSegments([...(englishSeg ? [englishSeg] : []), ...interpSegs], attempt.targetLanguage);

    // ── Reliability flags ────────────────────────────────────────────────
    const flags: string[] = [];
    if (!target.sttReliable) flags.push(`Automatic transcription for ${target.name} is not fully reliable; a human reviewer should check the recordings`);
    const answered = interpSegs.filter((s) => s.responseAudioKey);
    const unusable = interpSegs.filter((s) => s.responseAudioKey && (s.sttStatus === 'FAILED' || s.sttStatus === 'EMPTY'));
    if (answered.length > 0 && unusable.length / answered.length >= 0.25) {
      flags.push(`${unusable.length} of ${answered.length} responses could not be transcribed`);
    }
    if (interpSegs.length - answered.length >= Math.ceil(interpSegs.length * 0.3)) {
      flags.push(`${interpSegs.length - answered.length} of ${interpSegs.length} turns have no recorded response`);
    }
    const confs = [...interpSegs, ...(englishSeg ? [englishSeg] : [])]
      .map((s) => s.transcriptConfidence)
      .filter((c): c is number => typeof c === 'number');
    const meanConf = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null;
    if (meanConf != null && meanConf < 0.55) flags.push(`Low average transcription confidence (${(meanConf * 100).toFixed(0)}%)`);

    const interpSeconds = interpSegs.reduce((s, x) => s + (x.speechDurationMs ?? 0), 0) / 1000;
    if (interpSeconds < config.minInterpretingSeconds) {
      flags.push(`Only ${interpSeconds.toFixed(0)}s of interpreting detected (minimum ${config.minInterpretingSeconds}s)`);
    }
    const englishSeconds = (englishSeg?.speechDurationMs ?? 0) / 1000;
    if (!englishSeg?.transcript) flags.push('No English response transcript is available');
    else if (englishSeconds < config.minEnglishSpeechSeconds) {
      flags.push(`Only ${englishSeconds.toFixed(0)}s of English speech detected (minimum ${config.minEnglishSpeechSeconds}s)`);
    }

    // ── AI evaluation ────────────────────────────────────────────────────
    const english: EnglishEval = englishSeg?.transcript
      ? await evaluateEnglish(englishQuestion, englishSeg.transcript, englishSeconds, config.minEnglishSpeechSeconds)
      : { fluency: 0, grammarVocabulary: 0, coherence: 0, strengths: [], improvements: ['No English response could be evaluated'], errors: [], confidence: 0 };

    const interp = await evaluateInterpretation(
      target.name,
      interpSegs.map((s) => ({
        index: s.orderIndex,
        speakerLanguage: s.speakerLanguage,
        source: s.sourceText,
        reference: s.referenceText,
        candidate: s.transcript,
        sttConfidence: s.transcriptConfidence,
      }))
    );

    const pct: CriterionScores = {
      fluency: english.fluency,
      grammarVocabulary: english.grammarVocabulary,
      coherence: english.coherence,
      accuracy: interp.accuracy,
      terminology: interp.terminology,
      numbersNamesDates: interp.numbersNamesDates,
      omissionsAdditions: interp.omissionsAdditions,
      protocol: interp.protocol,
    };
    const aiConfidence = Math.min(english.confidence, interp.confidence);
    const criticalErrors = interp.criticalErrors ?? [];

    const report = buildReport({
      config,
      pct,
      aiConfidence,
      criticalErrors,
      flags,
      english,
      englishQuestion,
      englishTranscript: englishSeg?.transcript ?? '',
      englishSeconds,
      interp,
      interpSegs,
      interpSeconds,
      targetName: target.name,
    });

    await prisma.assessmentAttempt.update({
      where: { id: attemptId },
      data: {
        status: 'GRADED',
        gradedAt: new Date(),
        overallScore: report.scores.overall,
        recommendation: report.recommendation,
        criticalErrorCount: criticalErrors.length,
        aiConfidence,
        report: report as unknown as Prisma.InputJsonValue,
        gradingError: null,
      },
    });
    await recomputeOnboardingStatus(attempt.onboardingId);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('[assessment] grading failed', attemptId, message);
    await prisma.assessmentAttempt.update({ where: { id: attemptId }, data: { status: 'GRADING_FAILED', gradingError: message.slice(0, 500) } });
    const a = await prisma.assessmentAttempt.findUnique({ where: { id: attemptId }, select: { gradingAttempts: true, onboardingId: true } });
    if (a && a.gradingAttempts < MAX_AUTO_GRADING_ATTEMPTS) {
      setTimeout(() => queueGrading(attemptId), 60_000 * a.gradingAttempts);
    }
  }
}

function buildReport(i: {
  config: AssessmentConfig;
  pct: CriterionScores;
  aiConfidence: number;
  criticalErrors: InterpEval['criticalErrors'];
  flags: string[];
  english: EnglishEval;
  englishQuestion: string;
  englishTranscript: string;
  englishSeconds: number;
  interp: InterpEval;
  interpSegs: Segment[];
  interpSeconds: number;
  targetName: string;
}) {
  const scores = computeScore(i.pct, i.config);
  const decision = decideRecommendation({
    overall: scores.overall,
    criticalErrors: i.criticalErrors.length,
    aiConfidence: i.aiConfidence,
    reliabilityFlags: i.flags,
    config: i.config,
  });
  const byIndex = new Map(i.interp.turns.map((t) => [t.index, t]));
  return {
    version: 1,
    model: aiModel(),
    gradedAt: new Date().toISOString(),
    targetLanguage: i.targetName,
    scores: { ...scores, pct: i.pct },
    recommendation: decision.recommendation,
    recommendationReasons: decision.reasons,
    aiConfidence: i.aiConfidence,
    reliabilityFlags: i.flags,
    criticalErrors: i.criticalErrors,
    strengths: [...i.english.strengths, ...i.interp.strengths],
    improvements: [...i.english.improvements, ...i.interp.improvements],
    english: {
      question: i.englishQuestion,
      transcript: i.englishTranscript,
      speechSeconds: Math.round(i.englishSeconds),
      strengths: i.english.strengths,
      improvements: i.english.improvements,
      errors: i.english.errors,
      confidence: i.english.confidence,
    },
    interpretation: {
      interpretingSeconds: Math.round(i.interpSeconds),
      confidence: i.interp.confidence,
      turns: i.interpSegs.map((s) => {
        const t = byIndex.get(s.orderIndex);
        return {
          segmentId: s.id,
          index: s.orderIndex,
          speakerLanguage: s.speakerLanguage,
          source: s.sourceText,
          reference: s.referenceText,
          transcript: s.transcript ?? '',
          transcriptConfidence: s.transcriptConfidence,
          status: t?.status ?? (s.responseAudioKey ? 'major_issues' : 'omitted'),
          notes: t?.notes ?? '',
          errors: t?.errors ?? [],
        };
      }),
    },
    config: { weights: i.config.weights, passThreshold: i.config.passThreshold, reviewThreshold: i.config.reviewThreshold },
  };
}

/** Recompute scores and recommendation from stored criterion percentages using the current admin configuration. */
export async function rescoreAttempt(attemptId: string): Promise<void> {
  const attempt = await prisma.assessmentAttempt.findUnique({ where: { id: attemptId } });
  const report = attempt?.report as { scores?: { pct?: CriterionScores }; criticalErrors?: unknown[]; aiConfidence?: number; reliabilityFlags?: string[] } | null;
  if (!attempt || !report?.scores?.pct) throw new Error('Attempt has no grading report');
  const config = await getAssessmentConfig();
  const scores = computeScore(report.scores.pct as CriterionScores, config);
  const decision = decideRecommendation({
    overall: scores.overall,
    criticalErrors: report.criticalErrors?.length ?? 0,
    aiConfidence: report.aiConfidence ?? 0,
    reliabilityFlags: report.reliabilityFlags ?? [],
    config,
  });
  const next = {
    ...(attempt.report as object),
    scores: { ...scores, pct: report.scores.pct },
    recommendation: decision.recommendation,
    recommendationReasons: decision.reasons,
    config: { weights: config.weights, passThreshold: config.passThreshold, reviewThreshold: config.reviewThreshold },
  };
  await prisma.assessmentAttempt.update({
    where: { id: attemptId },
    data: { overallScore: scores.overall, recommendation: decision.recommendation, report: next as unknown as Prisma.InputJsonValue },
  });
}

/** Fire-and-forget: grading runs asynchronously after the HTTP response is sent. */
export function queueGrading(attemptId: string): void {
  setTimeout(() => {
    gradeAttempt(attemptId).catch((e) => console.error('[assessment] queueGrading error', e));
  }, 0);
}

/** Recovery for server restarts: re-queues attempts stuck in SUBMITTED or GRADING. Safe to call often. */
export async function requeueStaleGrading(): Promise<number> {
  const cutoff = new Date(Date.now() - STALE_GRADING_MS);
  await prisma.assessmentAttempt.updateMany({
    where: { status: 'GRADING', gradingStartedAt: { lt: cutoff } },
    data: { status: 'SUBMITTED' },
  });
  const stuck = await prisma.assessmentAttempt.findMany({
    where: { status: 'SUBMITTED', submittedAt: { lt: new Date(Date.now() - 60_000) }, gradingAttempts: { lt: MAX_AUTO_GRADING_ATTEMPTS } },
    select: { id: true },
    take: 20,
  });
  stuck.forEach((a) => queueGrading(a.id));
  return stuck.length;
}

export type { CriterionKey };
