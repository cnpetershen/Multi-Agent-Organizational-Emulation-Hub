import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApiServer } from '../../apps/api/src/composition';

/**
 * N1 / M3.9 · seven-stage mainline acceptance on a persistent event log.
 *
 * This extends the existing M3.9 full-chain fixture rather than introducing a second harness.
 * The fixture drives the real requirement → orchestration → editable plan → execution → approval
 * → promotion → local publication APIs with mock agent turns. It verifies that all seven
 * Theater stages are backed by real events, that the publication traces back through the chain,
 * and that the same state survives an API restart on the same event log and planning store.
 */

type Json = Readonly<Record<string, unknown>>;
let server: Awaited<ReturnType<typeof startApiServer>>;
let base = '';
let planningDir = '';
let eventLogPath = '';

function view(value: unknown): Json {
  return (typeof value === 'object' && value !== null ? value : {}) as Json;
}
function rows(value: unknown): readonly Json[] {
  return Array.isArray(value) ? (value as readonly Json[]) : [];
}
async function json(path: string, init?: RequestInit): Promise<{ status: number; body: Json }> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', connection: 'close', ...(init?.headers ?? {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text === '' ? {} : view(JSON.parse(text) as unknown) };
}
const post = (path: string, body: unknown) => json(path, { method: 'POST', body: JSON.stringify(body) });
const put = (path: string, body: unknown) => json(path, { method: 'PUT', body: JSON.stringify(body) });

async function tick(): Promise<void> {
  const response = await fetch(`${base}/tick`, { method: 'POST' });
  expect(response.status).toBe(200);
  await new Promise((resolve) => setTimeout(resolve, 2));
}

const GOAL = 'Build a team weekly-report generator for a 20-person design consultancy: employees submit weekly project progress, the system aggregates a management report, and history is retained.';

/**
 * `startApiServer(0)` lets Windows pick from the dynamic range (1024–59999), which can include a
 * port that WHATWG fetch rejects as "bad port" (e.g. 6000/10080). Probe the chosen port before
 * handing it to the test; a rejected port is closed and re-drawn. This is test-harness hardening
 * only — no product endpoint or model call is involved.
 */
async function startAcceptanceServer(): Promise<{
  server: Awaited<ReturnType<typeof startApiServer>>;
  base: string;
}> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = await startApiServer(0, {
      eventLogPath,
      planningDir,
      requirePlanConfirmation: true,
      tick: { activeIntervalMs: 60_000, idleIntervalMs: 60_000, pausedIntervalMs: 60_000 },
    });
    const candidateBase = `http://127.0.0.1:${String(candidate.port)}/api`;
    try {
      const probe = await fetch(`${candidateBase}/llm`);
      await probe.text();
      if (probe.ok) return { server: candidate, base: candidateBase };
    } catch {
      // Fetch refused this OS-assigned port (for example "bad port"); retry with a fresh bind.
    }
    await candidate.close();
  }
  throw new Error('could not bind a test port accepted by fetch');
}

interface SevenStageIds {
  readonly requirementId: string;
  readonly requirementVersion: number;
  readonly orchestrationId: string;
  readonly planId: string;
  readonly planVersion: number;
  readonly executionId: string;
  readonly workflowInstanceId: string;
  readonly approvalId: string;
  readonly promotionId: string;
  readonly promotionVersion: number;
  readonly publicationId: string;
  readonly publicPath: string;
}

async function fullChain(): Promise<SevenStageIds> {
  const analyzed = await post('/requirements/analyze', { goal: GOAL });
  expect(analyzed.status).toBe(200);
  const requirementId = String(analyzed.body['requirementId']);
  const answers: Record<string, string> = {};
  for (const question of rows(analyzed.body['clarifications'])) {
    if (question['blocking'] === true) answers[String(question['id'])] = 'Use the weekly-report scenario.';
  }
  const updated = await put(`/requirements/${encodeURIComponent(requirementId)}`, {
    baseVersion: 1,
    patch: {
      title: 'Weekly Report Generator',
      background: '20-person design consultancy.',
      audience: ['Management'],
      constraints: ['Retain history'],
      inScope: ['Weekly entry', 'Automatic aggregation'],
      outOfScope: ['Performance review'],
      deliverables: ['Runnable weekly-report generator', 'Acceptance report'],
      acceptanceCriteria: ['Employees can submit', 'Management report is generated'],
      requiredCapabilities: ['technical_design', 'implementation', 'testing'],
      answers,
    },
  });
  expect(updated.status).toBe(200);
  const requirement = await post(`/requirements/${encodeURIComponent(requirementId)}/confirm`, {
    version: updated.body['version'],
    answers,
    acknowledgeInferred: true,
  });
  expect(requirement.status).toBe(200);
  const requirementVersion = Number(requirement.body['version']);

  const orchestration = await post('/orchestrations', {
    requirementId,
    version: requirementVersion,
  });
  expect(orchestration.status).toBe(200);
  expect(orchestration.body['status']).toBe('ready');
  const orchestrationId = String(orchestration.body['orchestrationId']);

  const plan = await post('/plans', { orchestrationId });
  expect(plan.status).toBe(200);
  const planId = String(plan.body['planId']);
  const initialPlanVersion = Number(plan.body['version']);
  expect(plan.body['status']).toBe('draft');

  // Stage 3 must exercise a real human adjustment, not just confirmation of an untouched draft.
  const editedPlan = await put(`/plans/${encodeURIComponent(planId)}`, {
    baseVersion: initialPlanVersion,
    nodes: [
      {
        nodeId: 'node-1',
        title: 'Technical Design（N1 人工调整）',
        acceptance: ['交付架构设计文档并通过审批'],
      },
    ],
  });
  expect(editedPlan.status).toBe(200);
  expect(editedPlan.body['status']).toBe('draft');
  expect(editedPlan.body['version']).toBe(initialPlanVersion + 1);
  expect(view(editedPlan.body['validation'])['ok']).toBe(true);

  const confirmed = await post(`/plans/${encodeURIComponent(planId)}/confirm`, {
    baseVersion: editedPlan.body['version'],
    note: 'N1 七阶段验收：人工调整并确认方案',
  });
  expect(confirmed.status).toBe(200);
  expect(confirmed.body['status']).toBe('confirmed');
  expect(confirmed.body['confirmedBy']).toBeTruthy();
  expect(confirmed.body['confirmedAt']).toBeTruthy();
  const planVersion = Number(confirmed.body['version']);
  expect(planVersion).toBeGreaterThan(initialPlanVersion);

  const started = await post(`/plans/${encodeURIComponent(planId)}/start`, {
    baseVersion: planVersion,
  });
  expect(started.status).toBe(200);
  expect(started.body['status']).toBe('running');
  expect(started.body['planVersion']).toBe(planVersion);
  const executionId = String(started.body['executionId']);
  const workflowInstanceId = String(started.body['workflowInstanceId']);

  let status = '';
  let atApproval: Json | null = null;
  for (let index = 0; index < 180; index += 1) {
    const current = await json(`/executions/${encodeURIComponent(executionId)}`);
    status = String(current.body['status']);
    if (status === 'awaiting_approval') {
      atApproval = current.body;
      break;
    }
    await tick();
  }
  expect(status).toBe('awaiting_approval');
  expect(atApproval).not.toBeNull();
  expect(view(atApproval?.['approval'])['status']).toBe('open');
  expect(view(atApproval?.['summary'])['allTasksCompleted']).toBe(true);
  expect(view(atApproval?.['summary'])['taskCount']).toBe(3);
  expect(view(atApproval?.['summary'])['completedCount']).toBe(3);
  expect(rows(atApproval?.['tasks'])).toHaveLength(3);
  for (const task of rows(atApproval?.['tasks'])) {
    expect(task['status']).toBe('completed');
    expect(rows(view(task['result'])['artifacts']).length).toBeGreaterThan(0);
  }
  expect(rows(view(atApproval?.['summary'])['artifacts']).length).toBeGreaterThan(0);

  const approved = await post(`/execution-approvals/${encodeURIComponent(executionId)}/decide`, {
    action: 'approve',
    reason: 'N1 七阶段验收：批准交付',
  });
  expect(approved.status).toBe(200);
  expect(view(approved.body['execution'])['status']).toBe('completed');
  expect(view(view(approved.body['execution'])['approval'])['status']).toBe('granted');
  const approvalId = String(view(approved.body['decision'])['approvalId']);

  const promotion = await post('/promotions', { executionId });
  expect(promotion.status).toBe(200);
  expect(view(promotion.body['provenance'])['mode']).toBe('mock');
  const promotionId = String(promotion.body['promotionId']);
  const editedPromotion = await put(`/promotions/${encodeURIComponent(promotionId)}`, {
    baseVersion: promotion.body['version'],
    patch: { title: 'Weekly Report Generator · N1 promotion plan' },
  });
  expect(editedPromotion.status).toBe(200);
  expect(editedPromotion.body['status']).toBe('draft');
  expect(editedPromotion.body['version']).toBe(Number(promotion.body['version']) + 1);
  const confirmedPromotion = await post(`/promotions/${encodeURIComponent(promotionId)}/confirm`, {
    baseVersion: editedPromotion.body['version'],
    note: 'N1 七阶段验收：确认推广方案',
  });
  expect(confirmedPromotion.status).toBe(200);
  expect(confirmedPromotion.body['status']).toBe('confirmed');
  const promotionVersion = Number(confirmedPromotion.body['version']);

  const publication = await post('/publications', { promotionId });
  expect(publication.status).toBe(200);
  const publicationId = String(publication.body['publicationId']);
  const publicationReady = await post(`/publications/${encodeURIComponent(publicationId)}/confirm`, {
    baseVersion: 1,
    confirm: true,
  });
  expect(publicationReady.status).toBe(200);
  const publicationPublished = await post(`/publications/${encodeURIComponent(publicationId)}/publish`, {
    baseVersion: 1,
    confirm: true,
  });
  expect(publicationPublished.status).toBe(200);
  const publicationRecord = view(publicationPublished.body['record']);
  const currentPublication = rows(publicationRecord['versions']).find(
    (entry) => entry['version'] === publicationRecord['currentVersion'],
  );
  expect(view(currentPublication)['status']).toBe('published');
  expect(rows(view(currentPublication)['attempts'])[0]?.['results']).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ channel: 'local_page', status: 'published' }),
      expect.objectContaining({ channel: 'local_manifest', status: 'published' }),
    ]),
  );
  const publicPath = String(view(currentPublication)['publicPath']);
  expect(publicPath).toContain('/api/publications/');

  return {
    requirementId,
    requirementVersion,
    orchestrationId,
    planId,
    planVersion,
    executionId,
    workflowInstanceId,
    approvalId,
    promotionId,
    promotionVersion,
    publicationId,
    publicPath,
  };
}

const SEVEN_STAGES = [
  'sandbox',
  'orchestration',
  'canvas',
  'implementation',
  'approval',
  'promotion',
  'release',
] as const;

function expectSevenStageCoverage(events: readonly Json[]): void {
  for (const stage of SEVEN_STAGES) {
    expect(
      events.some((event) => event['stage'] === stage),
      `Theater history is missing stage "${stage}"`,
    ).toBe(true);
  }
  expect(
    events.some(
      (event) => event['type'] === 'Document.RequirementAnalyzed' && event['stage'] === 'sandbox',
    ),
  ).toBe(true);
  expect(
    events.some(
      (event) => event['type'] === 'Workflow.InstanceStarted' && event['stage'] === 'orchestration',
    ),
  ).toBe(true);
  // M3.4 plan edits/confirmation are planning-store versions; the workflow facts that carry the
  // canvas stage in this chain are the real assignment overrides emitted when seats are pinned
  // and kept in sync. The plan edit itself is asserted through the version record and execution
  // planVersion in expectSevenStageTrace.
  expect(
    events.some(
      (event) => event['type'] === 'Workflow.StepAssignmentOverridden' && event['stage'] === 'canvas',
    ),
  ).toBe(true);
  expect(
    events.some(
      (event) => event['type'] === 'Task.Completed' && event['stage'] === 'implementation',
    ),
  ).toBe(true);
  expect(
    events.some(
      (event) => event['type'] === 'Workflow.ApprovalGranted' && event['stage'] === 'approval',
    ),
  ).toBe(true);
  expect(
    events.some(
      (event) => event['type'] === 'Document.PromotionConfirmed' && event['stage'] === 'promotion',
    ),
  ).toBe(true);
  expect(
    events.some(
      (event) => event['type'] === 'Document.PublicationPublished' && event['stage'] === 'release',
    ),
  ).toBe(true);
}

async function expectSevenStageTrace(ids: SevenStageIds): Promise<void> {
  const root = base.replace(/\/api$/, '');
  const llm = await json('/llm');
  expect(llm.status).toBe(200);
  expect(llm.body['mode']).toBe('mock');
  const requirement = await json(`/requirements/${encodeURIComponent(ids.requirementId)}`);
  expect(requirement.status).toBe(200);
  expect(requirement.body['requirementId']).toBe(ids.requirementId);
  expect(requirement.body['currentVersion']).toBe(ids.requirementVersion);
  const requirementVersion = rows(requirement.body['versions']).find(
    (entry) => entry['version'] === ids.requirementVersion,
  );
  expect(requirementVersion?.['status']).toBe('confirmed');

  const orchestration = await json(`/orchestrations/${encodeURIComponent(ids.orchestrationId)}`);
  expect(orchestration.status).toBe(200);
  expect(orchestration.body['orchestrationId']).toBe(ids.orchestrationId);
  expect(orchestration.body['requirementId']).toBe(ids.requirementId);

  const plan = await json(`/plans/${encodeURIComponent(ids.planId)}/confirmed`);
  expect(plan.status).toBe(200);
  expect(plan.body['version']).toBe(ids.planVersion);
  expect(plan.body['status']).toBe('confirmed');
  expect(plan.body['orchestrationId']).toBe(ids.orchestrationId);
  expect(plan.body['requirementId']).toBe(ids.requirementId);
  expect(plan.body['requirementVersion']).toBe(ids.requirementVersion);
  const planRecord = await json(`/plans/${encodeURIComponent(ids.planId)}`);
  expect(planRecord.status).toBe(200);
  expect(planRecord.body['currentVersion']).toBe(ids.planVersion);
  const planVersions = rows(planRecord.body['versions']);
  expect(planVersions).toHaveLength(3);
  const editedPlanVersion = planVersions.find((version) => version['version'] === 2);
  expect(
    view(rows(editedPlanVersion?.['nodes']).find((node) => node['nodeId'] === 'node-1'))['title'],
  ).toBe('Technical Design（N1 人工调整）');

  const execution = await json(`/executions/${encodeURIComponent(ids.executionId)}`);
  expect(execution.status).toBe(200);
  expect(execution.body['executionId']).toBe(ids.executionId);
  expect(execution.body['workflowInstanceId']).toBe(ids.workflowInstanceId);
  expect(execution.body['planVersion']).toBe(ids.planVersion);
  expect(execution.body['status']).toBe('completed');
  expect(view(execution.body['approval'])['status']).toBe('granted');
  expect(rows(execution.body['tasks'])).toHaveLength(3);
  for (const task of rows(execution.body['tasks'])) expect(task['status']).toBe('completed');
  expect(rows(view(execution.body['summary'])['artifacts']).length).toBeGreaterThan(0);
  const workflows = await json('/workflows');
  const workflowInstance = rows(workflows.body).find(
    (entry) => entry['instanceId'] === ids.workflowInstanceId,
  );
  expect(workflowInstance).toBeDefined();
  expect(view(workflowInstance?.['approval'])['status']).toBe('granted');
  expect(workflowInstance?.['status']).toBe('completed');

  const approval = await json(`/execution-approvals/${encodeURIComponent(ids.executionId)}`);
  expect(approval.status).toBe(200);
  expect(view(approval.body['execution'])['status']).toBe('completed');
  const approvalHistory = rows(approval.body['history']);
  expect(approvalHistory).toHaveLength(1);
  expect(approvalHistory[0]?.['approvalId']).toBe(ids.approvalId);
  expect(approvalHistory[0]?.['action']).toBe('approve');
  expect(rows(approvalHistory[0]?.['taskIds'])).toHaveLength(3);
  expect(rows(approvalHistory[0]?.['artifacts']).length).toBeGreaterThan(0);
  const approvalLists = await json('/execution-approvals');
  expect(
    rows(approvalLists.body['approved']).some((entry) => entry['executionId'] === ids.executionId),
  ).toBe(true);

  const promotion = await json(`/promotions/${encodeURIComponent(ids.promotionId)}/confirmed`);
  expect(promotion.status).toBe(200);
  expect(promotion.body['promotionId']).toBe(ids.promotionId);
  expect(Number(promotion.body['version'])).toBe(ids.promotionVersion);
  expect(promotion.body['status']).toBe('confirmed');
  const promotionRecord = await json(`/promotions/${encodeURIComponent(ids.promotionId)}`);
  expect(promotionRecord.status).toBe(200);
  expect(promotionRecord.body['currentVersion']).toBe(ids.promotionVersion);
  const promotionVersions = rows(promotionRecord.body['versions']);
  expect(promotionVersions).toHaveLength(3);
  const editedPromotionVersion = promotionVersions.find((version) => version['version'] === 2);
  expect(view(editedPromotionVersion)['title']).toBe('Weekly Report Generator · N1 promotion plan');

  const publication = await json(`/publications/${encodeURIComponent(ids.publicationId)}`);
  expect(publication.status).toBe(200);
  expect(publication.body['publicationId']).toBe(ids.publicationId);
  expect(publication.body['requirementId']).toBe(ids.requirementId);
  expect(publication.body['requirementVersion']).toBe(ids.requirementVersion);
  expect(publication.body['planId']).toBe(ids.planId);
  expect(publication.body['planVersion']).toBe(ids.planVersion);
  expect(publication.body['executionId']).toBe(ids.executionId);
  expect(publication.body['approvalId']).toBe(ids.approvalId);
  expect(publication.body['promotionId']).toBe(ids.promotionId);
  expect(publication.body['promotionVersion']).toBe(ids.promotionVersion);
  expect(rows(publication.body['sourceArtifacts']).length).toBeGreaterThan(0);
  expect(rows(publication.body['taskIds'])).toHaveLength(3);
  const currentVersion = rows(publication.body['versions']).find(
    (entry) => entry['version'] === publication.body['currentVersion'],
  );
  expect(view(currentVersion)['status']).toBe('published');
  expect(String(view(currentVersion)['publicPath'])).toBe(ids.publicPath);

  const page = await fetch(`${root}${ids.publicPath}`);
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain('LOCAL PUBLICATION');
}

beforeAll(async () => {
  planningDir = mkdtempSync(join(tmpdir(), 'maoeh-m39-'));
  eventLogPath = join(planningDir, 'events.jsonl');
  const started = await startAcceptanceServer();
  server = started.server;
  base = started.base;
}, 60_000);

afterAll(async () => {
  await server.close();
  rmSync(planningDir, { recursive: true, force: true });
});

describe('N1 seven-stage mainline acceptance · persistent log and M3.9 observability', () => {
  it('runs sandbox→orchestration→canvas→implementation→approval→promotion→release, survives restart, and traces all seven stages', async () => {
    const ids = await fullChain();

    expect(readFileSync(eventLogPath, 'utf8').trim().length).toBeGreaterThan(0);

    let history = await json('/theater/history?limit=800');
    let events = rows(history.body['events']);
    const byType = (type: string) => events.filter((event) => event['type'] === type);
    expect(byType('Document.RequirementAnalyzed')).toHaveLength(1);
    expect(byType('Document.RequirementConfirmed')).toHaveLength(1);
    expect(byType('Document.PromotionGenerated')).toHaveLength(1);
    expect(byType('Document.PromotionConfirmed')).toHaveLength(1);
    expect(byType('Document.RequirementAnalyzed')[0]?.['stage']).toBe('sandbox');
    expect(byType('Document.RequirementConfirmed')[0]?.['stage']).toBe('sandbox');
    expect(byType('Document.PromotionGenerated')[0]?.['stage']).toBe('promotion');
    expect(byType('Document.PromotionConfirmed')[0]?.['stage']).toBe('promotion');
    expectSevenStageCoverage(events);

    const requirementEvent = view(byType('Document.RequirementAnalyzed')[0]?.['payload']);
    expect(requirementEvent['requirementId']).toBe(ids.requirementId);
    expect(requirementEvent['version']).toBe(1);
    expect(requirementEvent['analysisMode']).toBeTypeOf('string');
    expect(requirementEvent['analyzedAt']).toBeTypeOf('string');

    const promotionEvent = view(byType('Document.PromotionGenerated')[0]?.['payload']);
    expect(promotionEvent['promotionId']).toBe(ids.promotionId);
    expect(promotionEvent['executionId']).toBe(ids.executionId);
    expect(promotionEvent['approvalId']).toBeTypeOf('string');
    expect(promotionEvent['generatedAt']).toBeTypeOf('string');

    await expectSevenStageTrace(ids);

    const repeatedConfirm = await post(`/requirements/${encodeURIComponent(ids.requirementId)}/confirm`, {
      version: 3,
      answers: {},
      acknowledgeInferred: true,
    });
    expect(repeatedConfirm.status).toBe(200);
    const repeatedPromotion = await post('/promotions', { executionId: ids.executionId });
    expect(repeatedPromotion.status).toBe(200);

    history = await json('/theater/history?limit=800');
    events = rows(history.body['events']);
    expect(events.filter((event) => event['type'] === 'Document.RequirementConfirmed')).toHaveLength(1);
    expect(events.filter((event) => event['type'] === 'Document.PromotionGenerated')).toHaveLength(1);

    const types = new Set(events.map((event) => event['type']));
    for (const type of [
      'Workflow.InstanceStarted',
      'Task.Completed',
      'Workflow.ApprovalGranted',
      'Document.PublicationPublished',
    ]) {
      expect(types.has(type)).toBe(true);
    }

    await server.close();
    const restarted = await startAcceptanceServer();
    server = restarted.server;
    base = restarted.base;

    const after = await json('/theater/history?limit=800');
    const afterEvents = rows(after.body['events']);
    const afterTypes = afterEvents.map((event) => event['type']);
    expect(afterTypes).toContain('Document.RequirementAnalyzed');
    expect(afterTypes).toContain('Document.RequirementConfirmed');
    expect(afterTypes).toContain('Document.PromotionGenerated');
    expect(afterTypes).toContain('Document.PromotionConfirmed');
    expect(afterTypes).toContain('Document.PublicationPublished');
    expect(afterEvents.find((event) => event['type'] === 'Document.PromotionConfirmed')?.['stage']).toBe('promotion');
    expectSevenStageCoverage(afterEvents);
    await expectSevenStageTrace(ids);

    const publication = await json(`/publications/${encodeURIComponent(ids.publicationId)}`);
    expect(publication.status).toBe(200);
    expect(publication.body['executionId']).toBe(ids.executionId);
    expect(publication.body['promotionId']).toBe(ids.promotionId);
    const current = rows(publication.body['versions']).find(
      (version) => version['version'] === publication.body['currentVersion'],
    );
    expect(view(current)['status']).toBe('published');
  }, 30_000);
});
