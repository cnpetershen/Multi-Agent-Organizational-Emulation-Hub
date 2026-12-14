import { describe, expect, it } from 'vitest';
import { checks } from '../../scripts/score-transfer.mjs';
import { topics } from '../../scripts/transfer-cases.mjs';
import { topics as historical } from '../../scripts/generalization-cases.mjs';

describe('unseen business scenario evaluation', () => {
  it('uses distinct scenarios and preserves decision instructions within the sandbox limit', () => {
    for (const [id, topic] of Object.entries(topics)) {
      expect(Object.hasOwn(historical, id)).toBe(false);
      expect(String(topic).length).toBeLessThan(400);
    }
  });
  it('distinguishes exact handoff, tied lowest score and missed attendance', () => {
    expect(checks.lab(['08:42', '09:07'])).toBe(true);
    expect(checks.lab(['08:42', '09:06'])).toBe(false);
    expect(checks.credits([70,70,80,90,9])).toBe(true);
    expect(checks.credits([70,70,80,89,9])).toBe(false);
    expect(checks.credits([100,100,100,100,7])).toBe(false);
  });
  it('excludes damaged units and keeps vehicle types separate', () => {
    expect(checks.returns([60,0,3])).toBe(false);
    expect(checks.returns([60,1,3])).toBe(true);
    expect(checks.dispatch([1,1,1])).toBe(false);
    expect(checks.dispatch([12,12,2])).toBe(true);
  });
});
