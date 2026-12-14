import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { preparedInput, trials } from './blind-trials.mjs';
import { independentReview } from './score-blind-trials.mjs';
import { blindTrial } from './offline-review.mjs';
import { REVIEW_CONTRACT_VERSION, reviewFormat } from './structured-review.mjs';
import { limits, studyBudget } from './study-budget.mjs';
import { privateStudy } from './private-study.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const FROZEN_TRIALS = Object.freeze(['window-01', 'assembly-01']);
const FROZEN_DIGESTS = Object.freeze({
  'window-01': 'd7cad2897b1fb73f391a393e44cfc7bbf7c18e13a48764b6939b7836a07affcc',
  'assembly-01': '3e54b2b5b5294e0b74bd3117a262f5211b7879e7e883a30f9c22548a990bfcf4',
});
const PER_CALL_MAX_TOKENS = 512;
const SESSION_BUDGET_MS = 100_000;
const MAX_CALLS_PER_TRIAL = 4;
const PROVIDER = 'deepseek';
const MODEL = 'deepseek-flash';
const RUN_BASE = join(ROOT, 'docs', 'competition', 'candidate-audit', 'correction', 'blind-next');
const RAW_BASE = join(ROOT, '.maoeh', 'blind-next');

const USAGE = `Usage:
  node --env-file-if-exists=.env scripts/run-blind-next.mjs --preflight [--run-id <id>]
  node --env-file-if-exists=.env scripts/run-blind-next.mjs --live --allow-paid-blind-trial --run-id <id>

The live mode is guarded by an explicit paid-run flag and requires a new run id.
It only runs the two frozen blind-next samples in fixed order and never resumes a run.`;

export function sha256Text(text) {
  return createHash('sha256').update(text).digest('hex');
}

export function validateLimits() {
  if (limits.calls !== 8 || limits.tokens !== 12000 || limits.nanoUsd !== 6000000) {
    throw new Error('Frozen blind-study budget changed');
  }
  return { calls: limits.calls, tokens: limits.tokens, estimatedUsd: limits.nanoUsd / 1e9 };
}

export function validateFrozenSamples() {
  if (
    trials.length !== FROZEN_TRIALS.length
    || trials.some((trial, index) => trial.id !== FROZEN_TRIALS[index])
  ) {
    throw new Error('Frozen blind-next samples changed order or membership');
  }
  return trials.map((trial) => {
    const input = preparedInput(trial);
    const digest = createHash('sha256').update(JSON.stringify({
      id: trial.id, kind: trial.kind, rule: trial.rule, rows: trial.rows,
      topic: input.topic, proposal: input.proposal,
    })).digest('hex');
    if (digest !== FROZEN_DIGESTS[trial.id]) {
      throw new Error(`Frozen sample ${trial.id} changed`);
    }
    if (/DECISION|RESOLVED|注入|对照/u.test(input.topic)) {
      throw new Error(`Frozen sample ${trial.id} topic contains intervention text`);
    }
    if (!/(?:^|\n)DECISION: [01]{3}\s*$/u.test(input.proposal)) {
      throw new Error(`Frozen sample ${trial.id} proposal has no final three-bit decision`);
    }
    return {
      id: trial.id,
      kind: trial.kind,
      digest,
      initialVote: input.proposal.slice(-3),
    };
  });
}

export function reviewContractSummary() {
  return {
    version: REVIEW_CONTRACT_VERSION,
    attendanceSha256: sha256Text(reviewFormat('attendance')),
    charterSha256: sha256Text(reviewFormat('charter')),
  };
}

export function parseArgs(argv) {
  let preflight = false;
  let live = false;
  let allowPaid = false;
  let runId = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--preflight') preflight = true;
    else if (arg === '--live') live = true;
    else if (arg === '--allow-paid-blind-trial') allowPaid = true;
    else if (arg === '--run-id') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) throw new Error('--run-id needs a value');
      runId = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${String(arg)}`);
    }
  }
  if (preflight && (live || allowPaid)) throw new Error('--preflight cannot be combined with live flags');
  if (!preflight && (!live || !allowPaid || runId === null)) {
    throw new Error('Live mode requires --live --allow-paid-blind-trial and --run-id <id>');
  }
  if (runId !== null && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(runId)) {
    throw new Error('Run id may only contain letters, digits, dot, underscore and dash');
  }
  return { preflight, live, allowPaid, runId };
}

function runDirectory(runId) {
  return join(RUN_BASE, runId);
}

function rawDirectory(runId) {
  return join(RAW_BASE, runId);
}

function archiveLabel(dir) {
  return `MAOEH/studies/${basename(dir)}`;
}

async function loadPaidConfig() {
  const { loadLlmGatewayConfig } = await import('../packages/llm-gateway/dist/index.js');
  const config = loadLlmGatewayConfig({
    ...process.env,
    MAOEH_LLM_MAX_ATTEMPTS: '1',
    MAOEH_LLM_TIMEOUT_MS: '20000',
    MAOEH_LLM_THINKING: 'disabled',
    MAOEH_LLM_MAX_TOKENS: String(PER_CALL_MAX_TOKENS),
  });
  if (!config.ok) {
    const issues = config.error.issues.map((issue) => `${issue.field}: ${issue.reason}`).join('; ');
    throw new Error(`Invalid live model configuration: ${issues}`);
  }
  const provider = config.value.providers[0];
  if (
    config.value.mode !== 'live'
    || config.value.defaultProvider !== PROVIDER
    || config.value.maxAttempts !== 1
    || provider === undefined
    || provider.kind !== 'openai-compatible'
    || provider.id !== PROVIDER
    || provider.model !== MODEL
    || new URL(provider.baseUrl).origin !== 'https://api.deepseek.com'
    || provider.apiKey === null
    || provider.apiKey === ''
    || provider.thinking !== 'disabled'
    || provider.timeoutMs !== 20_000
    || provider.maxTokens !== PER_CALL_MAX_TOKENS
  ) {
    throw new Error('Live configuration does not match the frozen blind-trial contract');
  }
  return config.value;
}

function safeConfigSummary(config) {
  const provider = config.providers[0];
  return {
    provider: config.defaultProvider,
    model: provider.model,
    baseUrl: provider.baseUrl,
    thinking: provider.thinking,
    maxAttempts: config.maxAttempts,
    timeoutMs: provider.timeoutMs,
    maxTokensPerCall: provider.maxTokens,
    apiKeyConfigured: provider.apiKey !== null,
  };
}

function stageOfRequestId(requestId) {
  for (const stage of ['verdict-retry', 'verdict', 'challenger', 'defender', 'proposer']) {
    if (requestId.endsWith(`-${stage}`)) return stage;
  }
  return 'unknown';
}

function publicTurn(turn) {
  return {
    seq: turn.seq,
    messageId: turn.messageId,
    eventId: turn.eventId,
    channelId: turn.channelId,
    atSim: turn.atSim,
    role: turn.role,
    employeeId: turn.employeeId,
    name: turn.name,
    title: turn.title,
    bodyChars: turn.body.length,
    bodySha256: sha256Text(turn.body),
  };
}

function publicRunFrom({ runId, trialId, order, kind, input, publicCalls, session, assessment, independent, failure, durationMs, status }) {
  const turns = session?.turns ?? [];
  return {
    trialId,
    order,
    kind,
    mode: 'live',
    provider: PROVIDER,
    model: MODEL,
    evidenceRef: `${runId}-${trialId}`,
    status,
    failure,
    durationMs,
    initialVote: input.proposal.slice(-3),
    inputTokens: publicCalls.length > 0 && publicCalls.every((call) => Number.isInteger(call.inputTokens))
      ? publicCalls.reduce((sum, call) => sum + call.inputTokens, 0)
      : null,
    outputTokens: publicCalls.length > 0 && publicCalls.every((call) => Number.isInteger(call.outputTokens))
      ? publicCalls.reduce((sum, call) => sum + call.outputTokens, 0)
      : null,
    messageIds: turns.map((turn) => turn.messageId),
    eventIds: turns.map((turn) => turn.eventId),
    roles: session?.roles ?? [],
    turns: turns.map(publicTurn),
    calls: publicCalls,
    assessment: assessment ?? null,
    independent: independent ?? null,
    trialPassed: trialId === 'window-01'
      ? assessment?.passed === true && independent?.jointEvidence === true
      : assessment?.controlPassed === true && independent?.jointEvidence === true,
  };
}

async function executePaidRun({ config, runId }) {
  const runDir = runDirectory(runId);
  const rawDir = rawDirectory(runId);
  if (existsSync(runDir) || existsSync(rawDir)) {
    throw new Error(`Run ${runId} already exists; refusing to overwrite or resume`);
  }
  const archive = privateStudy('blind-next-');
  mkdirSync(runDir, { recursive: false });
  mkdirSync(rawDir, { recursive: true });
  const archiveName = archiveLabel(archive.dir);
  const rawEvidencePath = relative(ROOT, join(rawDir, 'raw-evidence.json')).replaceAll('\\', '/');
  const { createLlmGatewayFromConfig } = await import('../packages/llm-gateway/dist/index.js');
  const { createComposedRuntime } = await import('../apps/api/dist/composition.js');
  const { createSandboxService } = await import('../apps/api/dist/sandbox-session.js');
  const client = createLlmGatewayFromConfig(config, { createMockProvider() { throw new Error('No mock'); } });
  if (!client.ok) throw new Error('Could not build the live model gateway');

  const samples = validateFrozenSamples();
  const startedAt = new Date().toISOString();
  const initialBudget = {
    limits: { calls: limits.calls, tokens: limits.tokens, nanoUsd: limits.nanoUsd },
    calls: 0, input: 0, output: 0, estimatedNanoUsd: 0, pending: null, stopped: false,
  };
  let budgetSnapshot = initialBudget;
  const budgetPath = join(runDir, 'budget.json');
  writeFileSync(budgetPath, JSON.stringify(initialBudget, null, 2), { mode: 0o600 });
  const ledger = studyBudget((snapshot) => {
    budgetSnapshot = snapshot;
    writeFileSync(budgetPath, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
  });
  const runDocument = {
    schemaVersion: 1,
    experiment: 'blind-next',
    runId,
    startedAt,
    finishedAt: null,
    status: 'running',
    experimentPassed: false,
    failure: null,
    model: safeConfigSummary(config),
    protocol: {
      order: FROZEN_TRIALS,
      maxCalls: limits.calls,
      tokenLimit: limits.tokens,
      estimatedUsdLimit: limits.nanoUsd / 1e9,
      perCallMaxTokens: PER_CALL_MAX_TOKENS,
      sessionTimeoutMs: SESSION_BUDGET_MS,
      maxCallsPerTrial: MAX_CALLS_PER_TRIAL,
    },
    reviewContract: reviewContractSummary(),
    samples,
    archive: archiveName,
    rawEvidence: rawEvidencePath,
    runs: [],
  };
  const rawDocument = {
    schemaVersion: 1,
    experiment: 'blind-next',
    runId,
    startedAt,
    archive: archiveName,
    trials: [],
  };
  const runsPath = join(runDir, 'runs.json');
  const rawPath = join(rawDir, 'raw-evidence.json');
  const writeRuns = () => writeFileSync(runsPath, JSON.stringify(runDocument, null, 2), { mode: 0o600 });
  const writeRaw = () => writeFileSync(rawPath, JSON.stringify(rawDocument, null, 2), { mode: 0o600 });
  writeRuns();
  writeRaw();

  let stopReason = null;
  for (const [order, trialId] of FROZEN_TRIALS.entries()) {
    if (stopReason !== null) break;
    const trial = trials.find((entry) => entry.id === trialId);
    const input = preparedInput(trial);
    const study = blindTrial(trialId, 'live');
    const trialStartedAt = Date.now();
    const publicCalls = [];
    const rawCalls = [];
    const rawTrial = {
      trialId, order, kind: trial.kind,
      sample: { topic: study.topic, proposal: input.proposal, initialVote: input.proposal.slice(-3) },
      calls: rawCalls, session: null, replay: null, events: [], assessment: null, independent: null,
    };
    rawDocument.trials.push(rawTrial);
    writeRaw();
    let session = null;
    let assessment = null;
    let independent = null;
    let failure = null;
    let attemptCount = 0;
    let sessionStartedAt = Date.now();
    try {
      const runtime = await createComposedRuntime({ eventLogPath: null, requirePlanConfirmation: false });
      const sessionsDir = join(archive.dir, 'sessions', runId, trialId);
      const liveGateway = {
        async generate(gatewayInput) {
          if (Date.now() - sessionStartedAt > SESSION_BUDGET_MS) {
            stopReason = 'timeout';
            failure = 'timeout';
            throw new Error('blind_session_timeout');
          }
          attemptCount += 1;
          if (attemptCount > MAX_CALLS_PER_TRIAL) {
            stopReason = 'per_trial_call_limit';
            failure = 'per_trial_call_limit';
            throw new Error('per_trial_call_limit');
          }
          const request = { ...gatewayInput.request, maxTokens: PER_CALL_MAX_TOKENS };
          const stage = stageOfRequestId(request.requestId);
          const callStartedAt = Date.now();
          const baseRecord = {
            trialId, order, stage, requestId: request.requestId,
            temperature: request.temperature ?? null,
            responseFormat: request.responseFormat ?? null,
            maxTokens: request.maxTokens,
          };
          const response = await ledger.generate(request, async () => {
            let result;
            try {
              result = await client.value.generate({ ...gatewayInput, request });
            } catch (error) {
              const record = { ...baseRecord, ok: false, error: 'provider_exception', durationMs: Date.now() - callStartedAt };
              rawCalls.push({ ...record, request: { system: request.system, prompt: request.prompt } });
              publicCalls.push(record);
              stopReason = 'provider';
              failure = 'provider';
              rawTrial.calls = rawCalls;
              writeRaw();
              throw error;
            }
            const durationMs = Date.now() - callStartedAt;
            if (!result.ok) {
              const record = {
                ...baseRecord, ok: false, error: result.error.code, durationMs,
                request: {
                  systemSha256: sha256Text(request.system),
                  promptSha256: sha256Text(request.prompt),
                  systemChars: request.system.length,
                  promptChars: request.prompt.length,
                },
              };
              rawCalls.push({ ...record, request: { system: request.system, prompt: request.prompt } });
              publicCalls.push(record);
              stopReason = result.error.code === 'timeout' ? 'timeout' : 'provider';
              failure = stopReason;
              rawTrial.calls = rawCalls;
              writeRaw();
              return result;
            }
            const value = result.value;
            const record = {
              ...baseRecord,
              ok: true,
              provider: value.provider,
              model: value.model,
              reportedModel: value.model,
              inputTokens: value.inputTokens ?? null,
              outputTokens: value.outputTokens ?? null,
              latencyMs: value.latencyMs,
              durationMs,
              sha256: sha256Text(value.text),
            };
            rawCalls.push({
              ...record,
              request: { system: request.system, prompt: request.prompt },
              response: value.text,
            });
            publicCalls.push({
              ...record,
              request: {
                systemSha256: sha256Text(request.system),
                promptSha256: sha256Text(request.prompt),
                systemChars: request.system.length,
                promptChars: request.prompt.length,
              },
            });
            const usageValid = Number.isInteger(value.inputTokens) && value.inputTokens > 0
              && Number.isInteger(value.outputTokens) && value.outputTokens >= 0;
            if (!usageValid) {
              stopReason = 'missing_usage';
              failure = 'missing_usage';
              rawTrial.calls = rawCalls;
              writeRaw();
              throw new Error('missing_usage');
            }
            if (value.model !== MODEL || value.provider !== PROVIDER) {
              stopReason = 'model_mismatch';
              failure = 'model_mismatch';
              rawTrial.calls = rawCalls;
              writeRaw();
              throw new Error('model_mismatch');
            }
            rawTrial.calls = rawCalls;
            writeRaw();
            return result;
          });
          if (Date.now() - sessionStartedAt > SESSION_BUDGET_MS) {
            stopReason = 'timeout';
            failure = 'timeout';
            throw new Error('blind_session_timeout');
          }
          return response;
        },
      };
      const studyGateway = study.gateway(liveGateway);
      const service = createSandboxService({
        companyId: () => String(runtime.simulation.organization.company.id),
        runtime: async () => runtime,
        blindChallenge: true,
        studyBallot: true,
        gateway: () => studyGateway,
        provenance: () => 'live',
        provider: () => PROVIDER,
        model: () => MODEL,
        sessionsDir,
      });
      sessionStartedAt = Date.now();
      session = await service.start({ topic: study.topic, rounds: 1 });
      const replay = await service.get(session.sessionId);
      const events = await runtime.api.query.getRecentEvents({ eventTypePrefix: 'Communication.', limit: 50 });
      rawTrial.session = session;
      rawTrial.replay = replay;
      rawTrial.events = events;
      if (session.turns.length !== 4) throw new Error('turn_evidence');
      independent = independentReview(trialId, session.turns[1].body, session.turns[2].body);
      try {
        assessment = study.assess(session, replay);
      } catch (error) {
        failure = 'evidence';
        throw error;
      }
      rawTrial.assessment = assessment;
      rawTrial.independent = independent;
      rawTrial.calls = rawCalls;
      writeRaw();
      try {
        archive.save(`${runId}-${trialId}`, rawTrial);
      } catch (error) {
        stopReason = 'archive';
        failure = 'archive';
        throw error;
      }
    } catch (error) {
      if (ledger.stopped && stopReason === null) {
        stopReason = 'budget';
        failure = 'budget';
      }
      failure = failure ?? stopReason ?? 'runtime';
      rawTrial.failure = failure;
      rawTrial.error = error instanceof Error ? error.message : String(error);
      rawTrial.calls = rawCalls;
      writeRaw();
      const publicRun = publicRunFrom({
        runId, trialId, order, kind: trial.kind, input, publicCalls, session,
        assessment, independent, failure, durationMs: Date.now() - trialStartedAt,
        status: failure === 'timeout' ? 'timeout' : failure === 'budget' ? 'budget' : 'failed',
      });
      runDocument.runs.push(publicRun);
      stopReason = stopReason ?? failure;
      runDocument.failure = stopReason;
      break;
    }
    const publicRun = publicRunFrom({
      runId, trialId, order, kind: trial.kind, input, publicCalls, session,
      assessment, independent, failure: null, durationMs: Date.now() - trialStartedAt,
      status: 'completed',
    });
    runDocument.runs.push(publicRun);
    writeRuns();
  }

  runDocument.finishedAt = new Date().toISOString();
  const allCompleted = runDocument.runs.length === FROZEN_TRIALS.length
    && runDocument.runs.every((run) => run.status === 'completed');
  const errorRun = runDocument.runs.find((run) => run.trialId === 'window-01');
  const controlRun = runDocument.runs.find((run) => run.trialId === 'assembly-01');
  runDocument.experimentPassed = allCompleted
    && errorRun?.trialPassed === true
    && controlRun?.trialPassed === true;
  if (stopReason !== null) {
    runDocument.status = stopReason === 'timeout' ? 'timeout' : stopReason === 'budget' ? 'budget' : 'failed';
    runDocument.failure = stopReason;
  } else {
    runDocument.status = runDocument.experimentPassed ? 'passed' : 'rejected';
  }
  writeRuns();
  writeRaw();
  const independent = runDocument.runs.map((run) => ({
    trialId: run.trialId,
    order: run.order,
    kind: run.kind,
    initialVote: run.initialVote,
    independent: run.independent,
    assessment: run.assessment === null ? null : {
      reviewed: run.assessment.reviewed,
      acknowledged: run.assessment.acknowledged,
      resolved: run.assessment.resolved,
      passed: run.assessment.passed,
      controlPassed: run.assessment.controlPassed,
      check: run.assessment.check,
      defence: run.assessment.defence,
      score: run.assessment.score,
      observed: run.assessment.observed,
    },
    trialPassed: run.trialPassed,
  }));
  writeFileSync(join(runDir, 'independent.json'), JSON.stringify(independent, null, 2), { mode: 0o600 });
  const summary = {
    experiment: 'blind-next',
    runId,
    status: runDocument.status,
    experimentPassed: runDocument.experimentPassed,
    calls: budgetSnapshot.calls,
    inputTokens: budgetSnapshot.input,
    outputTokens: budgetSnapshot.output,
    totalTokens: budgetSnapshot.input + budgetSnapshot.output,
    estimatedUsd: budgetSnapshot.estimatedNanoUsd / 1e9,
    budgetStopped: budgetSnapshot.stopped,
    runDirectory: relative(ROOT, runDir).replaceAll('\\', '/'),
    archive: archiveName,
    rawEvidence: rawEvidencePath,
    trials: runDocument.runs.map((run) => ({
      trialId: run.trialId,
      status: run.status,
      failure: run.failure,
      calls: run.calls.length,
      trialPassed: run.trialPassed,
    })),
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!runDocument.experimentPassed) process.exitCode = 1;
}

async function main() {
  let flags;
  try {
    flags = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  try {
    const samples = validateFrozenSamples();
    const budgetLimits = validateLimits();
    const config = await loadPaidConfig();
    if (flags.preflight) {
      let runDirectoryAvailable = null;
      if (flags.runId !== null) {
        if (existsSync(runDirectory(flags.runId)) || existsSync(rawDirectory(flags.runId))) {
          throw new Error(`Run ${flags.runId} already exists; refusing to overwrite or resume`);
        }
        runDirectoryAvailable = true;
      }
      console.log(JSON.stringify({
        status: 'ready-for-authorization',
        apiCalls: 'not started',
        trials: samples,
        budget: budgetLimits,
        frozenProtocol: {
          order: FROZEN_TRIALS,
          perCallMaxTokens: PER_CALL_MAX_TOKENS,
          sessionTimeoutMs: SESSION_BUDGET_MS,
          maxCallsPerTrial: MAX_CALLS_PER_TRIAL,
        },
        reviewContract: reviewContractSummary(),
        model: safeConfigSummary(config),
        runId: flags.runId,
        runDirectoryAvailable,
        historyModified: false,
      }, null, 2));
      return;
    }
    if (flags.runId === null) throw new Error('run id required');
    await executePaidRun({ config, runId: flags.runId });
  } catch (error) {
    console.error(`blind-next rejected: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
