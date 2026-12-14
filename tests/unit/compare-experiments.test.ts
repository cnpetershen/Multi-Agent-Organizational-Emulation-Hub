import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareStudy } from '../../scripts/compare-experiments.mjs';

const base = { caseId: 'synthetic-1', repeat: 1, provider: 'fixture', model: 'fixture-model', mode: 'live',
  rubricId: 'rubric-1', budgetTokens: 1000, budgetMs: 30000, status: 'completed', durationMs: 100,
  inputTokens: 20, outputTokens: null, passedCriteria: 2, totalCriteria: 3, evidenceRef: 'fixture-evidence' };
const paired = () => ['single', 'multi', 'maoeh'].map((arm) => ({ ...base, arm }));

describe('comparison report', () => {
  it('keeps mock and live cohorts separate and reports missing evidence coverage', () => {
    const live = paired();
    live[1] = { ...live[1]!, status: 'failed', inputTokens: null, passedCriteria: null, totalCriteria: null };
    const mock = paired().map((run) => ({ ...run, mode: 'mock' }));
    const result = compareStudy({ schemaVersion: 1, runs: [...live, ...mock] });
    expect(result.cohorts).toHaveLength(2);
    const actual = result.cohorts.find((cohort: { mode: string }) => cohort.mode === 'live');
    expect(actual.matchedTrials).toBe(1);
    expect(actual.arms.multi).toMatchObject({ runs: 1, failed: 1,
      inputTokens: { total: null, reportedRuns: 0 }, criteria: { assessedRuns: 0, passed: null, total: null } });
    expect(actual.arms.single).toMatchObject({ completed: 1, criteria: { assessedRuns: 0, recordedRuns: 1, passed: null, total: null },
      outputTokens: { total: null, reportedRuns: 0 } });
  });

  it('uses the same scored trials for all arms even if a partial trial has higher scores', () => {
    const partial = paired().map((run) => ({ ...run, repeat: 2, passedCriteria: 3 }));
    partial[1] = { ...partial[1]!, passedCriteria: null, totalCriteria: null };
    const [cohort] = compareStudy({ schemaVersion: 1, runs: [...paired(), ...partial] }).cohorts;
    expect(cohort.matchedTrials).toBe(2);
    expect(cohort.arms.single.criteria).toEqual({ assessedRuns: 1, recordedRuns: 2, passed: 2, total: 3 });
    expect(cohort.arms.multi.criteria).toEqual({ assessedRuns: 1, recordedRuns: 1, passed: 2, total: 3 });
    expect(cohort.arms.maoeh.criteria).toEqual(cohort.arms.single.criteria);
  });
  it('excludes missing arms and mismatched budgets or scoring rules', () => {
    const missing = paired().slice(0, 2);
    const budget = paired().map((run) => ({ ...run, caseId: 'budget', budgetMs: run.arm === 'single' ? 10 : 20 }));
    const rubric = paired().map((run) => ({ ...run, caseId: 'rubric', rubricId: run.arm === 'single' ? 'a' : 'b' }));
    const result = compareStudy({ schemaVersion: 1, runs: [...missing, ...budget, ...rubric] });
    expect(result.cohorts).toEqual([]);
    expect(result.excludedTrials.map((trial: { reason: string }) => trial.reason)).toEqual(['missing_arm', 'budget_mismatch', 'rubric_mismatch']);
  });

  it('rejects duplicate records and impossible scoring values', () => {
    expect(() => compareStudy({ schemaVersion: 1, runs: [...paired(), paired()[0]] })).toThrow('Duplicate');
    expect(() => compareStudy({ schemaVersion: 1, runs: [{ ...base, arm: 'single', passedCriteria: 4 }] })).toThrow('Invalid');
    expect(() => compareStudy({ schemaVersion: 1, runs: [{ ...base, arm: 'single', inputTokens: -1 }] })).toThrow('Invalid');
  });

  it('runs as a local report without returning evidence references', () => {
    const dir = mkdtempSync(join(tmpdir(), 'maoeh-study-'));
    try {
      const path = join(dir, 'study.json');
      writeFileSync(path, JSON.stringify({ schemaVersion: 1, runs: paired() }));
      const output = execFileSync(process.execPath, ['scripts/compare-experiments.mjs', path], { cwd: process.cwd(), encoding: 'utf8' });
      expect(output).not.toContain('fixture-evidence');
      expect(JSON.parse(output).cohorts[0].matchedTrials).toBe(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
