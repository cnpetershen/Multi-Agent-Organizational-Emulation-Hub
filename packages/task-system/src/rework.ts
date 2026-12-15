import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { CommandActor } from '@maoeh/permission-system';
import type { SimTime } from '@maoeh/shared-types';
import type { TaskService } from './task-service.js';

export const REWORK_FAILURE_CATEGORIES = ['assertion', 'timeout', 'environment', 'exception', 'unknown'] as const;
export type ReworkFailureCategory = (typeof REWORK_FAILURE_CATEGORIES)[number];
export const REWORK_RISK_LEVELS = ['low', 'high'] as const;
export type ReworkRisk = (typeof REWORK_RISK_LEVELS)[number];
export const REWORK_STATUSES = ['awaiting_approval', 'queued', 'executing', 'awaiting_reverification', 'passed', 'failed', 'exhausted', 'blocked'] as const;
export type ReworkStatus = (typeof REWORK_STATUSES)[number];

export interface FailureEvidence {
  readonly runId: string;
  readonly status: 'failed' | 'timed_out' | 'exception' | 'unavailable';
  readonly failedStep?: string | null;
  readonly errorCategory?: string | null;
  readonly location?: string | null;
}

export interface FailureAnalysis {
  readonly failureId: string;
  readonly taskId: string;
  readonly category: ReworkFailureCategory;
  readonly summary: string;
  readonly location: string | null;
  readonly risk: ReworkRisk;
  readonly suggestedChange: string;
  readonly evidence: FailureEvidence;
}

export interface ReworkExecution {
  readonly passed: boolean;
  readonly resultSummary: string;
  readonly failure?: FailureEvidence | null;
}

export interface ReworkRecord {
  readonly reworkId: string;
  readonly taskId: string;
  readonly reworkTaskId: string | null;
  readonly analysis: FailureAnalysis;
  readonly status: ReworkStatus;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly approval: {
    readonly status: 'pending' | 'approved' | 'rejected';
    readonly decidedBy: string | null;
    readonly reason: string | null;
  };
  readonly history: readonly { readonly at: string; readonly status: ReworkStatus; readonly detail: string }[];
}

export interface ReworkStore {
  all(): readonly ReworkRecord[];
  save(record: ReworkRecord): void;
}

export interface FileReworkStore extends ReworkStore {
  readonly path: string;
  readonly recovered: { readonly records: number; readonly skipped: number };
}

export function createInMemoryReworkStore(
  initial: readonly ReworkRecord[] = [],
): ReworkStore {
  const records = new Map(initial.map((record) => [record.reworkId, record]));
  return {
    all: () => Object.freeze([...records.values()]),
    save: (record) => {
      records.set(record.reworkId, record);
    },
  };
}

export function createFileReworkStore(options: { readonly path: string }): FileReworkStore {
  mkdirSync(dirname(options.path), { recursive: true });
  const records = new Map<string, ReworkRecord>();
  let skipped = 0;
  let needsSeparator = false;
  if (existsSync(options.path)) {
    const contents = readFileSync(options.path, 'utf8');
    needsSeparator = contents.length > 0 && !contents.endsWith('\n');
    for (const line of contents.split('\n')) {
      if (line.trim() === '') continue;
      try {
        const parsed = JSON.parse(line) as ReworkRecord;
        if (
          typeof parsed.reworkId !== 'string' ||
          typeof parsed.taskId !== 'string' ||
          !Array.isArray(parsed.history)
        ) {
          skipped += 1;
          continue;
        }
        records.set(parsed.reworkId, parsed);
      } catch {
        skipped += 1;
      }
    }
  }
  return {
    path: options.path,
    recovered: Object.freeze({ records: records.size, skipped }),
    all: () => Object.freeze([...records.values()]),
    save: (record) => {
      appendFileSync(options.path, `${needsSeparator ? '\n' : ''}${JSON.stringify(record)}\n`, 'utf8');
      needsSeparator = false;
      records.set(record.reworkId, record);
    },
  };
}

export interface ReworkTaskInput {
  readonly reworkId: string;
  readonly sourceTaskId: string;
  readonly title: string;
  readonly goal: string;
  readonly risk: ReworkRisk;
}

export interface ReworkCoordinatorOptions {
  readonly maxAttempts?: number;
  readonly createReworkTask?: (input: ReworkTaskInput) => string | null;
  readonly authorizeApproval?: (reviewerId: string, record: ReworkRecord) => boolean;
  readonly store?: ReworkStore;
  readonly execute: (record: ReworkRecord) => Promise<ReworkExecution>;
  readonly verify: (record: ReworkRecord, execution: ReworkExecution) => Promise<boolean>;
  readonly now?: () => string;
}

export interface TaskReworkCoordinatorOptions
  extends Omit<ReworkCoordinatorOptions, 'createReworkTask'> {
  readonly taskService: TaskService;
  readonly actor: CommandActor;
  readonly simTime: SimTime;
}

export interface ReworkCoordinator {
  analyze(taskId: string, evidence: FailureEvidence): FailureAnalysis;
  request(taskId: string, evidence: FailureEvidence): ReworkRecord;
  approve(reworkId: string, reviewerId: string, reason?: string): ReworkRecord;
  reject(reworkId: string, reviewerId: string, reason: string): ReworkRecord;
  run(reworkId: string): Promise<ReworkRecord>;
  get(reworkId: string): ReworkRecord | null;
}

function categoryOf(evidence: FailureEvidence): ReworkFailureCategory {
  if (evidence.status === 'timed_out' || evidence.errorCategory === 'wall_clock_timeout') return 'timeout';
  if (evidence.status === 'unavailable' || evidence.errorCategory === 'browser_unavailable') return 'environment';
  if (evidence.status === 'exception' || evidence.errorCategory === 'scenario_exception') return 'exception';
  // G1.3a acceptance results use `assertion`; older G1.4 callers used `scenario_assertion`.
  // Both are the same deterministic assertion-failure category, so the adapter must not
  // silently downgrade an acceptance assertion to `unknown`.
  if (
    evidence.status === 'failed' &&
    (evidence.errorCategory === 'scenario_assertion' || evidence.errorCategory === 'assertion')
  ) {
    return 'assertion';
  }
  return 'unknown';
}

function riskOf(category: ReworkFailureCategory, evidence: FailureEvidence): ReworkRisk {
  const location = `${evidence.failedStep ?? ''} ${evidence.location ?? ''}`.toLowerCase();
  return category === 'environment' ||
    /security|permission|approval|auth|network|database|migration|shell|script/.test(location)
    ? 'high'
    : 'low';
}

export function createReworkCoordinator(options: ReworkCoordinatorOptions): ReworkCoordinator {
  const requestedMax = options.maxAttempts ?? 2;
  const maxAttempts = Number.isFinite(requestedMax) ? Math.max(1, Math.min(5, Math.floor(requestedMax))) : 2;
  const now = options.now ?? (() => new Date().toISOString());
  const records = new Map((options.store?.all() ?? []).map((record) => [record.reworkId, record]));
  const recordsByRun = new Map<string, string>();
  const createInputs = new Map<string, ReworkTaskInput>();
  for (const record of records.values()) {
    recordsByRun.set(record.analysis.evidence.runId, record.reworkId);
    createInputs.set(record.reworkId, {
      reworkId: record.reworkId,
      sourceTaskId: record.taskId,
      title: `Rework ${record.taskId}`,
      goal: record.analysis.suggestedChange,
      risk: record.analysis.risk,
    });
  }

  const update = (
    record: ReworkRecord,
    status: ReworkStatus,
    detail: string,
    patch: Partial<ReworkRecord> = {},
  ): ReworkRecord => {
    const next = {
      ...record,
      ...patch,
      status,
      history: [...record.history, { at: now(), status, detail }],
    };
    options.store?.save(next);
    records.set(next.reworkId, next);
    return next;
  };

  const pendingApproval = { status: 'pending' as const, decidedBy: null, reason: null };
  for (const record of records.values()) {
    if (record.status !== 'executing' && record.status !== 'awaiting_reverification') continue;
    if (record.attempt >= record.maxAttempts) {
      update(record, 'exhausted', 'restart interrupted the final attempt');
    } else {
      update(record, 'awaiting_approval', 'restart interrupted the attempt; review required before retry', {
        approval: pendingApproval,
      });
    }
  }

  const analyze = (taskId: string, evidence: FailureEvidence): FailureAnalysis => {
    const category = categoryOf(evidence);
    const risk = riskOf(category, evidence);
    return {
      failureId: `failure-${randomUUID()}`,
      taskId,
      category,
      summary: evidence.failedStep
        ? `Acceptance failed at ${evidence.failedStep}`
        : `Acceptance ${evidence.status}`,
      location: evidence.location ?? evidence.failedStep ?? null,
      risk,
      suggestedChange: risk === 'high'
        ? 'Prepare a reviewed change plan and wait for a human decision'
        : 'Apply the smallest scoped correction and rerun the failed check',
      evidence,
    };
  };

  const request = (taskId: string, evidence: FailureEvidence): ReworkRecord => {
    const previous = recordsByRun.get(evidence.runId);
    if (previous !== undefined) {
      const existing = records.get(previous);
      if (existing !== undefined) return existing;
    }
    const analysis = analyze(taskId, evidence);
    const reworkId = `rework-${randomUUID()}`;
    const approvalStatus = analysis.risk === 'high' ? 'pending' : 'approved';
    const initial: ReworkRecord = {
      reworkId,
      taskId,
      reworkTaskId: null,
      analysis,
      status: approvalStatus === 'pending' ? 'awaiting_approval' : 'queued',
      attempt: 0,
      maxAttempts,
      approval: {
        status: approvalStatus,
        decidedBy: approvalStatus === 'approved' ? 'policy:low-risk' : null,
        reason: null,
      },
      history: [],
    };
    const reworkTaskId = analysis.risk === 'high' && approvalStatus === 'pending'
      ? null
      : (options.createReworkTask?.({
          reworkId,
          sourceTaskId: taskId,
          title: `Rework ${taskId}`,
          goal: analysis.suggestedChange,
          risk: analysis.risk,
        }) ?? null);
    const status = reworkTaskId === null && approvalStatus === 'approved' && options.createReworkTask !== undefined
      ? 'blocked' as const
      : initial.status;
    const approval = status === 'blocked'
      ? { ...initial.approval, reason: 'rework task creation failed' }
      : initial.approval;
    const detail = status === 'blocked'
      ? 'rework task could not be created'
      : status === 'queued'
        ? 'low-risk rework queued'
        : 'high-risk rework requires human approval';
    return update(
      { ...initial, reworkTaskId, status, approval },
      status,
      detail,
    );
  };

  const decide = (
    reworkId: string,
    reviewerId: string,
    approved: boolean,
    reason?: string,
  ): ReworkRecord => {
    const current = records.get(reworkId);
    if (current === undefined) throw new Error('rework_not_found');
    if (current.status !== 'awaiting_approval') throw new Error('approval_not_open');
    if (reviewerId.trim() === '') throw new Error('reviewer_required');
    if (options.authorizeApproval?.(reviewerId, current) !== true) {
      throw new Error('approval_forbidden');
    }
    if (!approved && !reason?.trim()) throw new Error('rejection_reason_required');
    const approval = {
      status: approved ? 'approved' as const : 'rejected' as const,
      decidedBy: reviewerId,
      reason: reason ?? null,
    };
    let next = current;
    if (approved && current.reworkTaskId === null) {
      const input = createInputs.get(reworkId);
      const created = input === undefined ? null : (options.createReworkTask?.(input) ?? null);
      if (created === null) {
        return update(
          current,
          'blocked',
          'rework task could not be created after approval',
          { approval: { ...approval, reason: 'rework task creation failed' } },
        );
      }
      next = { ...current, reworkTaskId: created };
    }
    return update(
      next,
      approved ? 'queued' : 'blocked',
      approved ? 'human approval granted' : 'human approval rejected',
      { approval },
    );
  };

  const run = async (reworkId: string): Promise<ReworkRecord> => {
    const current = records.get(reworkId);
    if (current === undefined) throw new Error('rework_not_found');
    if (current.status !== 'queued') throw new Error(`rework_not_runnable:${current.status}`);
    if (current.attempt >= current.maxAttempts) {
      return update(current, 'exhausted', 'retry limit reached before execution');
    }
    const executing = update(current, 'executing', 'rework execution started', {
      attempt: current.attempt + 1,
    });
    let execution: ReworkExecution;
    try {
      execution = await options.execute(executing);
    } catch {
      execution = {
        passed: false,
        resultSummary: 'rework executor raised an exception',
        failure: {
          runId: executing.reworkId,
          status: 'exception',
          errorCategory: 'scenario_exception',
          location: null,
        },
      };
    }
    if (!execution.passed) {
      if (executing.attempt >= executing.maxAttempts) {
        return update(executing, 'exhausted', 'rework failed and retry limit was reached');
      }
      const nextStatus = executing.analysis.risk === 'high' ? 'awaiting_approval' : 'queued';
      const approval = nextStatus === 'awaiting_approval'
        ? pendingApproval
        : executing.approval;
      return update(executing, nextStatus, `rework failed: ${execution.resultSummary}`, { approval });
    }
    const awaiting = update(
      executing,
      'awaiting_reverification',
      'rework execution passed; independent re-verification required',
    );
    let verified: boolean;
    try {
      verified = await options.verify(awaiting, execution);
    } catch {
      verified = false;
    }
    if (verified) return update(awaiting, 'passed', 'independent re-verification passed');
    if (awaiting.attempt >= awaiting.maxAttempts) {
      return update(awaiting, 'exhausted', 'independent re-verification failed');
    }
    if (awaiting.analysis.risk === 'high') {
      return update(awaiting, 'awaiting_approval', 'independent re-verification failed', { approval: pendingApproval });
    }
    return update(awaiting, 'queued', 'independent re-verification failed');
  };

  return {
    analyze,
    request: (taskId, evidence) => {
      const record = request(taskId, evidence);
      createInputs.set(record.reworkId, {
        reworkId: record.reworkId,
        sourceTaskId: taskId,
        title: `Rework ${taskId}`,
        goal: record.analysis.suggestedChange,
        risk: record.analysis.risk,
      });
      recordsByRun.set(evidence.runId, record.reworkId);
      return record;
    },
    approve: (id, reviewer, reason) => decide(id, reviewer, true, reason),
    reject: (id, reviewer, reason) => decide(id, reviewer, false, reason),
    run,
    get: (id) => records.get(id) ?? null,
  };
}

/**
 * Production adapter for the task system. Rework work enters through the same
 * dispatch gate as every other task, retaining the source task's position and
 * verification contract.
 */
export function createTaskReworkCoordinator(
  options: TaskReworkCoordinatorOptions,
): ReworkCoordinator {
  return createReworkCoordinator({
    ...options,
    createReworkTask: (input) => {
      const source = options.taskService.get(input.sourceTaskId);
      if (source === null || source.assignment.positionId === null) return null;
      const dispatched = options.taskService.dispatch({
        actor: options.actor,
        simTime: options.simTime,
        positionId: source.assignment.positionId,
        title: input.title,
        goal: input.goal,
        detail: `Rework for ${input.sourceTaskId}: ${input.goal}`,
        requiredSkills: source.requiredSkills,
        verification: source.verification,
        priority: source.priority,
        maxAttempts: source.maxAttempts,
      });
      return dispatched.ok ? dispatched.value.task.taskId : null;
    },
  });
}
