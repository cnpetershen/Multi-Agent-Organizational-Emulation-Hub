import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateStudy } from './compare-experiments.mjs';

// For completed one-round decision studies only. Never impute zero for missing usage.
export function reviewUsage(study) {
  const rows = validateStudy(study).filter(run => run.arm === 'maoeh');
  if (!rows.length) throw new Error('No MAOEH runs');
  const stages = ['proposal', 'challenge', 'defence', 'review', 'retry'].map(stage =>
    ({ stage, calls: 0, input: 0, output: 0 }));
  const residual = [];
  for (const run of rows) {
    const { calls, messageIds } = run;
    if (run.status !== 'completed' || !Array.isArray(calls) || ![4, 5].includes(calls.length) ||
        !Array.isArray(messageIds) || messageIds.length !== 4 || new Set(messageIds).size !== 4 ||
        !messageIds.every(id => typeof id === 'string' && id.trim()) || typeof run.internalVerdictAvailable !== 'boolean') {
      throw new Error('Incomplete one-round record');
    }
    for (const key of ['inputTokens', 'outputTokens']) {
      if (calls.some(c => c.error || !Number.isSafeInteger(c[key]) || c[key] < 0) ||
          calls.reduce((n, c) => n + c[key], 0) !== run[key]) throw new Error('Missing or inconsistent token usage');
    }
    calls.forEach((call, i) => {
      stages[i].calls++;
      stages[i].input += call.inputTokens;
      stages[i].output += call.outputTokens;
    });
    // The two contexts differ (including visible ballots); this is a diagnostic, not a tokenizer.
    residual.push(calls[3].inputTokens - calls[2].inputTokens - calls[2].outputTokens);
  }
  const tokens = parts => parts.reduce((sum, part) => sum + part.input + part.output, 0);
  return { stages, validVerdicts: rows.filter(r => r.internalVerdictAvailable).length,
    firstPass: rows.filter(r => r.calls.length === 4 && r.internalVerdictAvailable).length,
    reviewTokens: tokens(stages.slice(3)), totalTokens: tokens(stages), residual };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const dir of process.argv.slice(2)) {
    const usage = reviewUsage(JSON.parse(readFileSync(join(dir, 'runs.json'), 'utf8')));
    console.log(dir, JSON.stringify(usage));
  }
}
