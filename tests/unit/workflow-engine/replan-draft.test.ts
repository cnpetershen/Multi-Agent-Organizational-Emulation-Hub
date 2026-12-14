import { describe, expect, it } from 'vitest';
import type { WorkflowInstance } from '@maoeh/workflow-engine';
import {
  CAPABILITY_PLAN_CONTEXT_KEY,
  DRAFT_CONTEXT_KEY,
  WORKFLOW_DRAFT_REPLANNED,
  regenerateWorkflowDefinition,
  replayWorkflowInstance,
} from '@maoeh/workflow-engine';
import {
  createWorkflowFixture,
  loadSeedOrganization,
  must,
  sim,
} from '../../helpers/workflow-fixtures';

/**
 * G2.2 · draft replanning.
 *
 * `replanDraft` is the engine-level truth behind "change the plan before execution": it replaces
 * the ordered capability plan of a draft, derives a new definition version, and records the old
 * plan + diff on the log. Nothing enters a stage and no task is created. A replay rebuilds the
 * latest graph from the latest `Workflow.DraftReplanned` payload.
 */

function startDraft(
  f: ReturnType<typeof createWorkflowFixture>,
  capabilities: readonly string[],
) {
  return must(
    f.engine.start({
      capabilities,
      actor: f.ceoActor,
      simTime: sim(1),
      title: 'Draft plan',
      goal: 'Ship the thing.',
      awaitConfirmation: true,
    }),
    'draft start',
  );
}

describe('workflow engine: G2.2 draft replanning', () => {
  it('replaces a draft plan, bumps the definition version, and keeps the draft parked', () => {
    const f = createWorkflowFixture();
    const started = must(
      f.engine.start({
        capabilities: ['implementation'],
        actor: f.ceoActor,
        simTime: sim(1),
        title: 'Draft plan',
        goal: 'Ship the thing.',
        awaitConfirmation: true,
      }),
      'draft start',
    );
    const instanceId = started.instance.instanceId;
    const initialDefinition = f.definitionStore.get(started.instance.workflowId);
    if (initialDefinition === null) throw new Error('definition not saved');

    must(
      f.engine.overrideAssignments({
        instanceId,
        actor: f.ceoActor,
        simTime: sim(2),
        overrides: [{ stepId: 'step-1', employeeId: 'ceo-alex' }],
      }),
      'stage an override before replanning',
    );

    const replanned = must(
      f.engine.replanDraft({
        instanceId,
        actor: f.ceoActor,
        simTime: sim(3),
        reason: 'the requirement now also needs testing',
        plan: [{ capability: 'implementation' }, { capability: 'testing' }],
      }),
      'replan draft',
    );
    expect(replanned.events.map((event) => event.type)).toEqual([WORKFLOW_DRAFT_REPLANNED]);
    expect(replanned.outcome).toBe('transitioned');

    const instance = f.instance(instanceId);
    expect(instance?.version).toBe(2);
    expect(instance?.stepStates).toEqual({});
    expect(instance?.context[DRAFT_CONTEXT_KEY]).toBe(true);
    expect(instance?.context[CAPABILITY_PLAN_CONTEXT_KEY]).toMatchObject({
      capabilities: ['implementation', 'testing'],
    });
    expect(instance?.context['assignmentOverrides']).toBeUndefined();
    expect(f.currentTask(instanceId)).toBeNull();
    expect(f.taskStore.all()).toHaveLength(0);

    const definition = f.definitionStore.get(started.instance.workflowId);
    expect(definition?.version).toBe(2);
    expect(definition?.workflowId).toBe(initialDefinition.workflowId);
    expect(definition?.stages.map((stage) => stage.name)).toEqual([
      'Implementation',
      'Testing',
      'Approval',
    ]);

    const event = replanned.events[0];
    expect(event?.payload).toMatchObject({
      fromVersion: 1,
      toVersion: 2,
      previous: { capabilities: ['implementation'] },
      plan: { capabilities: ['implementation', 'testing'] },
      diff: {
        addedCapabilities: ['testing'],
        removedCapabilities: [],
        reordered: false,
        reassignedCapabilities: [],
      },
    });
  });

  it('replays the latest replanned plan and rebuilds the same definition version', () => {
    const f = createWorkflowFixture();
    const started = must(
      f.engine.start({
        capabilities: ['implementation'],
        actor: f.ceoActor,
        simTime: sim(1),
        title: 'Draft plan',
        goal: 'Ship the thing.',
        awaitConfirmation: true,
      }),
      'draft start',
    );
    f.record(started);
    const replanned = must(
      f.engine.replanDraft({
        instanceId: started.instance.instanceId,
        actor: f.ceoActor,
        simTime: sim(2),
        reason: 'testing is part of the plan now',
        plan: [{ capability: 'implementation' }, { capability: 'testing' }],
      }),
      'replan draft',
    );
    f.record(replanned);

    const replayed: WorkflowInstance | null = replayWorkflowInstance(f.sink);
    expect(replayed).not.toBeNull();
    expect(replayed?.version).toBe(2);
    expect(replayed?.context[CAPABILITY_PLAN_CONTEXT_KEY]).toMatchObject({
      capabilities: ['implementation', 'testing'],
    });
    const rebuilt = regenerateWorkflowDefinition(replayed as WorkflowInstance, ['ceo']);
    expect(rebuilt).toEqual(f.definitionStore.get(started.instance.workflowId));
    expect(rebuilt?.stages.map((stage) => stage.name)).toEqual([
      'Implementation',
      'Testing',
      'Approval',
    ]);
  });

  it('keeps reordered and added/removed capabilities explainable in the diff', () => {
    const f = createWorkflowFixture();
    const started = startDraft(f, ['implementation', 'testing']);
    const replanned = must(
      f.engine.replanDraft({
        instanceId: started.instance.instanceId,
        actor: f.ceoActor,
        simTime: sim(2),
        reason: 'testing must happen before implementation is accepted as complete',
        plan: [{ capability: 'testing' }, { capability: 'implementation' }],
      }),
      'reorder plan',
    );
    expect(replanned.events[0]?.payload).toMatchObject({
      previous: { capabilities: ['implementation', 'testing'] },
      plan: { capabilities: ['testing', 'implementation'] },
      diff: { reordered: true, addedCapabilities: [], removedCapabilities: [] },
    });
  });

  it('refuses the same plan on a non-draft instance', () => {
    const f = createWorkflowFixture();
    const started = must(
      f.engine.start({
        workflowId: 'product-analysis',
        actor: f.ceoActor,
        simTime: sim(1),
        title: 'Running workflow',
        goal: 'Already started.',
      }),
      'template start',
    );
    const result = f.engine.replanDraft({
      instanceId: started.instance.instanceId,
      actor: f.ceoActor,
      simTime: sim(2),
      reason: 'should not apply',
      plan: [{ capability: 'testing' }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected refusal');
    expect(result.error.code).toBe('instance_not_draft');
  });

  it('refuses an empty, duplicate, unknown, or over-limit plan with no side effects', () => {
    const f = createWorkflowFixture();
    const started = startDraft(f, ['implementation']);
    const instanceId = started.instance.instanceId;
    const before = f.instanceStore.get(instanceId);
    const definitionBefore = f.definitionStore.get(started.instance.workflowId);

    const badPlans: readonly (readonly { readonly capability: string }[])[] = [
      [],
      [{ capability: 'implementation' }, { capability: 'implementation' }],
      [{ capability: 'teleportation' }],
      [{ capability: 'implementation' }, { capability: 'teleportation' }],
      Array.from({ length: 25 }, (_, index) => ({ capability: `capability-${String(index)}` })),
    ];
    for (const plan of badPlans) {
      const result = f.engine.replanDraft({
        instanceId,
        actor: f.ceoActor,
        simTime: sim(2),
        reason: 'invalid replan',
        plan,
      });
      expect(result.ok, JSON.stringify(plan)).toBe(false);
      if (result.ok) throw new Error('expected refusal');
      expect(result.error.code).toBe('invalid_input');
    }
    expect(f.instanceStore.get(instanceId)).toEqual(before);
    expect(f.definitionStore.get(started.instance.workflowId)).toEqual(definitionBefore);
    expect(f.definitionStore.get(started.instance.workflowId)?.version).toBe(1);
    expect(f.taskStore.all()).toHaveLength(0);
  });

  it('refuses a capability whose resolved seat has no executable employee', () => {
    const organization = loadSeedOrganization();
    organization.employees = organization.employees.map((employee) =>
      String(employee.id) === 'engineer-mike'
        ? { ...employee, status: 'suspended' as const }
        : employee,
    );
    const f = createWorkflowFixture({ organization });
    const started = startDraft(f, ['implementation']);
    const result = f.engine.replanDraft({
      instanceId: started.instance.instanceId,
      actor: f.ceoActor,
      simTime: sim(2),
      reason: 'the resolved engineer is suspended',
      plan: [{ capability: 'implementation' }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected refusal');
    expect(result.error.code).toBe('invalid_input');
    expect(
      result.error.issues.some((issue) => issue.reason.includes('no executable employee') || issue.reason.includes('employment status')),
    ).toBe(true);
    expect(f.taskStore.all()).toHaveLength(0);
    expect(f.instance(started.instance.instanceId)?.version).toBe(1);
  });
});
