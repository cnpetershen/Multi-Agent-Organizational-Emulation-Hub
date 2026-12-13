import { describe, expect, it } from 'vitest';
import { parseRequirementPlan } from '../../../apps/web/src/planning';
import { previousRequirementVersion, requirementChanges } from '../../../apps/web/src/requirement-diff';

const labels = { procedure: 'steps', expected: 'expected', method: 'method', manual: 'manual', browser: 'browser',
  blocking: 'blocking', optional: 'optional', answer: 'answer', mitigation: 'mitigation' };
const base = parseRequirementPlan({ requirementId: 'req-1', version: 1, title: 'Registration',
  deliverables: ['Page'], acceptanceCriteria: ['Reject duplicates'], requiredCapabilities: ['testing'] });

describe('requirement version comparison', () => {
  it('selects the nearest saved predecessor even if versions arrive out of order', () => {
    const second = { ...base, version: 2 };
    const third = { ...base, version: 3 };
    expect(previousRequirementVersion([third, base, second], third)?.version).toBe(2);
    expect(previousRequirementVersion([third, base, second], base)).toBeNull();
  });

  it('reports edited verification details as well as additions and removals', () => {
    const after = { ...base, version: 2, deliverables: ['Page', 'CSV'],
      acceptanceChecks: [{ ...base.acceptanceChecks[0]!, procedure: 'Submit twice', expected: 'Reject the second' }],
      requiredCapabilities: [] };
    const changes = requirementChanges(base, after, labels);
    expect(changes.map((change) => change.field)).toEqual(['deliverables', 'acceptance', 'capabilities']);
    expect(changes.find((change) => change.field === 'acceptance')?.after[0]).toContain('expected: Reject the second');
    expect(changes.find((change) => change.field === 'capabilities')?.after).toEqual([]);
  });

  it('does not claim a content change when only the status or check identifier changes', () => {
    const after = { ...base, version: 2, status: 'confirmed' as const,
      acceptanceChecks: [{ ...base.acceptanceChecks[0]!, id: 'different-id' }] };
    expect(requirementChanges(base, after, labels)).toEqual([]);
  });
});
