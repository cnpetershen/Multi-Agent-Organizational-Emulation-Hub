import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { evaluate } from './score-generalization.mjs';
import { scenarios } from './boundary-cases.mjs';
import { checks } from './score-boundary.mjs';
import { reviewUsage } from './review-usage.mjs';

function metrics(study, boundary) {
  const report = boundary ? evaluate(study, scenarios, checks) : evaluate(study);
  const rows = study.runs.filter(r => r.arm === 'maoeh');
  const refs = new Set(rows.map(r => r.evidenceRef));
  if (refs.size !== 12 || new Set(study.runs.map(r => r.evidenceRef)).size !== 36 ||
      rows.some(r => r.interventions !== 0 || r.calls.some(c => !/^[a-f0-9]{64}$/.test(c.sha256)))) {
    throw new Error('Incomplete or ambiguous evidence');
  }
  // Use every MAOEH slot, even if an unrelated control timed out.
  const correct = report.scores.filter(r => refs.has(r.evidenceRef)).reduce((n, r) => n + (r.passedCriteria ?? 0), 0);
  const equal = Object.values(report.consistency.maoeh).reduce((n, x) => n + x.equal, 0);
  const { stages, validVerdicts, totalTokens } = reviewUsage(study);
  return { correct, equal, validVerdicts, totalTokens, stages };
}

export function screenCandidate(boundary, permanent) {
  const suites = [boundary, permanent].map((study, i) => {
    const result = metrics(study, i === 0);
    const ceiling = [31381, 32357][i];
    return { ...result, ceiling, passed: result.correct === 36 && result.equal === 12 &&
      result.validVerdicts === 12 && result.totalTokens <= ceiling };
  });
  const total = suites.reduce((sum, s) => sum + s.totalTokens, 0);
  return { suites, total, eligibleForBlindTest: suites.every(s => s.passed) && total < 63738 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const load = dir => JSON.parse(readFileSync(join(dir, 'runs.json'), 'utf8'));
  console.log(JSON.stringify(screenCandidate(load(process.argv[2]), load(process.argv[3])), null, 2));
}
