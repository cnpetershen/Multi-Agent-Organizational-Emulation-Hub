import { describe, expect, it } from 'vitest';
import { scoreDecision } from '../../scripts/score-decisions.mjs';

describe('decision study adjudication', () => {
  it('credits only the two correct eligibility decisions when the independent tester is denied', () => {
    expect(scoreDecision('review', '010')).toBe(2);
    expect(scoreDecision('review', '011')).toBe(3);
  });
  it('counts a missing decision as zero and refuses malformed or unknown cases', () => {
    expect(scoreDecision('capacity', null)).toBe(0);
    expect(() => scoreDecision('capacity', '1010')).toThrow();
    expect(() => scoreDecision('constructor', '111')).toThrow();
  });
  it('requires both approval and passing tests, and accepts a fully booked team', () => {
    expect(scoreDecision('release', '111')).toBe(1);
    expect(scoreDecision('capacity', '001')).toBe(2);
  });
});
