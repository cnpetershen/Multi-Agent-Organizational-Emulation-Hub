import { describe, expect, it } from 'vitest';
import { ACTIONS, PLAN_SUPPORTED_ACTIONS } from '@maoeh/shared-types';
import { PLAN_ACTION_BINDINGS } from '@maoeh/kernel';
import { buildCognitionPrompt } from '../../packages/agent-cognition/src/prompts/cognition';
import { testContext } from '../helpers/cognition-fixtures';

describe('planner and kernel action contract', () => {
  it('advertises exactly the actions the kernel recognizes, with no duplicate entries', () => {
    const prompt = buildCognitionPrompt(testContext());
    const match = prompt.match(/executor-bound action codes \(subject to permission and runtime availability\):\n\[([^\]]+)\]/);
    expect(match).not.toBeNull();
    const advertised = match![1]!.split(', ');
    expect(new Set(advertised).size).toBe(advertised.length);
    expect([...advertised].sort()).toEqual(Object.keys(PLAN_ACTION_BINDINGS).sort());
    expect(advertised).toEqual([...PLAN_SUPPORTED_ACTIONS]);
    expect(ACTIONS).toContain('Speak');
    expect(advertised).not.toContain('Speak');
  });

  it('explains that a bound action may require authorization and Reflect is a no-op', () => {
    const prompt = buildCognitionPrompt(testContext());
    expect(prompt).toContain('subject to permission and runtime availability');
    expect(PLAN_ACTION_BINDINGS['Reflect']).toBe('noop');
    expect(prompt).toContain('`Reflect` is currently a no-op; it does not write memory');
  });
});
