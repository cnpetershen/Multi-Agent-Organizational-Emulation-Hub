import { describe, expect, it } from 'vitest';
import type { Task } from '@maoeh/task-system';
import { evaluateVerification } from '@maoeh/workflow-engine';

function submitted(capability: string | null, data: Record<string, unknown>): Task {
  return { capability, result: { data } } as unknown as Task;
}

describe('workflow submission verdict', () => {
  it.each([false, 'false', undefined])('rejects a testing result with invalid verdict %s', (passed) => {
    const data = passed === undefined ? {} : { passed };
    expect(evaluateVerification(submitted('testing', data), null).kind).toBe('fail');
  });

  it('allows an explicit testing pass to reach the existing human gate', () => {
    expect(evaluateVerification(submitted('testing', { passed: true }), null)).toEqual({ kind: 'pass' });
  });

  it('does not reinterpret a non-testing task\'s domain field named passed', () => {
    expect(evaluateVerification(submitted('implementation', { passed: false }), null)).toEqual({ kind: 'pass' });
  });

  it('does not settle a testing task before it has submitted a result', () => {
    expect(evaluateVerification({ capability: 'testing', result: null } as Task, null)).toEqual({ kind: 'pending' });
  });
});
