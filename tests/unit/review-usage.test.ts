import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reviewUsage } from '../../scripts/review-usage.mjs';

function pilot() {
  return JSON.parse(readFileSync('docs/competition/review-cost/pilot/runs.json', 'utf8'));
}

describe('one-round review accounting', () => {
  it('charges all failed first passes and their repairs to review', () => {
    const cost = reviewUsage(pilot());
    expect(cost).toMatchObject({ firstPass: 7, validVerdicts: 12, reviewTokens: 14910, totalTokens: 36553 });
    expect(cost.stages[4]).toEqual({ stage: 'retry', calls: 5, input: 3982, output: 376 });
  });
  it('rejects missing usage, drifted totals and duplicate message events', () => {
    const study = pilot();
    const row = study.runs.find((r: { arm: string }) => r.arm === 'maoeh');
    row.inputTokens++;
    expect(() => reviewUsage(study)).toThrow(/token usage/);
    row.inputTokens--;
    const first = row.calls[0].inputTokens;
    row.calls[0].inputTokens = null;
    expect(() => reviewUsage(study)).toThrow(/token usage/);
    row.calls[0].inputTokens = first;
    row.messageIds[0] = row.messageIds[1];
    expect(() => reviewUsage(study)).toThrow(/record/);
  });
});
