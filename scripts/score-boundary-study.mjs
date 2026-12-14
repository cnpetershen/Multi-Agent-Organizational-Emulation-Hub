import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateStudy } from './compare-experiments.mjs';
import { repetitions } from './generalization-cases.mjs';
import { scenarios } from './boundary-cases.mjs';
import { checks as boundaryChecks } from './score-boundary.mjs';

const ARMS = ['single', 'multi', 'maoeh'];

function validateConditions(runs) {
  for (const run of runs) {
    if (run.repeat < 1 || run.repeat > repetitions || run.mode !== 'live' || run.provider !== 'deepseek' ||
        run.model !== 'deepseek-flash' || run.budgetTokens !== 2560 || run.budgetMs !== 100000 ||
        run.rubricId !== 'decision-v1' || !Object.hasOwn(scenarios, run.caseId) ||
        run.calls.length > 5 || run.calls.some(call => !call.error && call.reportedModel !== run.model)) {
      throw new Error('Unexpected experimental conditions');
    }
    for (const field of ['inputTokens', 'outputTokens']) {
      if (run[field] !== null && run.calls.some(call => Number.isSafeInteger(call[field])) &&
          run.calls.reduce((sum, call) => sum + (Number.isSafeInteger(call[field]) ? call[field] : 0), 0) !== run[field]) {
        throw new Error('Inconsistent recorded token usage');
      }
    }
  }
}

function decisionGrade(run) {
  if (run.status !== 'completed' || run.bits === null) return 0;
  if (typeof run.bits !== 'string' || !/^[01]{3}$/.test(run.bits)) throw new Error('Invalid decision');
  return scenarios[run.caseId].rows.reduce((score, row, index) =>
    score + (Number(boundaryChecks[run.caseId](row)) === Number(run.bits[index]) ? 1 : 0), 0);
}

export function evaluateBoundaryStudy(study) {
  const runs = validateStudy(study);
  validateConditions(runs);
  const expected = Object.keys(scenarios).length * repetitions * ARMS.length;
  if (runs.length !== expected) throw new Error('Incomplete design slots');
  for (const caseId of Object.keys(scenarios)) {
    for (let repeat = 1; repeat <= repetitions; repeat++) {
      for (const arm of ARMS) {
        if (!runs.some(run => run.caseId === caseId && run.repeat === repeat && run.arm === arm)) {
          throw new Error('Missing design slot');
        }
      }
    }
  }

  const scores = runs.map(run => ({
    evidenceRef: run.evidenceRef,
    status: run.status,
    passedCriteria: decisionGrade(run),
    totalCriteria: 3,
  }));
  const arms = {};
  const consistency = {};
  for (const arm of ARMS) {
    const group = runs.filter(run => run.arm === arm);
    const durations = group.map(run => run.durationMs).filter(Number.isSafeInteger);
    const usage = field => group.flatMap(run => run.calls)
      .filter(call => Number.isSafeInteger(call[field]))
      .reduce((sum, call) => sum + call[field], 0);
    const missingUsageCalls = group.flatMap(run => run.calls)
      .filter(call => !Number.isSafeInteger(call.inputTokens) || !Number.isSafeInteger(call.outputTokens)).length;
    const completed = group.filter(run => run.status === 'completed');
    const correctItems = group.reduce((sum, run) => sum + decisionGrade(run), 0);
    arms[arm] = {
      runs: group.length,
      completed: completed.length,
      timeouts: group.filter(run => run.status === 'timeout').length,
      failed: group.filter(run => run.status === 'failed').length,
      correctItems,
      designItems: group.length * 3,
      completedAccuracy: completed.length
        ? completed.reduce((sum, run) => sum + decisionGrade(run), 0) / (completed.length * 3)
        : null,
      meanMs: durations.length
        ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length * 100) / 100
        : null,
      durationReportedRuns: durations.length,
      inputTokens: usage('inputTokens'),
      outputTokens: usage('outputTokens'),
      totalTokens: usage('inputTokens') + usage('outputTokens'),
      calls: group.reduce((sum, run) => sum + run.calls.length, 0),
      missingUsageCalls,
    };
    consistency[arm] = Object.fromEntries(Object.keys(scenarios).map(caseId => {
      const bits = group.filter(run => run.caseId === caseId && run.bits !== null).map(run => run.bits);
      const pairs = bits.flatMap((value, index) => bits.slice(index + 1).map(other => value === other));
      return [caseId, {
        validDecisions: bits.length,
        designSlots: repetitions,
        pairs: pairs.length,
        equal: pairs.filter(Boolean).length,
        unanimous: bits.length === repetitions && new Set(bits).size === 1,
      }];
    }));
  }
  return {
    schemaVersion: 1,
    note: 'Decision-v1, three items per design slot. Incomplete runs score zero in full-design accuracy. Token totals sum reported call usage and omit calls with missing usage, which are counted explicitly.',
    inputRuns: runs.length,
    arms,
    consistency,
    scores,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = evaluateBoundaryStudy(JSON.parse(readFileSync(process.argv[2], 'utf8')));
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
