import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rules, stability, evaluate, grade } from '../../scripts/score-generalization.mjs';
import { scenarios } from '../../scripts/generalization-cases.mjs';

describe('held-out business decisions', () => {
  it('handles exact thresholds, split shifts and fractional shipment weights', () => {
    expect(rules.replenishment([10, 1, 2, 3, 2, 3])).toBe(false);
    expect(rules.replenishment([10, 1, 3, 3, 2, 3])).toBe(true);
    expect(rules.coupon([100, 101, 90, 80])).toBe(false);
    expect(rules.coupon([100, 100, 20, 80])).toBe(false);
    expect(rules.coupon([100, 100, 21, 80])).toBe(true);
    expect(rules.support(['11:40', '13:55'])).toBe(false);
    expect(rules.support(['11:40', '13:56'])).toBe(true);
    expect(rules.freight([10, 10, 10, 5.01])).toBe(true);
    expect(rules.freight([60, 10, 50, 3])).toBe(false);
    expect(rules.freight([61, 10, 50, 3])).toBe(true);
    expect(grade('coupon', null)).toBe(0);
    expect(() => grade('coupon', '1101')).toThrow();
  });
  it('does not treat missing outcomes as agreement', () => {
    const series = ['101', '101', '001'].map(bits => ({ status: 'completed', bits }));
    expect(stability(series)).toMatchObject({ equal: 1, pairs: 3, unanimous: false });
    expect(stability([...series.slice(0, 2), { status: 'timeout', bits: null }])).toMatchObject({ equal: 1, pairs: 1, unanimous: false });
  });
  it('rejects missing arms, duplicate runs and budget drift', () => {
    const runs = Object.keys(scenarios).flatMap(caseId => [1,2,3].flatMap(repeat => ['single','multi','maoeh'].map(arm => ({
      caseId, repeat, arm, bits: null, mode: 'live', model: 'deepseek-flash', provider: 'deepseek', status: 'failed',
      evidenceRef: `${caseId}-${arm}-${repeat}`, budgetTokens: 2560, budgetMs: 100000, rubricId: 'decision-v1',
      inputTokens: null, outputTokens: null, durationMs: 10, totalCriteria: null, passedCriteria: null, calls: [],
    }))));
    const study = { schemaVersion: 1, runs };
    expect(evaluate(study).summary.cohorts[0].matchedTrials).toBe(12);
    expect(() => evaluate({ ...study, runs: runs.slice(1) })).toThrow();
    expect(() => evaluate({ ...study, runs: [...runs, runs[0]] })).toThrow();
    runs[0]!.budgetMs++;
    expect(() => evaluate(study)).toThrow();
  });
});

// These cases have been inspected during development. Never report them as unseen again.
describe('permanent decision regression corpus (8bfef41)', () => {
  it('pins the original scenarios and reproduces the entire historical report offline', () => {
    const read = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const digest = (file: string) => createHash('sha256').update(read(file)).digest('hex');
    const root = 'docs/competition/generalization';
    expect(digest('scripts/generalization-cases.mjs')).toBe('914a40f3d9daff7dda19e556ada9b900e1c080cea52751b798fc1aa47c9f88d3');
    expect(digest(`${root}/runs.json`)).toBe('912ef9a181a62b4e602c953032f243bf0d58f47a113099ddee5e5f8de88ec703');
    const study = JSON.parse(read(`${root}/runs.json`));
    expect(evaluate(study)).toEqual(JSON.parse(read(`${root}/report.json`)));
  });
});
