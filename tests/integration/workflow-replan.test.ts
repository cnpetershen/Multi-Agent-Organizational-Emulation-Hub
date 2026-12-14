import { describe, expect, it } from 'vitest';
import type { OrgEvent } from '@maoeh/shared-types';
import { WORKFLOW_DRAFT_REPLANNED, WORKFLOW_STEP_ENTERED } from '@maoeh/workflow-engine';
import { collectEvents, createControlHarness } from '../helpers/control-fixtures';
import { must, sim } from '../helpers/workflow-fixtures';

/**
 * G2.2 · ControlPlane -> workflow engine -> event log -> read model.
 *
 * The command changes only an unconfirmed draft's plan. It must pass the existing ControlWorkflow
 * authorization, emit `Workflow.DraftReplanned`, leave zero tasks, and surface the new definition
 * in the same `/api/workflows` read model the canvas uses.
 */
describe('control plane · G2.2 draft replanning', () => {
  it('accepts a replan, projects the new steps, and still creates no tasks', async () => {
    const h = await createControlHarness();
    const started = must(
      h.simulation.workflow.start({
        capabilities: ['implementation'],
        actor: h.harness.actor('ceo-alex'),
        simTime: sim(0),
        title: 'Feature draft',
        goal: 'Ship the capability.',
        awaitConfirmation: true,
      }),
      'draft start',
    );
    await h.simulation.inject(started.events);
    const instanceId = started.instance.instanceId;
    const before = await collectEvents(h.simulation.eventStore);

    const outcome = await h.plane.control.execute(
      h.command('Workflow.ReplanDraft', {
        targetId: instanceId,
        reason: 'the draft now needs QA after implementation',
        extra: {
          plan: [{ capability: 'implementation' }, { capability: 'testing' }],
        },
      }),
    );
    expect(outcome.status, JSON.stringify(outcome.failure)).toBe('accepted');

    const appended = (await collectEvents(h.simulation.eventStore))
      .slice(before.length)
      .map((event: OrgEvent) => event.type);
    expect(appended).toContain(WORKFLOW_DRAFT_REPLANNED);
    expect(appended).not.toContain(WORKFLOW_STEP_ENTERED);
    expect(h.plane.control.query.getTasks()).toHaveLength(0);

    const detail = h.plane.control.query.getWorkflow(instanceId);
    expect(detail?.draft).toBe(true);
    expect(detail?.stepStates).toEqual([]);
    expect(detail?.steps?.map((step) => step.name)).toEqual([
      'Implementation',
      'Testing',
      'Approve generated delivery',
    ]);
    expect(h.audit.find(outcome.commandId)?.verdict).toBe('accepted');
  });

  it('refuses a replan on a running instance and records only the rejection marker', async () => {
    const h = await createControlHarness();
    const instanceId = await h.harness.startProductAnalysis();
    const before = await collectEvents(h.simulation.eventStore);

    const outcome = await h.plane.control.execute(
      h.command('Workflow.ReplanDraft', {
        targetId: instanceId,
        reason: 'attempt to rewrite a running plan',
        extra: { plan: [{ capability: 'testing' }] },
      }),
    );
    expect(outcome.status).toBe('rejected');
    expect(outcome.failure?.code).toBe('INVALID_STATE');

    const appended = (await collectEvents(h.simulation.eventStore))
      .slice(before.length)
      .map((event: OrgEvent) => event.type);
    expect(appended).not.toContain(WORKFLOW_DRAFT_REPLANNED);
    expect(appended).toEqual(['Control.CommandRejected']);
  });

  it('rejects an unknown capability with no fact event and no definition change', async () => {
    const h = await createControlHarness();
    const started = must(
      h.simulation.workflow.start({
        capabilities: ['implementation'],
        actor: h.harness.actor('ceo-alex'),
        simTime: sim(0),
        title: 'Feature draft',
        goal: 'Ship the capability.',
        awaitConfirmation: true,
      }),
      'draft start',
    );
    await h.simulation.inject(started.events);
    const instanceId = started.instance.instanceId;
    const beforeInstance = h.simulation.instanceStore.get(instanceId);
    const before = await collectEvents(h.simulation.eventStore);

    const outcome = await h.plane.control.execute(
      h.command('Workflow.ReplanDraft', {
        targetId: instanceId,
        reason: 'unknown capability must be refused',
        extra: { plan: [{ capability: 'teleportation' }] },
      }),
    );
    expect(outcome.status).toBe('rejected');
    expect(outcome.failure?.code).toBe('INVALID_COMMAND');

    const appended = (await collectEvents(h.simulation.eventStore))
      .slice(before.length)
      .map((event: OrgEvent) => event.type);
    expect(appended).toEqual(['Control.CommandRejected']);
    expect(h.simulation.instanceStore.get(instanceId)).toEqual(beforeInstance);
    expect(h.simulation.instanceStore.get(instanceId)?.version).toBe(1);
  });
});
