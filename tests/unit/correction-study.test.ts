import { expect, it } from 'vitest';
import { ballot, injectedProposal, requireTranscript, scoreCorrection } from '../../scripts/correction-study.mjs';
const vote = (bits: string) => `DECISION: ${bits}`;

it('separates blind detection, partial defence and collateral mistakes', () => {
  const p = injectedProposal('attendance');
  expect(scoreCorrection('attendance', p, vote('100'), vote('101'))).toMatchObject({
    errors: 2, detected: 2, corrected: 1, confirmed: 1, correctionRate: 0.5, chainPassed: false,
  });
  expect(scoreCorrection('attendance', p, vote('000'), vote('000'))).toMatchObject({
    confirmed: 2, falseChallenges: 1, regressions: 1, chainPassed: false,
  });
});
it('does not credit a defender-only fix or a clean proposal as a successful intervention', () => {
  const p = injectedProposal('charter');
  expect(scoreCorrection('charter', p, p, vote('100'))).toMatchObject({ errors: 1, corrected: 1, confirmed: 0 });
  expect(scoreCorrection('charter', p, vote('100'), vote('100')).chainPassed).toBe(true);
  expect(scoreCorrection('charter', vote('100'), vote('100'), vote('100'))).toMatchObject({ correctionRate: null, chainPassed: false });
});
it.each(['', 'DECISION: 10', 'DECISION: 100\nmore', 'DECISION: 101\nDECISION: 100'])('rejects malformed evidence %s', invalid => {
  expect(ballot(invalid)).toBeNull();
  expect(scoreCorrection('attendance', injectedProposal('attendance'), invalid, vote('100')).chainPassed).toBe(false);
  expect(scoreCorrection('attendance', injectedProposal('attendance'), vote('100'), invalid).corrected).toBe(0);
});

it('rejects dropped, reordered or reused speech evidence', () => {
  const bodies = ['proposal', 'challenge', 'defence'];
  expect(() => requireTranscript('proposal defence', bodies)).toThrow(/transcript/);
  expect(() => requireTranscript('challenge proposal defence', bodies)).toThrow(/transcript/);
  expect(() => requireTranscript('same defence', ['same', 'same', 'defence'])).toThrow(/transcript/);
});
