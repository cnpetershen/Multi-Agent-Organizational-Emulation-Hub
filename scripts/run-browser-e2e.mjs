import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';
import { randomUUID } from 'node:crypto';

const DEFAULT_TIMEOUT_MS = 180_000;
const DEFAULT_ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_SCRIPT = path.join(DEFAULT_ROOT, 'tests', 'e2e', 'console-loop.mjs');
const DEFAULT_REPORT_ROOT = path.join(DEFAULT_ROOT, '.maoeh', 'audit', 'browser');

const CONSOLE_PHASES = new Map([
  ['[setup] waiting for API and console', 'startup'],
  ['[1] loading the console', 'load_console'],
  ['[2] Start Work with the runtime held for the operator', 'start_work'],
  ['[3] the brief is submitted and decomposed into work items', 'submit_brief'],
  ['[4] the Chief Officer is instructed from inside its own record (§5.7)', 'instruct_officer'],
  ['[5] the held runtime is stepped until the approval gate opens', 'open_approval'],
  ['[6] the operator approves', 'approve_work'],
  ['[7] the company finishes the work', 'complete_work'],
  ['[6c] M1.3 agent management: create an agent, read its record, archive it', 'manage_agent'],
  ['[6g] M1.5 delivery centre: the CEO workspace opens a task delivery page', 'view_delivery'],
  ['[6i] the delivery centre switches to Chinese', 'switch_language'],
  ['[7] every one of the eleven pages renders from the real snapshot', 'verify_pages'],
]);

function stopTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

function classifyFailure({ timedOut, spawnError, exitCode, output }) {
  if (timedOut) return { status: 'timed_out', errorCategory: 'wall_clock_timeout' };
  if (spawnError) return { status: 'exception', errorCategory: 'runner_spawn_error' };
  if (exitCode === 0) return { status: 'passed', errorCategory: null };
  if (/Chrome not found|no bindable|browser executable|devtools.*failed/i.test(output)) {
    return { status: 'unavailable', errorCategory: 'browser_unavailable' };
  }
  if (/SyntaxError|ReferenceError|TypeError|UnhandledPromiseRejection|uncaught exception/i.test(output)) {
    return { status: 'exception', errorCategory: 'scenario_exception' };
  }
  return { status: 'failed', errorCategory: 'scenario_assertion' };
}

/** Execute the trusted MAOEH console browser scenario and persist a reviewable report. */
export async function runBrowserE2e({
  root = DEFAULT_ROOT,
  script = DEFAULT_SCRIPT,
  reportRoot = DEFAULT_REPORT_ROOT,
  scenario = 'console-loop',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  env = {},
  commandArgs = [],
} = {}) {
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;
  const runDir = path.join(reportRoot, runId);
  await mkdir(runDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const started = Date.now();
  const logPath = path.join(runDir, 'runner.log');
  const reportPath = path.join(runDir, 'report.json');
  const artifactDir = path.join(runDir, 'artifacts');
  await mkdir(artifactDir, { recursive: true });
  const childEnv = {
    ...process.env,
    ...env,
    MAOEH_E2E_ARTIFACTS: artifactDir,
  };
  let child;
  let spawnError = null;
  let timedOut = false;
  try {
    child = spawn(process.execPath, [script, ...commandArgs], {
      cwd: root,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (cause) {
    spawnError = cause instanceof Error ? cause : new Error(String(cause));
  }
  // Retain at most a small tail per stream in memory for classification. Child text never
  // becomes a report field, even if it contains valid JSON or mimics a diagnostic message.
  const tails = ['', ''];
  let lastPhase = null;
  if (child) {
    for (const [index, stream] of [child.stdout, child.stderr].entries()) {
      stream?.setEncoding('utf8');
      let pending = '';
      stream?.on('data', (chunk) => {
        tails[index] = `${tails[index]}${chunk}`.slice(-16_384);
        if (index !== 0) return;
        const lines = `${pending}${chunk}`.split(/\r?\n/);
        pending = lines.pop().slice(-256);
        for (const line of lines) {
          const phase = CONSOLE_PHASES.get(line);
          if (phase !== undefined) lastPhase = phase;
        }
      });
    }
  }
  const exit = child
    ? await new Promise((resolve) => {
        let timer = setTimeout(() => {
          timedOut = true;
          stopTree(child);
        }, timeoutMs);
        child.once('error', (error) => { spawnError = error; });
        child.once('close', (code, signal) => {
          clearTimeout(timer);
          resolve({ code, signal });
        });
      })
    : { code: null, signal: null };
  const classification = classifyFailure({
    timedOut, spawnError, exitCode: exit.code, output: tails.join('\n'),
  });
  const failedStep = classification.status === 'passed' ? null : lastPhase;
  await writeFile(logPath, `status=${classification.status}\ncategory=${classification.errorCategory ?? 'none'}\nphase=${lastPhase ?? 'unknown'}\n`, 'utf8');
  const endedAt = new Date().toISOString();
  const report = {
    schemaVersion: 1,
    runId,
    scenario,
    status: classification.status,
    errorCategory: classification.errorCategory,
    failedStep,
    startedAt,
    endedAt,
    durationMs: Date.now() - started,
    exitCode: exit.code,
    signal: exit.signal,
    customBrowserExecutable: Boolean(childEnv.CHROME_PATH),
    runner: { command: 'node tests/e2e/console-loop.mjs', node: process.version },
    evidence: { directory: artifactDir, log: logPath },
    security: { trustedConsoleOnly: true, generatedProgramExecution: 'disabled', logRedaction: 'allowlist' },
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return { ...report, reportPath, logPath, artifactDir };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = await runBrowserE2e({
    timeoutMs: Number(process.env['MAOEH_E2E_TIMEOUT_MS'] ?? DEFAULT_TIMEOUT_MS),
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.status === 'passed' ? 0 : 1;
}
