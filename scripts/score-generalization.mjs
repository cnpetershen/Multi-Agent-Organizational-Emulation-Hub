import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareStudy, validateStudy } from './compare-experiments.mjs';
import { repetitions, scenarios } from './generalization-cases.mjs';

function minutes(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}
export const rules = {
  replenishment: ([stock, transit, backorders, daily, days, safety]) => stock + transit - backorders < daily * days + safety,
  coupon: ([price, minimum, discount, percent]) => price >= minimum && discount * 100 > price * (100 - percent),
  support: ([start, end]) => [['09:00', '12:00'], ['13:30', '18:00']].reduce((sum, [a,b]) =>
    sum + Math.max(0, Math.min(minutes(end), minutes(b)) - Math.max(minutes(start), minutes(a))), 0) > 45,
  freight: ([l, w, h, weight]) => Math.ceil(Math.max(l * w * h / 6000, weight)) >= 6,
};

export function grade(caseId, bits, cases = scenarios, checks = rules) {
  if (!Object.hasOwn(cases, caseId)) throw new Error('Unknown case');
  if (bits === null) return 0;
  if (typeof bits !== 'string' || !/^[01]{3}$/.test(bits)) throw new Error('Invalid decision');
  return cases[caseId].rows.filter((row, i) => Number(checks[caseId](row)) === Number(bits[i])).length;
}

export function stability(series) {
  const valid = series.filter(r => r.status === 'completed' && r.bits !== null);
  const pairs = valid.flatMap((a,i) => valid.slice(i+1).map(b => a.bits === b.bits));
  return { valid: valid.length, pairs: pairs.length, equal: pairs.filter(Boolean).length,
    unanimous: valid.length === repetitions && new Set(valid.map(r => r.bits)).size === 1 };
}

export function evaluate(study, cases = scenarios, checks = rules) {
  const runs = validateStudy(study).map(r => {
    if (r.repeat < 1 || r.repeat > repetitions || r.mode !== 'live' || r.provider !== 'deepseek' || r.model !== 'deepseek-flash' ||
        r.budgetTokens !== 2560 || r.budgetMs !== 100000 || r.rubricId !== 'decision-v1' || !Object.hasOwn(cases, r.caseId) ||
        r.calls.some(c => !c.error && c.reportedModel !== r.model)) throw new Error('Unexpected experimental conditions');
    return { ...r, passedCriteria: r.status === 'completed' ? grade(r.caseId, r.bits, cases, checks) : null,
      totalCriteria: r.status === 'completed' ? 3 : null };
  });
  const summary = compareStudy({ schemaVersion: 1, runs });
  if (summary.excludedTrials.length || summary.cohorts[0]?.matchedTrials !== Object.keys(cases).length * repetitions) throw new Error('Incomplete design');
  const consistency = {};
  for (const arm of ['single', 'multi', 'maoeh']) {
    consistency[arm] = Object.fromEntries(Object.keys(cases).map(id => [id, stability(runs.filter(r => r.arm === arm && r.caseId === id))]));
  }
  return { summary, consistency, scores: runs.map(({ evidenceRef, passedCriteria, totalCriteria }) => ({ evidenceRef, passedCriteria, totalCriteria })) };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = evaluate(JSON.parse(readFileSync(process.argv[2], 'utf8')));
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
