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

/** Remove credentials, prompts, model responses and request bodies before persistence. */
export function redactSensitive(value) {
  return String(value)
    .replace(/(authorization\s*[:=]\s*bearer\s+)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/((?:api[_-]?key|token|secret|password|cookie)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/("(?:prompt|modelResponse|response|requestBody|payload)"\s*:\s*")[^"\\]*(")/gi, '$1[REDACTED]$2')
    .replace(/(prompt|model response|modelResponse|request body|requestBody)\s*[:=]\s*[^\r\n]+/gi, '$1: [REDACTED]');
}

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
  const chunks = [];
  if (child) {
    for (const stream of [child.stdout, child.stderr]) {
      stream?.setEncoding('utf8');
      stream?.on('data', (chunk) => { chunks.push(String(chunk)); });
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
  const output = redactSensitive(chunks.join(''));
  await writeFile(logPath, output, 'utf8');
  const classification = classifyFailure({ timedOut, spawnError, exitCode: exit.code, output });
  const failedStep = output.match(/\[fail\]\s*(.+)/i)?.[1]?.trim() ?? null;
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
    browserExecutable: childEnv.CHROME_PATH ?? null,
    runner: { command: 'node tests/e2e/console-loop.mjs', node: process.version },
    evidence: { directory: artifactDir, log: logPath },
    security: { trustedConsoleOnly: true, generatedProgramExecution: 'disabled', logRedaction: 'enabled' },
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
