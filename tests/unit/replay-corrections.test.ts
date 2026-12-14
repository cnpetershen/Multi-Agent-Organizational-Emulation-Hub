import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { replayHistory } from '../../scripts/replay-corrections.mjs';

it('separates missed corrections, induced regressions and absence of opportunity', () => {
  const [old, candidate, compact, split, blind] = replayHistory();
  expect(old).toMatchObject({ runs: 6, unscorable: 4 });
  expect(candidate).toMatchObject({ errors: 2, detected: 0, correctionRate: 0 });
  expect(compact).toMatchObject({ errors: 4, confirmed: 0, unscorable: 1 });
  expect(split).toMatchObject({ errors: 0, falseChallenges: 1, regressions: 1 });
  expect(blind).toMatchObject({ runs: 2, errors: 0, correctionRate: null });
});
it('rejects missing, duplicate and mismatched archive references', () => {
  const votes = JSON.parse(readFileSync('docs/competition/candidate-audit/correction/votes.json', 'utf8'));
  expect(() => replayHistory(votes.slice(1))).toThrow(/evidence/);
  expect(() => replayHistory([...votes, votes[0]])).toThrow(/evidence/);
  votes[0].sha.reverse();
  expect(() => replayHistory(votes)).toThrow(/evidence/);
});
