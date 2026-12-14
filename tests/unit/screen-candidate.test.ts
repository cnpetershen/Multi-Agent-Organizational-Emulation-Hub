import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { screenCandidate } from '../../scripts/screen-candidate.mjs';

const load = (dir: string) => JSON.parse(readFileSync(`docs/competition/${dir}/runs.json`, 'utf8'));
const baseline = () => load('decision-boundaries/before');
const permanent = () => load('review-cost/regression');

it('keeps all baseline slots despite control timeouts and requires a strict net saving', () => {
  const result = screenCandidate(baseline(), permanent());
  expect(result.suites[0]).toMatchObject({ correct: 36, equal: 12, passed: true });
  expect(result.total).toBe(63738);
  expect(result.eligibleForBlindTest).toBe(false);
});

it('rejects the historical regression and attributes every token including review', () => {
  const result = screenCandidate(load('decision-boundaries/after'), load('decision-boundaries/verified-regression'));
  expect(result.suites[0]).toMatchObject({ correct: 34, equal: 10, totalTokens: 32362, passed: false });
  expect(result.suites[1].passed).toBe(false);
  expect(result.eligibleForBlindTest).toBe(false);
});

it('cannot trade missing evidence or an invalid verdict for lower cost', () => {
  const data = baseline();
  const row = data.runs.find((r: { arm: string }) => r.arm === 'maoeh');
  row.inputTokens--;
  expect(() => screenCandidate(data, permanent())).toThrow(/token usage/);
  row.calls[0].inputTokens--;
  expect(screenCandidate(data, permanent()).eligibleForBlindTest).toBe(true);
  row.internalVerdictAvailable = false;
  expect(screenCandidate(data, permanent()).eligibleForBlindTest).toBe(false);
  row.messageIds.pop();
  expect(() => screenCandidate(data, permanent())).toThrow(/Incomplete/);
});
