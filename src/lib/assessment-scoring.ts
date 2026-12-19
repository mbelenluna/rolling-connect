/**
 * Pure scoring logic for the interpreter assessment (no I/O, fully unit-testable).
 * The AI returns each criterion as a 0-100 percentage; points are derived here from the
 * admin-configurable maximum points so thresholds and weights can change without re-grading.
 */

export type CriterionKey =
  | 'fluency'
  | 'grammarVocabulary'
  | 'coherence'
  | 'accuracy'
  | 'terminology'
  | 'numbersNamesDates'
  | 'omissionsAdditions'
  | 'protocol';

export const CRITERIA: { key: CriterionKey; label: string; group: 'english' | 'interpretation' }[] = [
  { key: 'fluency', label: 'Fluency and intelligibility', group: 'english' },
  { key: 'grammarVocabulary', label: 'Grammar and vocabulary', group: 'english' },
  { key: 'coherence', label: 'Coherence and communication', group: 'english' },
  { key: 'accuracy', label: 'Accuracy and completeness', group: 'interpretation' },
  { key: 'terminology', label: 'Terminology', group: 'interpretation' },
  { key: 'numbersNamesDates', label: 'Numbers, names and dates', group: 'interpretation' },
  { key: 'omissionsAdditions', label: 'Omissions and additions', group: 'interpretation' },
  { key: 'protocol', label: 'Interpreting protocol and preservation of meaning', group: 'interpretation' },
];

export type AssessmentConfig = {
  weights: Record<CriterionKey, number>;
  passThreshold: number; // overall score >= this (and no critical errors) -> PASS
  reviewThreshold: number; // overall score >= this -> HUMAN_REVIEW, otherwise RETEST
  minAiConfidence: number; // below this -> HUMAN_REVIEW
  maxCriticalErrorsForPass: number;
  minEnglishSpeechSeconds: number;
  minInterpretingSeconds: number;
  retentionDays: number; // recordings older than this are purged
};

export const DEFAULT_CONFIG: AssessmentConfig = {
  weights: {
    fluency: 10,
    grammarVocabulary: 10,
    coherence: 10,
    accuracy: 30,
    terminology: 15,
    numbersNamesDates: 10,
    omissionsAdditions: 10,
    protocol: 5,
  },
  passThreshold: 80,
  reviewThreshold: 65,
  minAiConfidence: 0.6,
  maxCriticalErrorsForPass: 0,
  minEnglishSpeechSeconds: 60,
  minInterpretingSeconds: 120,
  retentionDays: 90,
};

export function normalizeConfig(input: unknown): AssessmentConfig {
  const src = (input && typeof input === 'object' ? input : {}) as Partial<AssessmentConfig>;
  const num = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const weights = { ...DEFAULT_CONFIG.weights };
  for (const { key } of CRITERIA) {
    weights[key] = num((src.weights as Record<string, unknown> | undefined)?.[key], DEFAULT_CONFIG.weights[key], 0, 100);
  }
  return {
    weights,
    passThreshold: num(src.passThreshold, DEFAULT_CONFIG.passThreshold, 0, 100),
    reviewThreshold: num(src.reviewThreshold, DEFAULT_CONFIG.reviewThreshold, 0, 100),
    minAiConfidence: num(src.minAiConfidence, DEFAULT_CONFIG.minAiConfidence, 0, 1),
    maxCriticalErrorsForPass: Math.round(num(src.maxCriticalErrorsForPass, DEFAULT_CONFIG.maxCriticalErrorsForPass, 0, 50)),
    minEnglishSpeechSeconds: num(src.minEnglishSpeechSeconds, DEFAULT_CONFIG.minEnglishSpeechSeconds, 10, 600),
    minInterpretingSeconds: num(src.minInterpretingSeconds, DEFAULT_CONFIG.minInterpretingSeconds, 30, 1800),
    retentionDays: Math.round(num(src.retentionDays, DEFAULT_CONFIG.retentionDays, 1, 3650)),
  };
}

export type CriterionScores = Record<CriterionKey, number>; // percentages 0-100

export type ScoreBreakdown = {
  overall: number; // 0-100, normalized so that the configured weights always sum to 100
  englishScore: number;
  interpretationScore: number;
  points: Record<CriterionKey, { score: number; max: number }>;
};

export function computeScore(pct: CriterionScores, config: AssessmentConfig): ScoreBreakdown {
  const totalWeight = CRITERIA.reduce((s, c) => s + config.weights[c.key], 0) || 1;
  const factor = 100 / totalWeight;
  const points = {} as ScoreBreakdown['points'];
  let overall = 0;
  let english = 0;
  let englishMax = 0;
  let interp = 0;
  let interpMax = 0;
  for (const c of CRITERIA) {
    const max = config.weights[c.key] * factor;
    const clamped = Math.min(100, Math.max(0, Number.isFinite(pct[c.key]) ? pct[c.key] : 0));
    const score = (clamped / 100) * max;
    points[c.key] = { score: round1(score), max: round1(max) };
    overall += score;
    if (c.group === 'english') {
      english += score;
      englishMax += max;
    } else {
      interp += score;
      interpMax += max;
    }
  }
  return {
    overall: round1(overall),
    englishScore: round1(english),
    interpretationScore: round1(interp),
    points,
  };
}

export type Recommendation = 'PASS' | 'HUMAN_REVIEW' | 'RETEST';

export type ErrorSeverity = 'critical' | 'major' | 'minor';

export function decideRecommendation(input: {
  overall: number;
  criticalErrors: number;
  aiConfidence: number;
  reliabilityFlags: string[];
  config: AssessmentConfig;
}): { recommendation: Recommendation; reasons: string[] } {
  const { overall, criticalErrors, aiConfidence, reliabilityFlags, config } = input;
  const reasons: string[] = [];

  if (reliabilityFlags.length > 0) {
    reasons.push(...reliabilityFlags);
    return { recommendation: 'HUMAN_REVIEW', reasons };
  }
  if (aiConfidence < config.minAiConfidence) {
    reasons.push(`AI confidence ${(aiConfidence * 100).toFixed(0)}% is below the ${(config.minAiConfidence * 100).toFixed(0)}% minimum`);
    return { recommendation: 'HUMAN_REVIEW', reasons };
  }
  if (criticalErrors > config.maxCriticalErrorsForPass) {
    reasons.push(`${criticalErrors} critical interpretation error(s) flagged`);
    // A high score with critical errors needs a human; a low score is simply a retest.
    return { recommendation: overall >= config.reviewThreshold ? 'HUMAN_REVIEW' : 'RETEST', reasons };
  }
  if (overall >= config.passThreshold) return { recommendation: 'PASS', reasons };
  if (overall >= config.reviewThreshold) {
    reasons.push(`Score ${overall} is between the review (${config.reviewThreshold}) and pass (${config.passThreshold}) thresholds`);
    return { recommendation: 'HUMAN_REVIEW', reasons };
  }
  reasons.push(`Score ${overall} is below the review threshold (${config.reviewThreshold})`);
  return { recommendation: 'RETEST', reasons };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
