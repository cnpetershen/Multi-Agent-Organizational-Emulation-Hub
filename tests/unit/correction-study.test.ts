import { expect, it } from 'vitest';
import { ballot, correctionGateway, injectedProposal, requireTranscript, reviewStages, scoreCorrection } from '../../scripts/correction-study.mjs';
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

it('does not salvage a multi-DECISION challenge as a detected correction', () => {
  const proposal = injectedProposal('attendance');
  const challenge = 'A 150 210 360\nB 180 179 359\nC 119 240 359\nDECISION: 100\nDECISION: 101';
  expect(scoreCorrection('attendance', proposal, challenge, vote('100'))).toMatchObject({
    detected: 0, confirmed: 0, corrected: 2, chainPassed: false,
  });
});

it('rejects dropped, reordered or reused speech evidence', () => {
  const bodies = ['proposal', 'challenge', 'defence'];
  expect(() => requireTranscript('proposal defence', bodies)).toThrow(/transcript/);
  expect(() => requireTranscript('challenge proposal defence', bodies)).toThrow(/transcript/);
  expect(() => requireTranscript('same defence', ['same', 'same', 'defence'])).toThrow(/transcript/);
});

it('enforces four distinct actors, one correlation, and only the evaluator may retry the verdict', () => {
  const next = reviewStages();
  const call = (stage: string, actor: string, correlation = 'corr', onBehalfOf?: string) => next({
    actorContext: { employeeId: actor, correlationId: correlation, ...(onBehalfOf === undefined ? {} : { onBehalfOf }) },
    request: { requestId: `review-${stage}` },
  });
  expect(call('proposer', 'p')).toBe('proposer');
  expect(() => call('challenger', 'p')).toThrow(/identity/);
  expect(() => call('challenger', 'c', 'other')).toThrow(/identity/);
  expect(() => call('challenger', 'c', 'corr', 'p')).toThrow(/identity/);
  expect(call('challenger', 'c')).toBe('challenger');
  expect(call('defender', 'd')).toBe('defender');
  expect(call('verdict', 'e')).toBe('verdict');
  expect(() => call('verdict-retry', 'f')).toThrow(/identity/);
  expect(call('verdict-retry', 'e')).toBe('verdict-retry');
});

it('rejects a challenger input that leaks either the proposal rationale or its ballot before dispatch', async () => {
  const proposal = injectedProposal('attendance');
  const lines = proposal.split('\n');
  for (const leak of [lines[0]!, lines.at(-1)!]) {
    let dispatched = 0;
    const gateway = correctionGateway('attendance', {
      async generate() {
        dispatched += 1;
        throw new Error('downstream must not run');
      },
    });
    const proposer = await gateway.generate({
      actorContext: { employeeId: 'p', correlationId: 'corr' },
      request: { requestId: 'review-proposer', prompt: '', system: '' },
    });
    expect(proposer.ok).toBe(true);
    await expect(gateway.generate({
      actorContext: { employeeId: 'c', correlationId: 'corr' },
      request: { requestId: 'review-challenger', prompt: `Solve independently from source facts.\n${leak}`, system: '' },
    })).rejects.toThrow('Blind input failed');
    expect(dispatched).toBe(0);
  }
});
