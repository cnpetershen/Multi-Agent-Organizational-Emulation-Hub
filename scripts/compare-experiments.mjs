import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ARMS = ['single', 'multi', 'maoeh'];
const text = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= 200;
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const nullableCount = (value) => value === null || count(value);
const key = (values) => JSON.stringify(values);

/** Validate only recorded facts; an evidence reference is not proof of its contents. */
export function validateStudy(study) {
  if (typeof study !== 'object' || study === null || study.schemaVersion !== 1 || !Array.isArray(study.runs) || study.runs.length > 10000) {
    throw new Error('Expected schemaVersion 1 and at most 10000 runs');
  }
  const seen = new Set();
  for (const [index, run] of study.runs.entries()) {
    const invalid = () => { throw new Error(`Invalid run at index ${index}`); };
    if (typeof run !== 'object' || run === null || !text(run.caseId) || !text(run.provider) || !text(run.model) || !text(run.rubricId) || !text(run.evidenceRef) ||
      !['live', 'mock'].includes(run.mode) || !ARMS.includes(run.arm) || !['completed', 'failed', 'timeout'].includes(run.status) ||
      !count(run.repeat) || !count(run.budgetTokens) || run.budgetTokens === 0 || !count(run.budgetMs) || run.budgetMs === 0 ||
      !nullableCount(run.durationMs) || !nullableCount(run.inputTokens) || !nullableCount(run.outputTokens) ||
      !nullableCount(run.passedCriteria) || !nullableCount(run.totalCriteria)) invalid();
    if ((run.passedCriteria === null) !== (run.totalCriteria === null) ||
      (run.totalCriteria !== null && (run.totalCriteria === 0 || run.passedCriteria > run.totalCriteria))) invalid();
    const identity = key([run.mode, run.provider, run.model, run.caseId, run.repeat, run.arm]);
    if (seen.has(identity)) throw new Error(`Duplicate run at index ${index}`);
    seen.add(identity);
  }
  return study.runs;
}

const safeSum = (values) => values.reduce((total, value) => {
  const next = total + value;
  if (!Number.isSafeInteger(next)) throw new Error('Recorded totals exceed the safe integer range');
  return next;
}, 0);

const sumKnown = (runs, field) => {
  const values = runs.map((run) => run[field]).filter((value) => value !== null);
  return { value: values.length === 0 ? null : safeSum(values), reported: values.length };
};

function summarize(runs, commonlyScored) {
  const duration = sumKnown(runs, 'durationMs');
  const input = sumKnown(runs, 'inputTokens');
  const output = sumKnown(runs, 'outputTokens');
  const scored = commonlyScored;
  return {
    runs: runs.length,
    completed: runs.filter((run) => run.status === 'completed').length,
    failed: runs.filter((run) => run.status === 'failed').length,
    timedOut: runs.filter((run) => run.status === 'timeout').length,
    criteria: { assessedRuns: scored.length,
      passed: scored.length === 0 ? null : safeSum(scored.map((run) => run.passedCriteria)),
      total: scored.length === 0 ? null : safeSum(scored.map((run) => run.totalCriteria)),
      recordedRuns: runs.filter((run) => run.totalCriteria !== null).length },
    durationMs: { mean: duration.reported === 0 ? null : Math.round(duration.value / duration.reported * 100) / 100, reportedRuns: duration.reported },
    inputTokens: { total: input.value, reportedRuns: input.reported },
    outputTokens: { total: output.value, reportedRuns: output.reported },
  };
}

/** Compare only complete, paired trials; unmatched or inconsistent trials stay visible. */
export function compareStudy(study) {
  const runs = validateStudy(study);
  const trials = new Map();
  for (const run of runs) {
    const trialKey = key([run.mode, run.provider, run.model, run.caseId, run.repeat]);
    const trial = trials.get(trialKey) ?? [];
    trial.push(run);
    trials.set(trialKey, trial);
  }
  const cohorts = new Map();
  const excluded = [];
  for (const trial of trials.values()) {
    const first = trial[0];
    const identity = { mode: first.mode, provider: first.provider, model: first.model, caseId: first.caseId, repeat: first.repeat };
    const arms = new Set(trial.map((run) => run.arm));
    const same = (field) => new Set(trial.map((run) => run[field])).size === 1;
    const assessedTotals = new Set(trial.map((run) => run.totalCriteria).filter((value) => value !== null));
    const reason = ARMS.some((arm) => !arms.has(arm)) ? 'missing_arm'
      : !same('budgetTokens') || !same('budgetMs') ? 'budget_mismatch'
        : !same('rubricId') || assessedTotals.size > 1 ? 'rubric_mismatch' : null;
    if (reason !== null) { excluded.push({ ...identity, reason }); continue; }
    const cohortKey = key([first.mode, first.provider, first.model]);
    const cohort = cohorts.get(cohortKey) ?? {
      mode: first.mode, provider: first.provider, model: first.model,
      matchedTrials: 0, runs: [], commonlyScored: [],
    };
    cohort.matchedTrials += 1;
    cohort.runs.push(...trial);
    if (trial.every((run) => run.totalCriteria !== null)) cohort.commonlyScored.push(...trial);
    cohorts.set(cohortKey, cohort);
  }
  return {
    schemaVersion: 1,
    note: 'Self-reported records; evidence and scoring must be independently reviewed. No code was executed by this report.',
    inputRuns: runs.length,
    cohorts: [...cohorts.values()].map((cohort) => ({ mode: cohort.mode, provider: cohort.provider, model: cohort.model,
      matchedTrials: cohort.matchedTrials,
      arms: Object.fromEntries(ARMS.map((arm) => [
        arm, summarize(
          cohort.runs.filter((run) => run.arm === arm),
          cohort.commonlyScored.filter((run) => run.arm === arm),
        ),
      ])) })),
    excludedTrials: excluded,
  };
}

function main() {
  try {
    const path = process.argv[2];
    if (path === undefined) throw new Error('Usage: node scripts/compare-experiments.mjs <study.json>');
    if (statSync(path).size > 4 * 1024 * 1024) throw new Error('Study file exceeds 4 MiB');
    const study = JSON.parse(readFileSync(path, 'utf8'));
    console.log(JSON.stringify(compareStudy(study), null, 2));
  } catch {
    console.error('Unable to read or compare study');
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
