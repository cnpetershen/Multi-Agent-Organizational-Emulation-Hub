import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { PermissionPolicy } from '@maoeh/permission-system';
import {
  createFileReworkStore,
  createTaskReworkCoordinator,
  type ReworkCoordinator,
} from '@maoeh/task-system';
import {
  AcceptanceRunResultSchema,
  acceptanceFailureEvidence,
  type AcceptanceRunResult,
} from '../../apps/api/src/acceptance-contract';
import {
  createWorkflowFixture,
  must,
  sim,
  workflowTestPolicy,
  type WorkflowFixture,
} from '../helpers/workflow-fixtures';

/**
 * N4 · failure → rework deterministic acceptance.
 *
 * This is the G1.3a/G1.4 *library* chain with a real TaskService, real task dispatch,
 * real event-emitting fixture and a file-backed rework store. It does not start a browser,
 * does not invoke the G1.3 executor, and does not pretend that the rework coordinator is a
 * production HTTP route. G1.4 has no production HTTP/UI caller at this baseline; this file
 * proves the hand-off from real acceptance failure evidence to a real rework task and back
 * across a restart.
 */

const DIGEST = 'a'.repeat(64);

const dispatchPolicy: PermissionPolicy = {
  grants: [
    ...workflowTestPolicy.grants,
    {
      subject: { kind: 'any' },
      action: 'DispatchWork',
      resource: 'position:*',
      minAuthority: { domain: 'org', level: 2 },
    },
  ],
  denies: [],
};

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'maoeh-n4-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function failedCheck(checkId: string, errorCategory = 'assertion') {
  const open = {
    actionIndex: 0,
    action: { kind: 'open' as const, path: 'index.html' },
    status: 'passed' as const,
    expected: 'the page opens',
    actual: 'ok',
    durationMs: 1,
    errorCategory: null,
  };
  return {
    checkId,
    description: 'The delivered flow meets its acceptance check',
    status: 'failed' as const,
    errorCategory,
    actions: [
      open,
      {
        actionIndex: 1,
        action: { kind: 'expectText' as const, text: 'Done' },
        status: 'failed' as const,
        expected: 'Done',
        actual: 'still broken',
        durationMs: 1,
        errorCategory,
      },
    ],
    evidence: [],
    startedAt: '2026-12-15T00:00:00.000Z',
    endedAt: '2026-12-15T00:00:01.000Z',
    durationMs: 1,
  };
}

function unavailableCheck(checkId: string) {
  return {
    checkId,
    description: 'The delivered flow meets its acceptance check',
    status: 'unavailable' as const,
    errorCategory: 'browser_unavailable' as const,
    actions: [],
    evidence: [],
    startedAt: '2026-12-15T00:00:00.000Z',
    endedAt: '2026-12-15T00:00:01.000Z',
    durationMs: 1,
  };
}

function runResult(runId: string, checks: readonly Record<string, unknown>[]): AcceptanceRunResult {
  return AcceptanceRunResultSchema.parse({
    schemaVersion: 1,
    runId,
    companyId: 'future-ai-lab',
    requirementId: 'req-1',
    requirementVersion: 2,
    planId: 'plan-1',
    planVersion: 3,
    workflowInstanceId: null,
    taskId: 'task-source',
    deliveryDigest: DIGEST,
    executorVersion: 'n4-acceptance/0',
    startedAt: '2026-12-15T00:00:00.000Z',
    endedAt: '2026-12-15T00:00:02.000Z',
    durationMs: 2000,
    checks,
  });
}

function failureEvidenceOf(result: AcceptanceRunResult) {
  const evidence = acceptanceFailureEvidence(result);
  if (evidence === null) throw new Error('expected acceptance failure evidence');
  return evidence;
}

function sourceTask(fixture: WorkflowFixture, title = 'Implement checkout'): string {
  const dispatched = must(
    fixture.tasks.dispatch({
      actor: fixture.ceoActor,
      simTime: sim(1),
      positionId: 'engineer',
      title,
      goal: `Deliver ${title}`,
      requiredSkills: ['backend'],
      verification: { kind: 'deterministic', requiredOutputKeys: ['result'] },
      maxAttempts: 2,
    }),
    'source dispatch',
  );
  return dispatched.task.taskId;
}

function storePathFor(dir: string): string {
  return join(dir, 'rework.jsonl');
}

function taskCount(fixture: WorkflowFixture): number {
  return fixture.tasks.all().length;
}

describe('N4 failure → rework deterministic acceptance', () => {
  it('turns a real low-risk acceptance failure into a real rework task, verifies it independently, and survives restart without duplicates', async () => {
    const fixture = createWorkflowFixture({ policy: dispatchPolicy });
    const sourceId = sourceTask(fixture);
    const before = taskCount(fixture);
    const evidence = failureEvidenceOf(runResult('run-low', [failedCheck('checkout flow')]));
    expect(evidence).toMatchObject({ status: 'failed', failedStep: 'checkout flow' });

    const storePath = storePathFor(tempDir());
    let verifyStatus = '';
    let verifyExecutionPassed: boolean | null = null;
    const coordinator = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(2),
      store: createFileReworkStore({ path: storePath }),
      maxAttempts: 2,
      execute: async () => ({ passed: true, resultSummary: 'checkout fixed' }),
      verify: async (record, execution) => {
        verifyStatus = record.status;
        verifyExecutionPassed = execution.passed;
        return true;
      },
    });

    const record = coordinator.request(sourceId, evidence);
    expect(record.status).toBe('queued');
    expect(record.analysis).toMatchObject({ category: 'assertion', risk: 'low' });
    expect(record.reworkTaskId).toBeTruthy();
    expect(taskCount(fixture)).toBe(before + 1);

    const rework = fixture.tasks.get(record.reworkTaskId ?? '');
    expect(rework?.assignment.positionId).toBe('engineer');
    expect(rework?.verification).toEqual(
      fixture.tasks.get(sourceId)?.verification,
    );
    expect(rework?.requiredSkills).toEqual(fixture.tasks.get(sourceId)?.requiredSkills);
    expect(rework?.maxAttempts).toBe(2);

    const passed = await coordinator.run(record.reworkId);
    expect(passed).toMatchObject({ status: 'passed', attempt: 1 });
    expect(verifyStatus).toBe('awaiting_reverification');
    expect(verifyExecutionPassed).toBe(true);
    expect(taskCount(fixture)).toBe(before + 1);

    // New process: file store reloads the record, the same run is idempotent, and the task is
    // neither re-created nor re-run/reset. The restart coordinator has no executable steps.
    const restarted = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(3),
      store: createFileReworkStore({ path: storePath }),
      execute: async () => {
        throw new Error('must not execute after pass');
      },
      verify: async () => {
        throw new Error('must not verify after pass');
      },
    });
    const recovered = restarted.request(sourceId, evidence);
    expect(recovered.reworkId).toBe(record.reworkId);
    expect(recovered.reworkTaskId).toBe(record.reworkTaskId);
    expect(recovered.status).toBe('passed');
    expect(taskCount(fixture)).toBe(before + 1);
    await expect(restarted.run(record.reworkId)).rejects.toThrow('rework_not_runnable');
  });

  it('requires an authorized human approval for high-risk unavailable evidence, keeps the pending record across restart, and creates exactly one task', async () => {
    const fixture = createWorkflowFixture({ policy: dispatchPolicy });
    const sourceId = sourceTask(fixture, 'Run security check');
    const before = taskCount(fixture);
    const evidence = failureEvidenceOf(
      runResult('run-high', [unavailableCheck('security browser check')]),
    );
    expect(evidence).toMatchObject({
      status: 'unavailable',
      failedStep: 'security browser check',
      errorCategory: 'browser_unavailable',
    });

    const storePath = storePathFor(tempDir());
    const first = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(2),
      store: createFileReworkStore({ path: storePath }),
      authorizeApproval: (reviewerId) => reviewerId === 'ceo-alex',
      execute: async () => ({ passed: true, resultSummary: 'security boundary restored' }),
      verify: async () => true,
    });
    const pending = first.request(sourceId, evidence);
    expect(pending).toMatchObject({
      status: 'awaiting_approval',
      reworkTaskId: null,
      analysis: { category: 'environment', risk: 'high' },
    });
    expect(taskCount(fixture)).toBe(before);
    expect(first.request(sourceId, evidence).reworkId).toBe(pending.reworkId);

    // Restart while the high-risk work is still awaiting approval: the record and the absence
    // of a rework task must survive, and an unauthorized reviewer must stay refused.
    const recovered = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(3),
      store: createFileReworkStore({ path: storePath }),
      authorizeApproval: (reviewerId) => reviewerId === 'ceo-alex',
      execute: async () => ({ passed: true, resultSummary: 'security boundary restored' }),
      verify: async () => true,
    });
    expect(recovered.request(sourceId, evidence)).toMatchObject({
      reworkId: pending.reworkId,
      status: 'awaiting_approval',
      reworkTaskId: null,
    });
    expect(() => recovered.approve(pending.reworkId, 'engineer-mike', 'attempt')).toThrow(
      'approval_forbidden',
    );
    expect(taskCount(fixture)).toBe(before);

    const approved = recovered.approve(pending.reworkId, 'ceo-alex', 'manual review completed');
    expect(approved).toMatchObject({ status: 'queued', approval: { status: 'approved', decidedBy: 'ceo-alex' } });
    expect(approved.reworkTaskId).toBeTruthy();
    expect(taskCount(fixture)).toBe(before + 1);
    expect(() => recovered.approve(pending.reworkId, 'ceo-alex', 'duplicate')).toThrow(
      'approval_not_open',
    );

    const passed = await recovered.run(pending.reworkId);
    expect(passed).toMatchObject({ status: 'passed', attempt: 1 });
    expect(taskCount(fixture)).toBe(before + 1);

    const afterRestart = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(4),
      store: createFileReworkStore({ path: storePath }),
      execute: async () => {
        throw new Error('must not execute after pass');
      },
      verify: async () => true,
    });
    expect(afterRestart.get(pending.reworkId)).toMatchObject({
      status: 'passed',
      reworkTaskId: approved.reworkTaskId,
    });
    expect(taskCount(fixture)).toBe(before + 1);
  });

  it('refuses unauthorized/blank reviewers and a rejected high-risk rework without creating any task', () => {
    const fixture = createWorkflowFixture({ policy: dispatchPolicy });
    const sourceId = sourceTask(fixture, 'Review release security');
    const before = taskCount(fixture);
    const evidence = failureEvidenceOf(
      runResult('run-reject', [unavailableCheck('security check')]),
    );
    const coordinator: ReworkCoordinator = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(2),
      store: createFileReworkStore({ path: storePathFor(tempDir()) }),
      authorizeApproval: (reviewerId) => reviewerId === 'ceo-alex',
      execute: async () => ({ passed: true, resultSummary: 'must not run' }),
      verify: async () => true,
    });
    const pending = coordinator.request(sourceId, evidence);
    expect(pending.status).toBe('awaiting_approval');
    expect(() => coordinator.approve(pending.reworkId, 'engineer-mike', 'attempt')).toThrow(
      'approval_forbidden',
    );
    expect(() => coordinator.approve(pending.reworkId, '   ', 'attempt')).toThrow('reviewer_required');
    expect(() => coordinator.reject(pending.reworkId, 'ceo-alex', '')).toThrow(
      'rejection_reason_required',
    );
    expect(taskCount(fixture)).toBe(before);

    const rejected = coordinator.reject(pending.reworkId, 'ceo-alex', 'security evidence is not acceptable');
    expect(rejected).toMatchObject({
      status: 'blocked',
      reworkTaskId: null,
      approval: { status: 'rejected', decidedBy: 'ceo-alex' },
    });
    expect(taskCount(fixture)).toBe(before);
    expect(() => coordinator.approve(pending.reworkId, 'ceo-alex', 'late approval')).toThrow(
      'approval_not_open',
    );
  });

  it('blocks low-risk rework when the actor is not allowed to dispatch the task', async () => {
    const fixture = createWorkflowFixture({ policy: dispatchPolicy });
    const sourceId = sourceTask(fixture);
    const before = taskCount(fixture);
    const coordinator = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      // The engineer seat cannot DispatchWork under dispatchPolicy; the source task was created
      // by the CEO, so the only refusal under test is the rework task-creation authority gate.
      actor: fixture.engineerActor,
      simTime: sim(2),
      store: createFileReworkStore({ path: storePathFor(tempDir()) }),
      execute: async () => ({ passed: true, resultSummary: 'must not run' }),
      verify: async () => true,
    });
    const record = coordinator.request(
      sourceId,
      failureEvidenceOf(runResult('run-unauthorized', [failedCheck('checkout flow')])),
    );
    expect(record).toMatchObject({
      status: 'blocked',
      reworkTaskId: null,
      approval: { reason: 'rework task creation failed' },
    });
    expect(taskCount(fixture)).toBe(before);
    await expect(coordinator.run(record.reworkId)).rejects.toThrow('rework_not_runnable');
  });

  it('allows only one of two concurrent runs and keeps the retry cap and duplicate runs bounded', async () => {
    const fixture = createWorkflowFixture({ policy: dispatchPolicy });
    const sourceId = sourceTask(fixture, 'Fix concurrent delivery');
    const before = taskCount(fixture);
    let executions = 0;
    const concurrent = createTaskReworkCoordinator({
      taskService: fixture.tasks,
      actor: fixture.ceoActor,
      simTime: sim(2),
      store: createFileReworkStore({ path: storePathFor(tempDir()) }),
      execute: async () => {
        executions += 1;
        await Promise.resolve();
        return { passed: true, resultSummary: 'fixed' };
      },
      verify: async () => true,
    });
    const record = concurrent.request(
      sourceId,
      failureEvidenceOf(runResult('run-concurrent', [failedCheck('checkout flow')])),
    );
    const outcomes = await Promise.allSettled([
      concurrent.run(record.reworkId),
      concurrent.run(record.reworkId),
    ]);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(['fulfilled', 'rejected']);
    const fulfilled = outcomes.find((outcome) => outcome.status === 'fulfilled');
    if (fulfilled?.status !== 'fulfilled') throw new Error('expected one fulfilled run');
    expect(fulfilled.value.status).toBe('passed');
    const rejected = outcomes.find((outcome) => outcome.status === 'rejected');
    if (rejected?.status === 'rejected') {
      expect(String(rejected.reason)).toContain('rework_not_runnable');
    }
    expect(executions).toBe(1);
    expect(taskCount(fixture)).toBe(before + 1);

    // A failing rework (even after a successful execute) exhausts at the cap; no third attempt.
    const retryFixture = createWorkflowFixture({ policy: dispatchPolicy });
    const retrySource = sourceTask(retryFixture, 'Fix checkout retry');
    const retryBefore = taskCount(retryFixture);
    let retryExecutions = 0;
    const capped = createTaskReworkCoordinator({
      taskService: retryFixture.tasks,
      actor: retryFixture.ceoActor,
      simTime: sim(2),
      store: createFileReworkStore({ path: storePathFor(tempDir()) }),
      maxAttempts: 2,
      execute: async () => {
        retryExecutions += 1;
        return { passed: true, resultSummary: 'looks fixed but verification will fail' };
      },
      verify: async () => false,
    });
    let cappedRecord = capped.request(
      retrySource,
      failureEvidenceOf(runResult('run-cap', [failedCheck('checkout flow')])),
    );
    cappedRecord = await capped.run(cappedRecord.reworkId);
    expect(cappedRecord.status).toBe('queued');
    cappedRecord = await capped.run(cappedRecord.reworkId);
    expect(cappedRecord).toMatchObject({ status: 'exhausted', attempt: 2 });
    await expect(capped.run(cappedRecord.reworkId)).rejects.toThrow('rework_not_runnable');
    expect(retryExecutions).toBe(2);
    expect(taskCount(retryFixture)).toBe(retryBefore + 1);
  });
});
