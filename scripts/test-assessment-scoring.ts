import assert from 'node:assert/strict';
import { computeScore, decideRecommendation, DEFAULT_CONFIG, normalizeConfig, type CriterionScores } from '../src/lib/assessment-scoring';

const all = (n: number): CriterionScores => ({ fluency: n, grammarVocabulary: n, coherence: n, accuracy: n, terminology: n, numbersNamesDates: n, omissionsAdditions: n, protocol: n });
const c = DEFAULT_CONFIG;

assert.equal(computeScore(all(100), c).overall, 100);
assert.equal(computeScore(all(0), c).overall, 0);
const s = computeScore(all(50), c);
assert.equal(s.englishScore, 15);
assert.equal(s.interpretationScore, 35);
// Weights are normalized to 100 whatever the admin enters.
const doubled = normalizeConfig({ ...c, weights: Object.fromEntries(Object.entries(c.weights).map(([k, v]) => [k, v * 2])) });
assert.equal(computeScore(all(100), doubled).overall, 100);

const rec = (overall: number, criticalErrors = 0, aiConfidence = 0.9, reliabilityFlags: string[] = []) =>
  decideRecommendation({ overall, criticalErrors, aiConfidence, reliabilityFlags, config: c }).recommendation;
assert.equal(rec(90), 'PASS');
assert.equal(rec(80), 'PASS');
assert.equal(rec(79), 'HUMAN_REVIEW');
assert.equal(rec(65), 'HUMAN_REVIEW');
assert.equal(rec(64), 'RETEST');
assert.equal(rec(95, 1), 'HUMAN_REVIEW'); // critical error blocks auto-pass regardless of score
assert.equal(rec(40, 2), 'RETEST');
assert.equal(rec(95, 0, 0.3), 'HUMAN_REVIEW'); // low AI confidence
assert.equal(rec(95, 0, 0.9, ['STT unreliable']), 'HUMAN_REVIEW'); // reliability flag
console.log('assessment scoring: all tests passed');
