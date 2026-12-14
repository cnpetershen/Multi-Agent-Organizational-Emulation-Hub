import { it, expect } from 'vitest';
import { trials, preparedInput } from '../../scripts/blind-trials.mjs';
import { independentReview } from '../../scripts/score-blind-trials.mjs';
import { scenarios } from '../../scripts/boundary-cases.mjs';

it('freezes distinct inputs and keeps intervention metadata outside the topic', () => {
  for (const trial of trials) {
    const { topic, proposal } = preparedInput(trial);
    expect(topic).not.toMatch(/DECISION|RESOLVED|注入|对照/);
    expect(proposal).toMatch(/DECISION: [01]{3}$/);
    for (const row of trial.rows) expect(scenarios[trial.kind as keyof typeof scenarios].rows).not.toContainEqual(row);
  }
});
it.each([
  ['window-01', 'A 180 179 359\nB 163 197 360\nC 116 240 356\nDECISION: 010', '1,3'],
  ['assembly-01', 'A 195 195 78 78\nB 200 201 117 80\nC 210 210 87 84\nDECISION: 001', 'NONE'],
])('independently checks all fields and acknowledgements for %s', (id, proof, ack) => {
  const answer = `RESOLVED: ${ack}\n${proof}`;
  expect(independentReview(id, proof, answer).jointEvidence).toBe(true);
  expect(independentReview(id, proof + '\nDECISION: 111', answer).jointEvidence).toBe(false);
  expect(independentReview(id, proof, answer.replace(ack, '2')).jointEvidence).toBe(false);
  expect(independentReview(id, proof, answer.replace('A ', 'A 0 ')).jointEvidence).toBe(false);
  expect(independentReview(id, null, null).jointEvidence).toBe(false);
});
