import { describe, expect, it } from 'vitest';
import { createReworkCoordinator, createTaskReworkCoordinator } from '@maoeh/task-system';
import { createFileReworkStore } from '@maoeh/task-system';
import { createWorkflowFixture, must, sim } from '../helpers/workflow-fixtures';
import { mkdtemp, appendFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const evidence = (overrides: Record<string, unknown> = {}) => ({
  runId: 'run-1',
  status: 'failed' as const,
  failedStep: 'assertion step',
  errorCategory: 'scenario_assertion',
  ...overrides,
});

describe('G1.4 failure rework coordinator', () => {
  it('analyzes a failure, creates scoped rework, re-runs and independently verifies it', async () => {
    const created: string[] = [];
    const coordinator = createReworkCoordinator({
      maxAttempts: 2,
      createReworkTask: ({ reworkId }) => {
        created.push(reworkId);
        return 'task-rework-1';
      },
      execute: async () => ({ passed: true, resultSummary: 'fixed selector' }),
      verify: async () => true,
    });
    const record = coordinator.request('task-1', evidence());
    expect(record.status).toBe('queued');
    expect(record.reworkTaskId).toBe('task-rework-1');
    expect(created).toHaveLength(1);
    const passed = await coordinator.run(record.reworkId);
    expect(passed.status).toBe('passed');
    expect(passed.attempt).toBe(1);
    expect(passed.history.map((entry) => entry.status)).toEqual([
      'queued',
      'executing',
      'awaiting_reverification',
      'passed',
    ]);
  });

  it('requires human approval for high-risk failures and rejects invalid decisions', async () => {
    const coordinator = createReworkCoordinator({
      createReworkTask: () => 'task-rework-high',
      authorizeApproval: (reviewer) => reviewer === 'reviewer',
      execute: async () => ({ passed: true, resultSummary: 'should not run' }),
      verify: async () => true,
    });
    const record = coordinator.request('task-2', evidence({
      status: 'unavailable',
      errorCategory: 'browser_unavailable',
      failedStep: 'network security check',
    }));
    expect(record.status).toBe('awaiting_approval');
    await expect(coordinator.run(record.reworkId)).rejects.toThrow('rework_not_runnable');
    expect(() => coordinator.reject(record.reworkId, 'reviewer', '')).toThrow('rejection_reason_required');
    const approved = coordinator.approve(record.reworkId, 'reviewer', 'approved after review');
    expect(approved.status).toBe('queued');
  });

  it('requires a configured authorizer and clears approval after a high-risk re-verification fails', async () => {
    const options = {
      createReworkTask: () => 'task-rework-high',
      execute: async () => ({ passed: true, resultSummary: 'work finished' }),
      verify: async () => false,
    };
    const failure = evidence({ failedStep: 'security check' });
    const closed = createReworkCoordinator(options);
    expect(() => closed.approve(closed.request('task-1', failure).reworkId, 'reviewer')).toThrow('approval_forbidden');
    const coordinator = createReworkCoordinator({ ...options, authorizeApproval: () => true });
    const { reworkId } = coordinator.request('task-1', failure);
    coordinator.approve(reworkId, 'reviewer');
    expect(await coordinator.run(reworkId)).toMatchObject({
      status: 'awaiting_approval',
      approval: { status: 'pending', decidedBy: null },
    });
    await expect(coordinator.run(reworkId)).rejects.toThrow('rework_not_runnable');
  });

  it('stops after the retry cap and never loops indefinitely', async () => {
    let executions = 0;
    const coordinator = createReworkCoordinator({
      maxAttempts: 2,
      createReworkTask: () => 'task-rework-3',
      execute: async () => {
        executions += 1;
        return { passed: false, resultSummary: 'still failing' };
      },
      verify: async () => false,
    });
    let record = coordinator.request('task-3', evidence());
    record = await coordinator.run(record.reworkId);
    expect(record.status).toBe('queued');
    record = await coordinator.run(record.reworkId);
    expect(record.status).toBe('exhausted');
    expect(executions).toBe(2);
    await expect(coordinator.run(record.reworkId)).rejects.toThrow('rework_not_runnable');
  });

  it('converts executor and verifier exceptions into reviewable failure states', async () => {
    const executor = createReworkCoordinator({
      maxAttempts: 1,
      execute: async () => {
        throw new Error('unsafe executor failure');
      },
      verify: async () => true,
    });
    const executionFailure = await executor.run(executor.request('task-4', evidence()).reworkId);
    expect(executionFailure.status).toBe('exhausted');

    const verifier = createReworkCoordinator({
      maxAttempts: 1,
      execute: async () => ({ passed: true, resultSummary: 'fixed' }),
      verify: async () => {
        throw new Error('verification unavailable');
      },
    });
    const verificationFailure = await verifier.run(verifier.request('task-5', evidence()).reworkId);
    expect(verificationFailure.status).toBe('exhausted');
  });

  it('creates a real rework task through TaskService.dispatch and preserves the source contract', () => {
    const fixture = createWorkflowFixture({
      policy: {
        grants: [
          { subject: { kind: 'any' }, action: 'DispatchWork', resource: 'position:*' },
          { subject: { kind: 'any' }, action: 'AcceptTask', resource: 'task:*' },
          { subject: { kind: 'any' }, action: 'StartTask', resource: 'task:*' },
          { subject: { kind: 'any' }, action: 'ProgressReport', resource: 'task:*' },
          { subject: { kind: 'any' }, action: 'CompleteTask', resource: 'task:*' },
        ],
        denies: [],
      },
    });
    const source = must(fixture.tasks.dispatch({
      actor: fixture.ceoActor,
      simTime: sim(1),
      positionId: 'engineer',
      title: 'Implement login',
      goal: 'Deliver the login endpoint',
      requiredSkills: ['backend'],
      verification: { kind: 'deterministic', requiredOutputKeys: ['endpoint'] },
      maxAttempts: 2,
    }), 'source dispatch');
    const coordinator = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(2),
      execute: async () => ({ passed: true, resultSummary: 'selector corrected' }),
      verify: async () => true,
    });

    const record = coordinator.request(source.task.taskId, evidence({ runId: 'real-run-1' }));
    expect(record.status).toBe('queued');
    expect(record.reworkTaskId).toBeTruthy();
    const rework = fixture.tasks.get(record.reworkTaskId ?? '');
    expect(rework?.assignment.positionId).toBe('engineer');
    expect(rework?.verification).toEqual(source.task.verification);
    expect(rework?.requiredSkills).toEqual(source.task.requiredSkills);
  });

  it('blocks a high-risk rework when approved task creation fails, without leaving a runnable record', async () => {
    const coordinator = createReworkCoordinator({
      authorizeApproval: () => true,
      createReworkTask: () => null,
      execute: async () => ({ passed: true, resultSummary: 'must not run' }),
      verify: async () => true,
    });
    const record = coordinator.request('task-create-fail', evidence({
      status: 'unavailable',
      errorCategory: 'browser_unavailable',
      failedStep: 'security check',
    }));
    expect(record.status).toBe('awaiting_approval');
    expect(record.reworkTaskId).toBeNull();
    const blocked = coordinator.approve(record.reworkId, 'reviewer', 'approved but task creation fails');
    expect(blocked).toMatchObject({
      status: 'blocked',
      reworkTaskId: null,
      approval: { status: 'approved', reason: 'rework task creation failed' },
    });
    await expect(coordinator.run(record.reworkId)).rejects.toThrow('rework_not_runnable');
  });

  it('does not create high-risk work before approval and deduplicates a repeated run', () => {
    const fixture = createWorkflowFixture({
      policy: {
        grants: [
          { subject: { kind: 'any' }, action: 'DispatchWork', resource: 'position:*' },
          { subject: { kind: 'any' }, action: 'AcceptTask', resource: 'task:*' },
          { subject: { kind: 'any' }, action: 'StartTask', resource: 'task:*' },
          { subject: { kind: 'any' }, action: 'ProgressReport', resource: 'task:*' },
          { subject: { kind: 'any' }, action: 'CompleteTask', resource: 'task:*' },
        ],
        denies: [],
      },
    });
    const source = must(fixture.tasks.dispatch({
      actor: fixture.ceoActor,
      simTime: sim(1),
      positionId: 'engineer',
      title: 'Run security verification',
      goal: 'Verify the release security boundary',
      verification: { kind: 'deterministic', requiredOutputKeys: ['report'] },
    }), 'source dispatch');
    const before = fixture.tasks.all().length;
    const coordinator = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(2),
      authorizeApproval: (reviewerId) => reviewerId === 'ceo-alex',
      execute: async () => ({ passed: true, resultSummary: 'reviewed' }),
      verify: async () => true,
    });
    const failed = evidence({
      runId: 'security-run-1',
      status: 'unavailable',
      errorCategory: 'browser_unavailable',
      failedStep: 'security browser check',
    });
    const pending = coordinator.request(source.task.taskId, failed);
    expect(pending.status).toBe('awaiting_approval');
    expect(pending.reworkTaskId).toBeNull();
    expect(fixture.tasks.all()).toHaveLength(before);
    expect(coordinator.request(source.task.taskId, failed).reworkId).toBe(pending.reworkId);
    expect(() => coordinator.approve(pending.reworkId, 'engineer-mike', 'attempt')).toThrow('approval_forbidden');
    const approved = coordinator.approve(pending.reworkId, 'ceo-alex', 'manual review completed');
    expect(approved.status).toBe('queued');
    expect(approved.reworkTaskId).toBeTruthy();
    expect(fixture.tasks.all()).toHaveLength(before + 1);
  });

  it('recovers records after restart and keeps duplicate run requests idempotent', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'maoeh-rework-'));
    const storePath = path.join(dir, 'rework.jsonl');
    const firstStore = createFileReworkStore({ path: storePath });
    const first = createReworkCoordinator({
      store: firstStore,
      createReworkTask: () => 'task-rework-persisted',
      execute: async () => ({ passed: true, resultSummary: 'fixed' }),
      verify: async () => true,
    });
    const created = first.request('task-persisted', evidence({ runId: 'restart-run' }));
    const secondStore = createFileReworkStore({ path: storePath });
    const second = createReworkCoordinator({
      store: secondStore,
      createReworkTask: () => 'should-not-create-again',
      execute: async () => ({ passed: true, resultSummary: 'fixed after restart' }),
      verify: async () => true,
    });
    const recovered = second.request('task-persisted', evidence({ runId: 'restart-run' }));
    expect(secondStore.recovered.records).toBeGreaterThan(0);
    expect(recovered.reworkId).toBe(created.reworkId);
    expect(recovered.reworkTaskId).toBe('task-rework-persisted');
    expect((await second.run(recovered.reworkId)).status).toBe('passed');
    const restartedAgain = createReworkCoordinator({
      store: createFileReworkStore({ path: storePath }),
      execute: async () => ({ passed: true, resultSummary: 'must not run' }),
      verify: async () => true,
    });
    expect(restartedAgain.get(recovered.reworkId)?.status).toBe('passed');
  });

  it('skips a truncated persistence tail and continues from the last valid state', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'maoeh-rework-tail-'));
    const storePath = path.join(dir, 'rework.jsonl');
    const store = createFileReworkStore({ path: storePath });
    const coordinator = createReworkCoordinator({
      store,
      createReworkTask: () => 'task-tail',
      execute: async () => ({ passed: true, resultSummary: 'fixed' }),
      verify: async () => true,
    });
    const record = coordinator.request('task-tail', evidence({ runId: 'tail-run' }));
    await coordinator.run(record.reworkId);
    await appendFile(storePath, '{"reworkId":"truncated"', 'utf8');
    const recovered = createFileReworkStore({ path: storePath });
    expect(recovered.recovered.skipped).toBe(1);
    expect(recovered.all()[0]?.status).toBe('passed');
    recovered.save({ ...record, reworkId: 'next-rework' });
    expect(createFileReworkStore({ path: storePath }).all()).toHaveLength(2);
  });

  it.each([
    ['executing', 2, 'awaiting_approval'],
    ['awaiting_reverification', 2, 'awaiting_approval'],
    ['executing', 1, 'exhausted'],
  ] as const)('recovers an interrupted %s with cap %s as %s', async (phase, maxAttempts, status) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'maoeh-rework-interrupted-'));
    const storePath = path.join(dir, 'rework.jsonl');
    const store = createFileReworkStore({ path: storePath });
    const first = createReworkCoordinator({
      maxAttempts,
      store: { ...store, save: (record) => {
        if (record.history.at(-2)?.status === phase) throw new Error('persistence interrupted');
        store.save(record);
      } },
      createReworkTask: () => 'existing-rework-task',
      execute: async () => ({ passed: true, resultSummary: 'work finished' }),
      verify: async () => true,
    });
    const { reworkId } = first.request('source-task', evidence());
    await expect(first.run(reworkId)).rejects.toThrow('persistence interrupted');

    const reopenedStore = createFileReworkStore({ path: storePath });
    expect(reopenedStore.all()[0]?.status).toBe(phase);
    const restarted = createReworkCoordinator({
      store: reopenedStore,
      authorizeApproval: (reviewer) => reviewer === 'reviewer',
      createReworkTask: () => { throw new Error('must reuse existing task'); },
      execute: async () => ({ passed: true, resultSummary: 'work finished' }),
      verify: async () => true,
    });
    expect(restarted.request('source-task', evidence())).toMatchObject({
      reworkId, reworkTaskId: 'existing-rework-task', attempt: 1, status,
    });
    expect(createFileReworkStore({ path: storePath }).all()[0]?.status).toBe(status);
    await expect(restarted.run(reworkId)).rejects.toThrow('rework_not_runnable');
    if (status === 'awaiting_approval') {
      restarted.approve(reworkId, 'reviewer');
      expect(await restarted.run(reworkId)).toMatchObject({ status: 'passed', attempt: 2 });
    }
  });
});
