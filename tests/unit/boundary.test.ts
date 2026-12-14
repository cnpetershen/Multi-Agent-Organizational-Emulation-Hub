import { describe, expect, it } from 'vitest';
import { checks } from '../../scripts/score-boundary.mjs';
import { topics, scenarios } from '../../scripts/boundary-cases.mjs';
import { topics as permanent } from '../../scripts/generalization-cases.mjs';
import { topics as transfer } from '../../scripts/transfer-cases.mjs';
import { topics as review } from '../../scripts/review-cost-cases.mjs';
import { grade } from '../../scripts/score-generalization.mjs';

describe('held-out compound boundaries', () => {
  it('preserves the three-item evaluation design and uses distinct topics', () => {
    expect(Object.keys(checks).sort()).toEqual(Object.keys(topics).sort());
    for (const [id, topic] of Object.entries(topics)) {
      expect(Object.hasOwn({ ...permanent, ...transfer, ...review }, id)).toBe(false);
      expect(String(topic).length).toBeLessThan(400);
      expect(String(topic).match(/[ABC]：/g)).toEqual(['A：', 'B：', 'C：']);
      expect(grade(id, null, scenarios, checks)).toBe(0);
    }
  });

  it('distinguishes quorum equality, strict voting majority and separate eligibility', () => {
    expect(checks.charter([50, 30, 21])).toBe(true);
    expect(checks.charter([50, 30, 20])).toBe(false);
    expect(checks.charter([51, 30, 29])).toBe(false);
    expect(checks.bursary([3200, 85, 0])).toBe(true);
    expect(checks.bursary([3200, 0, 30])).toBe(true);
    expect(checks.bursary([3200, 84, 29])).toBe(false);
    expect(checks.bursary([3201, 100, 100])).toBe(false);
  });

  it('includes each gift bundle, respects reservations and excludes non-working time', () => {
    expect(checks.gifts([7, 10, 1])).toBe(true);
    expect(checks.gifts([7, 10, 2])).toBe(false);
    expect(checks.gifts([13, 15, 0])).toBe(true);
    expect(checks.gifts([14, 17, 0])).toBe(false);
    expect(checks.attendance(['08:00', '16:00'])).toBe(true);
    expect(checks.attendance(['08:00', '15:59'])).toBe(false);
    expect(checks.attendance(['10:00', '18:00'])).toBe(true);
    expect(checks.attendance(['10:01', '18:00'])).toBe(false);
    expect(checks.attendance(['12:00', '13:00'])).toBe(false);
  });
});
