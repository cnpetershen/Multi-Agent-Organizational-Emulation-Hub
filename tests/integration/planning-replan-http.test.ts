import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApiServer } from '../../apps/api/src/composition';

/**
 * G2.2 · requirement change -> automatic replan draft -> confirmed new plan version -> new
 * execution -> old execution superseded -> restart/replay of the new execution.
 *
 * The test uses the real HTTP edge, kernel, workflow engine, task service and the deterministic
 * model (no model API call). The replan is deterministic: a newer confirmed requirement version
 * yields a fresh orchestration and a new plan draft that must still pass the human confirmation
 * gate before any new execution starts.
 */

type Json = Readonly<Record<string, unknown>>;

let dir = '';
let server: Awaited<ReturnType<typeof startApiServer>>;
let base = '';
let eventLogPath = '';
let planningDir = '';
let planId = '';
let requirementId = '';
let oldExecutionId = '';
let oldRequirementVersion = 0;
let newRequirementVersion = 0;
let oldPlanVersion = 0;
let newConfirmedVersion = 0;
let newExecutionId = '';

const GOAL =
  '为一家 20 人的设计咨询公司做团队周报生成器：员工每周填写项目进展，系统汇总成管理层周报，并保留历史记录。';

function view(value: unknown): Json {
  return (typeof value === 'object' && value !== null ? value : {}) as Json;
}
function rows(value: unknown): readonly Json[] {
  return Array.isArray(value) ? (value as readonly Json[]) : [];
}

async function boot(): Promise<void> {
  server = await startApiServer(0, {
    eventLogPath,
    planningDir,
    requirePlanConfirmation: true,
    tick: { activeIntervalMs: 60_000, idleIntervalMs: 60_000, pausedIntervalMs: 60_000 },
  });
  base = `http://127.0.0.1:${String(server.port)}/api`;
}

async function json(path: string, init?: RequestInit): Promise<{ status: number; body: Json }> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', connection: 'close', ...(init?.headers ?? {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : view(JSON.parse(text) as unknown) };
}
const post = (path: string, body: unknown) =>
  json(path, { method: 'POST', body: JSON.stringify(body) });
const put = (path: string, body: unknown) =>
  json(path, { method: 'PUT', body: JSON.stringify(body) });

async function tickOnce(): Promise<void> {
  const response = await fetch(`${base}/tick`, { method: 'POST' });
  expect(response.status).toBe(200);
  await new Promise((resolve) => setTimeout(resolve, 2));
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'maoeh-g22-replan-'));
  eventLogPath = join(dir, 'events.jsonl');
  planningDir = join(dir, 'planning');
  await boot();

  const analyzed = await post('/requirements/analyze', { goal: GOAL });
  requirementId = String(analyzed.body['requirementId']);
  const answers: Record<string, string> = {};
  for (const question of rows(analyzed.body['clarifications'])) {
    if (question['blocking'] === true) answers[String(question['id'])] = '按周报场景执行。';
  }
  const updated = await put(`/requirements/${encodeURIComponent(requirementId)}`, {
    baseVersion: 1,
    patch: {
      title: '设计咨询公司周报生成器',
      background: '20 人设计咨询公司；管理层每周汇总项目进展。',
      audience: ['管理层'],
      constraints: ['保留历史记录'],
      inScope: ['周报填写', '自动汇总', '历史查询'],
      outOfScope: ['绩效考核'],
      deliverables: ['可运行的周报生成器（前后端）', '验收报告'],
      acceptanceCriteria: ['员工可提交项目进展', '系统生成管理层周报'],
      requiredCapabilities: ['technical_design', 'implementation', 'testing'],
      answers,
    },
  });
  const confirmed = await post(`/requirements/${encodeURIComponent(requirementId)}/confirm`, {
    version: updated.body['version'],
    answers,
    acknowledgeInferred: true,
  });
  oldRequirementVersion = Number(confirmed.body['version']);
  const orchestration = await post('/orchestrations', {
    requirementId,
    version: oldRequirementVersion,
  });
  const plan = await post('/plans', { orchestrationId: orchestration.body['orchestrationId'] });
  planId = String(plan.body['planId']);
  const confirmedPlan = await post(`/plans/${encodeURIComponent(planId)}/confirm`, {
    baseVersion: plan.body['version'],
    note: 'initial execution plan',
  });
  oldPlanVersion = Number(confirmedPlan.body['version']);
  const started = await post(`/plans/${encodeURIComponent(planId)}/start`, {
    baseVersion: oldPlanVersion,
  });
  expect(started.status).toBe(200);
  oldExecutionId = String(started.body['executionId']);
  expect(started.body['status']).toBe('running');
}, 30_000);

afterAll(async () => {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('G2.2 requirement-driven replanning', () => {
  it('produces a new draft plan version from a newer confirmed requirement without starting it', async () => {
    const updated = await put(`/requirements/${encodeURIComponent(requirementId)}`, {
      baseVersion: oldRequirementVersion,
      patch: {
        title: '设计咨询公司周报生成器 v2',
        requiredCapabilities: [
          'product_requirement',
          'technical_design',
          'implementation',
          'testing',
        ],
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body['status']).toBe('draft');
    const confirmedRequirement = await post(
      `/requirements/${encodeURIComponent(requirementId)}/confirm`,
      {
        version: updated.body['version'],
        acknowledgeInferred: true,
      },
    );
    expect(confirmedRequirement.status).toBe(200);
    newRequirementVersion = Number(confirmedRequirement.body['version']);
    expect(newRequirementVersion).toBeGreaterThan(oldRequirementVersion);

    const replanned = await post(`/executions/${encodeURIComponent(oldExecutionId)}/replan`, {
      baseVersion: oldPlanVersion,
      requirementVersion: newRequirementVersion,
    });
    expect(replanned.status, JSON.stringify(replanned.body)).toBe(200);
    expect(replanned.body['previousPlanVersion']).toBe(oldPlanVersion);
    expect(replanned.body['previousRequirementVersion']).toBe(oldRequirementVersion);
    const plan = view(replanned.body['plan']);
    expect(plan['status']).toBe('draft');
    expect(plan['version']).toBe(oldPlanVersion + 1);
    expect(plan['requirementVersion']).toBe(newRequirementVersion);
    expect(rows(plan['nodes'])).toHaveLength(5);
    expect(rows(plan['nodes']).map((node) => node['capability'])).toContain('product_requirement');
    expect(view(replanned.body['orchestration'])['status']).toBe('ready');

    // The new plan is a draft awaiting human confirmation, so the old execution still runs.
    const oldBeforeConfirm = await json(`/executions/${encodeURIComponent(oldExecutionId)}`);
    expect(oldBeforeConfirm.body['status']).toBe('running');

    const confirmedPlan = await post(`/plans/${encodeURIComponent(planId)}/confirm`, {
      baseVersion: plan['version'],
      note: 'confirmed after requirement v2',
    });
    expect(confirmedPlan.status).toBe(200);
    expect(confirmedPlan.body['status']).toBe('confirmed');
    newConfirmedVersion = Number(confirmedPlan.body['version']);
    expect(newConfirmedVersion).toBe(Number(plan['version']) + 1);
    expect(confirmedPlan.body['requirementVersion']).toBe(newRequirementVersion);
  });

  it('starts the new execution version and supersedes the active old execution', async () => {
    const restarted = await post(`/plans/${encodeURIComponent(planId)}/start`, {
      baseVersion: newConfirmedVersion,
    });
    expect(restarted.status, JSON.stringify(restarted.body)).toBe(200);
    newExecutionId = String(restarted.body['executionId']);
    expect(newExecutionId).not.toBe(oldExecutionId);
    expect(restarted.body['planVersion']).toBe(newConfirmedVersion);
    expect(restarted.body['requirementVersion']).toBe(newRequirementVersion);
    expect(restarted.body['status']).toBe('running');

    const old = await json(`/executions/${encodeURIComponent(oldExecutionId)}`);
    expect(old.body['status']).toBe('cancelled');
    expect(old.body['supersededBy']).toBe(newExecutionId);
    const oldTasks = rows(old.body['tasks']);
    expect(oldTasks.every((task) => task['status'] === 'cancelled')).toBe(true);

    const workflows = await json('/workflows');
    const oldWorkflow = rows(workflows.body).find(
      (entry) => entry['instanceId'] === old.body['workflowInstanceId'],
    );
    expect(oldWorkflow?.['status']).toBe('aborted');

    const history = await json('/theater/history?limit=500');
    const types = rows(history.body['events']).map((event) => String(event['type']));
    expect(types).toEqual(
      expect.arrayContaining(['Task.Cancelled', 'Workflow.InstanceAborted', 'Workflow.InstanceStarted']),
    );
  });

  it('refuses a stale baseVersion, a non-newer requirement, and an unconfirmed requirement', async () => {
    const before = await json(`/plans/${encodeURIComponent(planId)}`);
    const beforeCount = rows(before.body['versions']).length;

    const stale = await post(`/executions/${encodeURIComponent(newExecutionId)}/replan`, {
      baseVersion: oldPlanVersion,
    });
    expect(stale.status).toBe(409);
    expect(String(stale.body['error'])).toBe('version_conflict');

    const notNewer = await post(`/executions/${encodeURIComponent(newExecutionId)}/replan`, {
      baseVersion: newConfirmedVersion,
      requirementVersion: newRequirementVersion,
    });
    expect(notNewer.status).toBe(400);
    expect(String(notNewer.body['error'])).toBe('invalid_input');

    const draftRequirement = await put(`/requirements/${encodeURIComponent(requirementId)}`, {
      baseVersion: newRequirementVersion,
      patch: { title: '尚未确认的需求变更' },
    });
    expect(draftRequirement.status).toBe(200);
    const unconfirmed = await post(`/executions/${encodeURIComponent(newExecutionId)}/replan`, {
      baseVersion: newConfirmedVersion,
      requirementVersion: draftRequirement.body['version'],
    });
    expect(unconfirmed.status).toBe(409);
    expect(String(unconfirmed.body['error'])).toBe('not_confirmed');

    const after = await json(`/plans/${encodeURIComponent(planId)}`);
    expect(rows(after.body['versions'])).toHaveLength(beforeCount);
    expect(after.body['currentVersion']).toBe(newConfirmedVersion);
  });

  it('restart replays the new plan version and keeps the superseded history', async () => {
    await server.close();
    await boot();

    const restored = await json(`/executions/${encodeURIComponent(newExecutionId)}`);
    expect(restored.status).toBe(200);
    expect(restored.body['executionId']).toBe(newExecutionId);
    expect(restored.body['planVersion']).toBe(newConfirmedVersion);
    expect(restored.body['requirementVersion']).toBe(newRequirementVersion);
    expect(restored.body['status']).toBe('running');
    const tasks = rows(restored.body['tasks']);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.['planNodeId']).toBe('node-1');
    expect(tasks[0]?.['title']).toBe('Product Requirement');

    const workflows = await json('/workflows');
    const newWorkflow = rows(workflows.body).find(
      (entry) => entry['instanceId'] === restored.body['workflowInstanceId'],
    );
    expect(newWorkflow).toBeDefined();
    expect(rows(newWorkflow?.['steps'])).toHaveLength(5);
    expect(rows(newWorkflow?.['steps']).map((step) => step['name'])).toEqual([
      'Product Requirement',
      'Technical Design',
      'Implementation',
      'Testing',
      '人类审批',
    ]);

    const old = await json(`/executions/${encodeURIComponent(oldExecutionId)}`);
    expect(old.body['status']).toBe('cancelled');
    expect(old.body['supersededBy']).toBe(newExecutionId);

    // The replayed execution can still advance: its recovered definition and first task are real.
    let moved = false;
    for (let index = 0; index < 120; index += 1) {
      await tickOnce();
      const current = await json(`/executions/${encodeURIComponent(newExecutionId)}`);
      if (rows(current.body['tasks']).length > 1) {
        moved = true;
        break;
      }
    }
    expect(moved).toBe(true);
  }, 30_000);
});
