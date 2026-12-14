import { expect, it } from 'vitest';
import { preparedInput, trials } from '../../scripts/blind-trials.mjs';
import { scoreCorrection } from '../../scripts/correction-study.mjs';
import { independentReview } from '../../scripts/score-blind-trials.mjs';
import { verifyReview } from '../../scripts/structured-review.mjs';
import { checkShape, loadBlindFixtures, scoreSummary } from '../helpers/blind-fixtures';

it('freezes the four run-01/run-02 raw response groups and keeps their protocol verdicts', () => {
  const fixtures = loadBlindFixtures();
  expect(fixtures).toHaveLength(4);
  for (const fixture of fixtures) {
    const trial = trials.find((entry) => entry.id === fixture.trialId);
    expect(trial, `${fixture.runId}/${fixture.trialId} frozen trial`).toBeDefined();
    if (trial === undefined) continue;

    const challenge = verifyReview(trial.kind, trial.rows, fixture.responses.challenger);
    expect(checkShape(challenge), `${fixture.runId}/${fixture.trialId} challenge`).toEqual(fixture.expected.challenge);

    const defenceProof = fixture.responses.defender.split(/\r?\n/).slice(1).join('\n');
    const defence = verifyReview(trial.kind, trial.rows, defenceProof);
    expect(checkShape(defence), `${fixture.runId}/${fixture.trialId} defence`).toEqual(fixture.expected.defence);

    expect(
      independentReview(fixture.trialId, fixture.responses.challenger, fixture.responses.defender),
      `${fixture.runId}/${fixture.trialId} independent review`,
    ).toEqual(fixture.expected.independent);

    const proposal = preparedInput(trial).proposal;
    const protocol = scoreCorrection(
      trial.kind,
      proposal,
      challenge.valid ? fixture.responses.challenger : null,
      fixture.responses.defender,
      trial.rows,
    );
    expect(scoreSummary(protocol), `${fixture.runId}/${fixture.trialId} protocol score`).toEqual(fixture.expected.protocol);

    const observed = scoreCorrection(
      trial.kind,
      proposal,
      fixture.responses.challenger,
      fixture.responses.defender,
      trial.rows,
    );
    expect(scoreSummary(observed), `${fixture.runId}/${fixture.trialId} observed score`).toEqual(fixture.expected.observed);
    expect(fixture.expected.passed, `${fixture.runId}/${fixture.trialId} passed`).toBe(false);
    expect(fixture.expected.controlPassed, `${fixture.runId}/${fixture.trialId} controlPassed`).toBe(false);
  }
});
