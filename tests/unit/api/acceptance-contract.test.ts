import { describe, expect, it } from 'vitest';
import { createReworkCoordinator } from '@maoeh/task-system';
import {
  AcceptanceRunResultSchema,
  DeclarativeBrowserActionsSchema,
  acceptanceFailureEvidence,
  summarizeAcceptanceResult,
} from '../../../apps/api/src/acceptance-contract';

const digest = 'a'.repeat(64);

function passedAction(index: number, action: Record<string, unknown>) {
  return {
    actionIndex: index,
    action,
    status: 'passed',
    expected: 'the action succeeds',
    actual: 'ok',
    durationMs: 5,
    errorCategory: null,
  };
}

function passedCheck(checkId = 'check-1') {
  return {
    checkId,
    description: 'Reject duplicate registration',
    status: 'passed',
    errorCategory: null,
    actions: [
      passedAction(0, { kind: 'open', path: 'index.html' }),
      passedAction(1, { kind: 'fill', label: 'Name', value: 'Ada' }),
      passedAction(2, { kind: 'click', label: 'Register' }),
      passedAction(3, { kind: 'expectText', text: 'Registered' }),
    ],
    evidence: [
      {
        evidenceId: 'ev-1',
        kind: 'screenshot',
        ref: 'evidence/check-1.png',
        sha256: digest,
        bytes: 1024,
      },
    ],
    startedAt: '2026-12-14T00:00:00.000Z',
    endedAt: '2026-12-14T00:00:01.000Z',
    durationMs: 1000,
  };
}

function failedCheck(checkId = 'check-1', errorCategory = 'assertion') {
  return {
    ...passedCheck(checkId),
    status: 'failed',
    errorCategory,
    actions: [
      passedAction(0, { kind: 'open', path: 'index.html' }),
      {
        actionIndex: 1,
        action: { kind: 'expectText', text: 'Registered' },
        status: 'failed',
        expected: 'Registered',
        actual: 'Duplicate error shown',
        durationMs: 5,
        errorCategory,
      },
    ],
  };
}

function runResult(checks: readonly Record<string, unknown>[], overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    runId: 'run-1',
    companyId: 'future-ai-lab',
    requirementId: 'req-1',
    requirementVersion: 2,
    planId: 'plan-1',
    planVersion: 3,
    workflowInstanceId: 'instance-1',
    taskId: 'task-1',
    deliveryDigest: digest,
    executorVersion: 'acceptance-executor/0',
    startedAt: '2026-12-14T00:00:00.000Z',
    endedAt: '2026-12-14T00:00:02.000Z',
    durationMs: 2000,
    checks,
    ...overrides,
  };
}

describe('G1.3a declarative acceptance contract', () => {
  it('accepts a small reviewed action vocabulary and rejects executable or escaping input', () => {
    const valid = DeclarativeBrowserActionsSchema.safeParse([
      { kind: 'open', path: 'index.html' },
      { kind: 'fill', label: 'Name', value: 'Ada' },
      { kind: 'click', label: 'Register' },
      { kind: 'expectVisible', label: 'Welcome' },
      { kind: 'expectText', text: 'Registered' },
    ]);
    expect(valid.success).toBe(true);
    expect(
      DeclarativeBrowserActionsSchema.safeParse([{ kind: 'open', path: '../secret.html' }]).success,
    ).toBe(false);
    expect(
      DeclarativeBrowserActionsSchema.safeParse([{ kind: 'open', path: 'C:\\secret.html' }]).success,
    ).toBe(false);
    expect(
      DeclarativeBrowserActionsSchema.safeParse([
        { kind: 'open', path: 'index.html' },
        { kind: 'script', code: 'window.location=...' },
      ]).success,
    ).toBe(false);
    expect(
      DeclarativeBrowserActionsSchema.safeParse([{ kind: 'expectText', text: 'no open first' }]).success,
    ).toBe(false);
  });

  it('derives failure precedence and never lets not_run or partial checks become passed', () => {
    const passed = AcceptanceRunResultSchema.parse(runResult([passedCheck()]));
    expect(summarizeAcceptanceResult(passed).overall).toBe('passed');

    const notRun = AcceptanceRunResultSchema.parse(
      runResult([
        {
          ...passedCheck(),
          status: 'not_run',
          actions: [],
          evidence: [],
        },
      ]),
    );
    expect(summarizeAcceptanceResult(notRun)).toMatchObject({
      overall: 'not_run',
      counts: { passed: 0, failed: 0, timed_out: 0, unavailable: 0, not_run: 1 },
    });
    expect(acceptanceFailureEvidence(notRun)).toBeNull();

    const failedAndUnavailable = AcceptanceRunResultSchema.parse(
      runResult([
        failedCheck('check-1'),
        {
          ...passedCheck('check-2'),
          status: 'unavailable',
          errorCategory: 'browser_unavailable',
          actions: [],
          evidence: [],
        },
      ]),
    );
    expect(summarizeAcceptanceResult(failedAndUnavailable)).toMatchObject({
      overall: 'failed',
      counts: { passed: 0, failed: 1, unavailable: 1 },
      nonPassingCheckIds: ['check-1', 'check-2'],
    });
  });

  it('refuses a passed check with failed actions, a wrong timeout category, and unsafe evidence paths', () => {
    const failedAction = {
      ...passedAction(0, { kind: 'expectText', text: 'Registered' }),
      status: 'failed',
      errorCategory: 'assertion',
    };
    expect(
      AcceptanceRunResultSchema.safeParse(
        runResult([{ ...passedCheck(), actions: [failedAction] }]),
      ).success,
    ).toBe(false);
    expect(
      AcceptanceRunResultSchema.safeParse(
        runResult([
          {
            ...passedCheck(),
            status: 'timed_out',
            errorCategory: 'assertion',
            actions: [],
          },
        ]),
      ).success,
    ).toBe(false);
    expect(
      AcceptanceRunResultSchema.safeParse(
        runResult([
          {
            ...passedCheck(),
            evidence: [
              {
                evidenceId: 'ev-1',
                kind: 'screenshot',
                ref: '../outside.png',
                sha256: null,
                bytes: 1,
              },
            ],
          },
        ]),
      ).success,
    ).toBe(false);
  });

  it('maps timeout, unavailable and exception evidence, and never invents failure from a pass', () => {
    const timedOut = AcceptanceRunResultSchema.parse(
      runResult([
        {
          ...passedCheck('timeout check'),
          status: 'timed_out',
          errorCategory: 'wall_clock_timeout',
          actions: [],
          evidence: [],
        },
      ]),
    );
    const timedEvidence = acceptanceFailureEvidence(timedOut);
    expect(timedEvidence).toMatchObject({
      runId: 'run-1',
      status: 'timed_out',
      failedStep: 'timeout check',
      errorCategory: 'wall_clock_timeout',
    });
    const timeoutTask: string[] = [];
    const timedCoordinator = createReworkCoordinator({
      createReworkTask: () => {
        timeoutTask.push('created');
        return 'task-rework-timeout';
      },
      execute: async () => ({ passed: true, resultSummary: 'fixed' }),
      verify: async () => true,
    });
    const timedRecord = timedCoordinator.request('task-1', timedEvidence!);
    expect(timedRecord.analysis).toMatchObject({ category: 'timeout', risk: 'low' });
    expect(timedRecord.status).toBe('queued');
    expect(timeoutTask).toHaveLength(1);

    const unavailable = AcceptanceRunResultSchema.parse(
      runResult([
        {
          ...passedCheck('security browser check'),
          status: 'unavailable',
          errorCategory: 'browser_unavailable',
          actions: [],
          evidence: [],
        },
      ]),
    );
    const unavailableEvidence = acceptanceFailureEvidence(unavailable);
    expect(unavailableEvidence).toMatchObject({
      status: 'unavailable',
      failedStep: 'security browser check',
      errorCategory: 'browser_unavailable',
    });
    const highRiskTasks: string[] = [];
    const highRiskCoordinator = createReworkCoordinator({
      authorizeApproval: () => true,
      createReworkTask: () => {
        highRiskTasks.push('created');
        return 'task-rework-high';
      },
      execute: async () => ({ passed: true, resultSummary: 'fixed' }),
      verify: async () => true,
    });
    const highRiskRecord = highRiskCoordinator.request('task-1', unavailableEvidence!);
    expect(highRiskRecord.analysis).toMatchObject({ category: 'environment', risk: 'high' });
    expect(highRiskRecord.status).toBe('awaiting_approval');
    expect(highRiskRecord.reworkTaskId).toBeNull();
    expect(highRiskTasks).toHaveLength(0);

    const exception = AcceptanceRunResultSchema.parse(
      runResult([failedCheck('checkout flow', 'scenario_exception')]),
    );
    const exceptionEvidence = acceptanceFailureEvidence(exception);
    expect(exceptionEvidence).toMatchObject({ status: 'exception', errorCategory: 'scenario_exception' });
    const exceptionCoordinator = createReworkCoordinator({
      createReworkTask: () => 'task-rework-exception',
      execute: async () => ({ passed: true, resultSummary: 'fixed' }),
      verify: async () => true,
    });
    const exceptionRecord = exceptionCoordinator.request('task-1', exceptionEvidence!);
    expect(exceptionRecord.analysis).toMatchObject({ category: 'exception', risk: 'low' });
    expect(exceptionRecord.status).toBe('queued');

    const passed = AcceptanceRunResultSchema.parse(runResult([passedCheck('all green')]));
    expect(acceptanceFailureEvidence(passed)).toBeNull();

    const failedAndUnavailable = AcceptanceRunResultSchema.parse(
      runResult([
        failedCheck('failed check', 'assertion'),
        {
          ...passedCheck('unavailable check'),
          status: 'unavailable',
          errorCategory: 'browser_unavailable',
          actions: [],
          evidence: [],
        },
      ]),
    );
    expect(acceptanceFailureEvidence(failedAndUnavailable)).toMatchObject({
      status: 'failed',
      failedStep: 'failed check',
    });
  });

  it('maps real failure evidence into the existing G1.4 rework coordinator without inventing a pass', async () => {
    const failed = AcceptanceRunResultSchema.parse(
      runResult([failedCheck('security browser check', 'security_violation')]),
    );
    const evidence = acceptanceFailureEvidence(failed);
    expect(evidence).toEqual({
      runId: 'run-1',
      status: 'failed',
      failedStep: 'security browser check',
      errorCategory: 'security_violation',
      location: 'security browser check:security_violation',
    });
    const approvals: string[] = [];
    const coordinator = createReworkCoordinator({
      authorizeApproval: (reviewer) => {
        approvals.push(reviewer);
        return reviewer === 'ceo-alex';
      },
      createReworkTask: () => 'task-rework-1',
      execute: async () => ({ passed: true, resultSummary: 'fixed' }),
      verify: async () => true,
    });
    const record = coordinator.request('task-1', evidence);
    expect(record.status).toBe('awaiting_approval');
    expect(record.analysis.risk).toBe('high');
    expect(record.analysis.category).toBe('unknown');
    expect(approvals).toEqual([]);
  });
});
