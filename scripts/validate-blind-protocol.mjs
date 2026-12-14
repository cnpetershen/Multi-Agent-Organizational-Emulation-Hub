import { readFileSync } from 'node:fs';
import { limits } from './study-budget.mjs';

const required = [
  'scripts/blind-trials.mjs',
  'scripts/score-blind-trials.mjs',
  'scripts/offline-review.mjs',
  'tests/unit/blind-trials.test.ts',
  'tests/integration/sandbox-session.test.ts',
];
for (const file of required) readFileSync(new URL(`../${file}`, import.meta.url));
if (limits.calls !== 8 || limits.tokens !== 12000 || limits.nanoUsd !== 6000000) {
  throw new Error('Frozen blind-study budget changed');
}
console.log(JSON.stringify({
  status: 'ready-for-authorization',
  apiCalls: 'not started',
  trials: ['window-01', 'assembly-01'],
  maxCalls: limits.calls,
  tokenLimit: limits.tokens,
  estimatedUsd: limits.nanoUsd / 1e9,
  defaultStrategy: '359a7a4',
  candidateEnabled: false,
  historyModified: false,
}));
