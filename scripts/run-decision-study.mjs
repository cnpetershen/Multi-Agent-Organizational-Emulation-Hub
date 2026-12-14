import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createComposedRuntime } from '../apps/api/dist/composition.js';
import { castSession, createSandboxService } from '../apps/api/dist/sandbox-session.js';
import { createCallBudget, createLlmGatewayFromConfig, loadLlmGatewayConfig } from '../packages/llm-gateway/dist/index.js';

import { topics, repetitions } from './generalization-cases.mjs';
import { studyBudget } from './study-budget.mjs';
import { privateStudy } from './private-study.mjs';

import { assessSession, correctionGateway, probeCases } from './correction-study.mjs';

const intervention = process.argv.includes('--correction-probe');
if (intervention && (process.argv[3] !== '--correction-probe' || process.argv[4] !== '--allow-paid-probe' || process.argv.length !== 5)) {
  throw new Error('Controlled intervention requires explicit paid-probe authorization');
}
const probe = intervention || process.argv[3] === '--blind-probe';
const candidate = probe || process.argv[4] === '--study-ballot';
const transfer = process.argv[3] === '--transfer';
const reviewCost = process.argv[3] === '--review-cost';
const boundary = probe || process.argv[3] === '--boundary';
const generalize = boundary || reviewCost || transfer || process.argv[3] === '--generalize';
const activeTopics = boundary ? (await import('./boundary-cases.mjs')).topics
  : reviewCost ? (await import('./review-cost-cases.mjs')).topics
  : transfer ? (await import('./transfer-cases.mjs')).topics : topics;
const cases = generalize ? activeTopics : {
  release: '逐项决定能否上线。仅当测试全过且已得到负责人批准才能上线。A 测试全过但审批待定；B 测试全过且负责人已批准；C 负责人批准但一项测试失败。',
  capacity: '逐项决定能否本周承接。三个请求相互独立，分别由不同小组处理。每组可用 10 小时，先扣除 2 小时值班。A 需要 8 小时；B 需要 9 小时；C 需要 6 小时。',
  review: '逐项决定评审人是否合格。评审必须由本公司授权人员完成，且提交者不得自审。A 本公司授权的提交者本人；B 本公司已授权且未参与提交的经理；C 本公司已授权且未参与提交的测试员。',
};
const arms = ['single', 'multi', 'maoeh'];
const model = 'deepseek-flash';
const budgetMs = 100000;
const perCall = 512;

const config = loadLlmGatewayConfig({ ...process.env, MAOEH_LLM_MAX_ATTEMPTS: '1', MAOEH_LLM_TIMEOUT_MS: '20000', MAOEH_LLM_THINKING: 'disabled' });
if (process.argv[2] !== '--live' || !config.ok || config.value.mode !== 'live' ||
    config.value.providers[0].model !== model || new URL(config.value.providers[0].baseUrl).origin !== 'https://api.deepseek.com') {
  throw new Error('Requires --live and the configured DeepSeek Flash endpoint');
}
const client = createLlmGatewayFromConfig(config.value, { createMockProvider() { throw new Error('No mock'); } });
if (!client.ok) throw new Error('Cannot configure live provider');
const archive = generalize ? privateStudy() : null;
const dir = archive?.dir ?? mkdtempSync(join(tmpdir(), 'maoeh-study-'));
const study = intervention ? { schemaVersion: 1, experiment: 'controlled-correction', runs: [] } : { schemaVersion: 1, runs: [] };
const output = join(dir, 'runs.json');
console.log(output);
const ledger = studyBudget(snapshot => writeFileSync(join(dir, 'budget.json'), JSON.stringify(snapshot, null, 2), { mode: 0o600 }));
async function run(caseId, arm, repeat) {
  const runtime = await createComposedRuntime({ eventLogPath: null, requirePlanConfirmation: false });
  const sim = runtime.simulation;
  const cast = castSession(sim);
  const topic = cases[caseId] + ' 讨论时每次发言末尾必须另起一行写 DECISION: 后接按ABC顺序排列的三位二进制数字（1是、0否），不要有其他符号。';
  const texts = [];
  const calls = [];
  const evidenceRef = `${caseId}-${arm}${generalize ? `-${repeat}` : ''}`;
  const start = Date.now();
  const run = { caseId, arm, repeat, mode: 'live', provider: config.value.defaultProvider, model,
    rubricId: 'decision-v1', budgetTokens: 5 * perCall, budgetMs, evidenceRef, calls, status: 'failed', bits: null,
    passedCriteria: null, totalCriteria: null, messageIds: [], interventions: 0 };
  if (intervention) {
    run.mode = 'controlled';
    run.interventions = 1;
    run.proposalSource = 'injected-rule';
  }
  const gateway = { async generate(input) {
    if (calls.length >= 5 || Date.now() - start > budgetMs - 20000) throw new Error('budget');
    const request = { ...input.request, maxTokens: perCall };
    const response = await ledger.generate(request, async () => {
      const result = await client.value.generate({ ...input, request });
      if (!result.ok) calls.push({ error: result.error.code });
      else {
        const { text, inputTokens, outputTokens, model: reportedModel } = result.value;
        calls.push({ inputTokens: inputTokens ?? null, outputTokens: outputTokens ?? null, reportedModel,
          sha256: createHash('sha256').update(text).digest('hex') });
        texts.push(text);
      }
      return result;
    });
    return response;
  } };
  try {
    if (arm === 'maoeh') {
      const studyGateway = intervention ? correctionGateway(caseId, gateway) : gateway;
      const service = createSandboxService({ studyBallot: candidate, blindChallenge: probe, runtime: async () => runtime, gateway: () => studyGateway,
        companyId: () => String(sim.organization.company.id), provenance: () => intervention ? 'mock' : 'live',
        provider: () => run.provider, model: () => model, sessionsDir: join(dir, generalize ? evidenceRef : caseId) });
      const session = await service.start({ topic, rounds: 1 });
      const events = await runtime.api.query.getRecentEvents({ eventTypePrefix: 'Communication.', limit: 50 });
      run.messageIds = events.filter(e => e.type === 'Communication.MessageSent' && e.payload.channelId === session.channelId).map(e => e.payload.messageId);
      if (session.turns.length !== 4 || !session.turns.every(t => run.messageIds.includes(t.messageId))) throw new Error('events');
      run.internalVerdictAvailable = session.scores !== null;
      if (intervention) {
        run.correction = assessSession(caseId, session, await service.get(session.sessionId));
        run.bits = run.correction.votes[2];
      }
    } else {
      const stages = ['提出方案并指出关键假设', '质询方案并检查最可能的错误', '回应质询并给出最终判断'];
      for (const [i, stage] of stages.entries()) {
        const actor = cast[arm === 'single' ? 0 : i].candidate;
        await gateway.generate({ actorContext: sim.identity.actorContext(actor.employeeId, evidenceRef), budget: createCallBudget(1),
          request: { requestId: `${evidenceRef}-${i}`, temperature: 0.8, responseFormat: 'text',
            system: `你是${actor.name}，岗位${actor.title}，职责${actor.responsibilities.join('、')}。不可编造事实。`,
            prompt: `${topic}\n本轮请${stage}，用2至5句话。\n此前讨论：\n${texts.join('\n')}` } });
      }
    }
    if (!intervention) {
      const matches = [...texts[2].matchAll(/^DECISION:\s*([01]{3})\s*$/gm)];
      run.bits = matches.length === 1 && texts[2].trimEnd().endsWith(matches[0][1]) ? matches[0][1] : null;
    }
    run.status = 'completed';
  } catch (err) {
    run.failure = ledger.stopped ? 'budget' : ['budget', 'events', 'provider'].includes(err.message) ? err.message : 'runtime';
    if (run.failure === 'budget' || calls.some(c => c.error?.includes('timeout'))) run.status = 'timeout';
  }
  run.durationMs = Date.now() - start;
  if (run.durationMs > budgetMs) run.status = 'timeout';
  if (run.correction && run.status !== 'completed') run.correction.passed = false;
  for (const field of ['inputTokens', 'outputTokens']) {
    run[field] = calls.length && calls.every(c => Number.isInteger(c[field])) ? calls.reduce((n, c) => n + c[field], 0) : null;
  }
  archive?.save(evidenceRef, texts);
  study.runs.push(run);
  writeFileSync(output, JSON.stringify(study, null, 2), { mode: 0o600 });
  console.log(caseId, arm, run.status, calls.length, run.failure ?? '', calls.at(-1)?.error ?? '');
}
if (probe) {
  for (const id of probeCases) {
    await run(id, 'maoeh', 1);
    if (ledger.stopped || study.runs.at(-1).status !== 'completed') { process.exitCode = 1; break; }
  }
  if (intervention && study.runs.some(r => !r.correction?.passed)) process.exitCode = 1;
} else for (let repeat = 1; repeat <= (generalize ? repetitions : 1); repeat++) {
  for (const [index, caseId] of Object.keys(cases).entries()) {
    for (let i = 0; i < arms.length; i++) {
      await run(caseId, arms[(index + repeat - 1 + i) % arms.length], repeat);
      if (ledger.stopped) throw new Error('Study budget stopped; partial evidence retained');
    }
  }
}
