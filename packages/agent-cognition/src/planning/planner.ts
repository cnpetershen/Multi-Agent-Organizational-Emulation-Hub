import type { Plan, PlanSupportedAction, Result, Step } from '@maoeh/shared-types';
import { PLAN_SUPPORTED_ACTIONS } from '@maoeh/shared-types';
import type { CognitionError } from '../cognition-errors.js';
import { cognitionError, cognitionIssue } from '../cognition-errors.js';
import type { CognitionPlanDraft } from '../schemas/cognition-output.js';

const ACTION_SPACE: ReadonlySet<string> = new Set<string>(PLAN_SUPPORTED_ACTIONS);

function isSupportedAction(action: string): action is PlanSupportedAction {
  return ACTION_SPACE.has(action);
}

export interface BuildPlanInput {
  readonly draft: CognitionPlanDraft;
  readonly considerationsCount: number;
  readonly idempotencySeed: string;
  readonly maxPlanSteps?: number;
}

export function buildPlan(input: BuildPlanInput): Result<Plan, CognitionError> {
  const { draft, considerationsCount, idempotencySeed } = input;
  const issues: { field: string; reason: string }[] = [];

  if (draft.steps.length === 0) {
    return {
      ok: false,
      error: cognitionIssue('invalid_plan', 'plan.steps', 'a plan must contain at least one step'),
    };
  }

  if (input.maxPlanSteps !== undefined && draft.steps.length > input.maxPlanSteps) {
    return {
      ok: false,
      error: cognitionIssue('invalid_plan', 'plan.steps', `profile allows at most ${input.maxPlanSteps} steps`),
    };
  }

  const steps: Step[] = [];
  draft.steps.forEach((step, index) => {
    const field = `plan.steps[${index}]`;
    if (!isSupportedAction(step.action)) {
      issues.push({
        field: `${field}.action`,
        reason: 'action is outside the executor-bound Action Space',
      });
      return;
    }
    if (step.reasonRef >= considerationsCount) {
      issues.push({
        field: `${field}.reasonRef`,
        reason: `reasonRef ${step.reasonRef} does not reference an existing consideration`,
      });
      return;
    }
    steps.push({
      index,
      action: step.action,
      args: Object.freeze({ ...step.args }),
      reasonRef: step.reasonRef,
      idempotencyKey: `${idempotencySeed}:${index}`,
    });
  });

  if (issues.length > 0) return { ok: false, error: cognitionError('invalid_plan', issues) };

  const goal = draft.goal.trim();
  const doneWhen = draft.doneWhen.trim();
  if (goal === '' || doneWhen === '') {
    return {
      ok: false,
      error: cognitionError('invalid_plan', [
        { field: 'plan.goal', reason: 'goal and doneWhen must not be empty' },
      ]),
    };
  }

  return {
    ok: true,
    value: Object.freeze({
      goal,
      steps: Object.freeze(steps),
      doneWhen,
    }),
  };
}
