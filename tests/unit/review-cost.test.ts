import { describe, expect, it } from 'vitest';
import { checks } from '../../scripts/score-review-cost.mjs';
import { scenarios, topics } from '../../scripts/review-cost-cases.mjs';
import { topics as permanent } from '../../scripts/generalization-cases.mjs';
import { topics as transfer } from '../../scripts/transfer-cases.mjs';
import { grade } from '../../scripts/score-generalization.mjs';

describe('review cost holdout', () => {
  it('keeps the three-item design separate from both previous corpora', () => {
    expect(Object.keys(topics).sort()).toEqual(Object.keys(checks).sort());
    for (const [id, topic] of Object.entries(topics)) {
      expect(Object.hasOwn({ ...permanent, ...transfer }, id)).toBe(false);
      expect(String(topic).length).toBeLessThan(400);
      expect(String(topic).match(/[ABC]：/g)).toEqual(['A：', 'B：', 'C：']);
      expect(grade(id, null, scenarios, checks)).toBe(0);
    }
  });
  it('checks independent eligibility, quorum and strict majority', () => {
    expect(checks.library([6, 2, 4, 0])).toBe(true);
    expect(checks.library([6, 2, 5, 0])).toBe(false);
    expect(checks.library([1, 0, 1, 2])).toBe(false);
    expect(checks.election([12, 8, 5])).toBe(true);
    expect(checks.election([12, 8, 4])).toBe(false);
    expect(checks.election([13, 8, 8])).toBe(false);
  });
  it('rounds each copy independently and caps charges after the free interval', () => {
    expect(checks.printing([3, 2, 4])).toBe(false);
    expect(checks.printing([3, 2, 5])).toBe(true);
    expect(checks.parking([30, 0])).toBe(true);
    expect(checks.parking([50, 3])).toBe(true);
    expect(checks.parking([51, 3])).toBe(false);
    expect(checks.parking([200, 15])).toBe(true);
    expect(checks.parking([200, 14])).toBe(false);
  });
});
