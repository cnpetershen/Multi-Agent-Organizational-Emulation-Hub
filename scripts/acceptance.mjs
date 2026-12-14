import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';
import { collectFacts, reportFromFacts } from './doctor.mjs';
import { pickFreePort } from './ports.mjs';
import { startLocalStack, waitForHttp } from './local-stack.mjs';
import { pnpmInvocation } from './lib/pnpm.mjs';
import { logLine, runLogged } from './lib/logged-process.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const flags = new Set(process.argv.slice(2));
const allowedFlags = new Set(['--preflight', '--keep-going', '--json', '--no-install', '--help', '-h']);
const unknownFlags = [...flags].filter((flag) => !allowedFlags.has(flag));
if (unknownFlags.length > 0 || flags.has('--help') || flags.has('-h')) {
  if (unknownFlags.length > 0) {
    console.error(`Unknown option: ${unknownFlags.join(', ')}`);
    process.exitCode = 2;
  }
  console.log(`Usage: pnpm verify [options]

Runs the real local acceptance chain against the current checkout:
  environment preflight -> typecheck -> tracked-source lint -> architecture ->
  unit tests -> integration tests (preview isolated) -> acceptance tests ->
  simulation tests -> build -> isolated API + Web smoke.

Options:
  --preflight   Only run the environment preflight and write its report.
  --keep-going  Continue independent steps after a failure (startup still needs a passed build).
  --json        Write the final machine-readable report to stdout.
  --no-install  Never run pnpm install; report missing dependencies as a preflight failure.
  --help        Show this help.

Environment:
  MAOEH_ACCEPTANCE_OUT  override the report base directory (default .maoeh/acceptance).

Limitations: this command forces MAOEH_LLM_MODE=mock. It does not call live models,
does not run the browser E2E scripts, and does not verify the disabled G1.3 executor.`);
  process.exit();
}

const preflightOnly = flags.has('--preflight');
const keepGoing = flags.has('--keep-going');
const jsonOutput = flags.has('--json');
const autoInstall = !flags.has('--no-install');
const safeEnv = { ...process.env, MAOEH_LLM_MODE: 'mock', MAOEH_LLM_API_KEY: '' };

const stamp = new Date().toISOString().replace(/[:.]/gu, '-');
const reportBase = process.env.MAOEH_ACCEPTANCE_OUT === undefined
  ? join(ROOT, '.maoeh', 'acceptance')
  : resolve(ROOT, process.env.MAOEH_ACCEPTANCE_OUT);
const runDir = join(reportBase, `${stamp}-${process.pid}`);
mkdirSync(runDir, { recursive: true });

function relativePath(path) {
  return relative(ROOT, path).replaceAll('\\', '/');
}

function gitValue(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function tail(path, lines = 40) {
  if (!existsSync(path)) return '';
  const all = readFileSync(path, 'utf8').split(/\r?\n/u);
  return all.slice(Math.max(0, all.length - lines)).join('\n');
}

const report = {
  schemaVersion: 1,
  command: 'pnpm verify',
  startedAt: new Date().toISOString(),
  endedAt: null,
  status: 'failed',
  baseline: {
    gitHead: gitValue(['rev-parse', 'HEAD']),
    trackedChanges: (gitValue(['status', '--porcelain', '--untracked-files=no']) ?? '').split(/\r?\n/u).filter(Boolean).length,
  },
  environment: {
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
  },
  modelPolicy: { mode: 'mock', liveCalls: 'not_run', apiKeyPassedToChildren: false },
  limitations: [
    'Real (live) model calls are intentionally not run; acceptance forces MAOEH_LLM_MODE=mock.',
    'Browser E2E scripts and the disabled G1.3 isolated acceptance executor are not run.',
    'The startup smoke uses a temporary state directory and explicit free loopback ports; it never stops existing services.',
  ],
  steps: [],
};

function writeReport() {
  report.endedAt = new Date().toISOString();
  writeFileSync(join(runDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
}

let stepNumber = 0;
async function runStep(id, title, fn) {
  stepNumber += 1;
  const startedAt = new Date().toISOString();
  const started = Date.now();
  const logPath = join(runDir, `${String(stepNumber).padStart(2, '0')}-${id}.log`);
  if (!jsonOutput) console.log(`\n[RUN ] ${title}`);
  try {
    const details = await fn(logPath);
    const record = {
      id, title, status: 'passed', startedAt, durationMs: Date.now() - started,
      logPath: relativePath(logPath), ...(details === undefined ? {} : { details }),
    };
    report.steps.push(record);
    writeReport();
    if (!jsonOutput) console.log(`[PASS] ${title} (${String(record.durationMs)} ms)`);
    return true;
  } catch (error) {
    const record = {
      id, title, status: 'failed', startedAt, durationMs: Date.now() - started,
      logPath: relativePath(logPath), message: error instanceof Error ? error.message : String(error),
      exitCode: typeof error?.exitCode === 'number' ? error.exitCode : null,
    };
    report.steps.push(record);
    writeReport();
    if (!jsonOutput) {
      console.log(`[FAIL] ${title}: ${record.message}`);
      const output = tail(logPath);
      if (output !== '') console.log(`--- ${relativePath(logPath)} (tail) ---\n${output}`);
    }
    return false;
  }
}

function recordSkipped(id, title, reason) {
  report.steps.push({ id, title, status: 'skipped', reason });
}

async function runPnpmStep(id, title, args) {
  return runStep(id, title, async (logPath) => {
    logLine(logPath, `$ pnpm ${args.join(' ')}`);
    const invocation = pnpmInvocation(args);
    const result = await runLogged(invocation.command, invocation.args, { cwd: ROOT, env: safeEnv }, logPath);
    if (result.error !== null) throw new Error(`failed to start pnpm: ${result.error.message}`);
    if (result.code !== 0) {
      const error = new Error(`pnpm ${args.join(' ')} exited with code ${String(result.code)}`);
      error.exitCode = result.code;
      throw error;
    }
    return { command: `pnpm ${args.join(' ')}`, exitCode: result.code };
  });
}

async function runTrackedLint(logPath) {
  const listed = execFileSync('git', ['ls-files', '-z', '--', '*.ts', '*.tsx', '*.js', '*.mjs', '*.cjs'], {
    cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  });
  const files = listed.split('\0').filter(Boolean);
  if (files.length === 0) throw new Error('no tracked source files to lint');
  const eslintBin = join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
  if (!existsSync(eslintBin)) throw new Error('ESLint is not installed; run pnpm install --frozen-lockfile first.');
  const batchSize = 120;
  const batches = [];
  for (let index = 0; index < files.length; index += batchSize) batches.push(files.slice(index, index + batchSize));
  logLine(logPath, `# tracked source files: ${String(files.length)}; batches: ${String(batches.length)}`);
  for (const batch of batches) {
    const result = await runLogged(process.execPath, [eslintBin, ...batch], { cwd: ROOT, env: safeEnv }, logPath);
    if (result.error !== null) throw new Error(`failed to start ESLint: ${result.error.message}`);
    if (result.code !== 0) {
      const error = new Error(`tracked-source ESLint exited with code ${String(result.code)}`);
      error.exitCode = result.code;
      throw error;
    }
  }
  return { files: files.length, batches: batches.length, scope: 'tracked source files only' };
}

async function runStartup(logPath) {
  const apiPort = await pickFreePort();
  let webPort = await pickFreePort();
  while (webPort === apiPort) webPort = await pickFreePort();
  const apiLogPath = join(runDir, 'startup-api.log');
  const webLogPath = join(runDir, 'startup-web.log');
  const stack = startLocalStack({ root: ROOT, apiPort, webPort, apiLogPath, webLogPath });
  const apiUrl = `http://127.0.0.1:${String(apiPort)}`;
  const webUrl = `http://127.0.0.1:${String(webPort)}`;
  try {
    await waitForHttp(`${apiUrl}/api/llm`, { label: 'isolated API /api/llm', processEntry: stack.api });
    await waitForHttp(`${webUrl}/`, { label: 'isolated Web console', processEntry: stack.web });

    const apiLlmResponse = await fetch(`${apiUrl}/api/llm`);
    const apiLlm = await apiLlmResponse.json();
    if (apiLlmResponse.status !== 200 || apiLlm?.mode !== 'mock') {
      throw new Error(`API did not start in explicit mock mode: status=${String(apiLlmResponse.status)} mode=${String(apiLlm?.mode)}`);
    }
    const proxyResponse = await fetch(`${webUrl}/api/llm`);
    const proxyLlm = await proxyResponse.json();
    if (proxyResponse.status !== 200 || proxyLlm?.mode !== 'mock') {
      throw new Error(`Web proxy did not reach the mock API: status=${String(proxyResponse.status)} mode=${String(proxyLlm?.mode)}`);
    }
    const page = await fetch(`${webUrl}/`, { headers: { accept: 'text/html' } });
    const pageBody = await page.text();
    if (page.status !== 200 || !pageBody.toLowerCase().includes('<!doctype html')) {
      throw new Error(`Web console did not return an HTML document: status=${String(page.status)}`);
    }
    const snapshot = await fetch(`${webUrl}/api/snapshot`);
    if (snapshot.status !== 200) throw new Error(`Web proxy /api/snapshot returned ${String(snapshot.status)}`);
    const snapshotBody = await snapshot.json();
    if (typeof snapshotBody?.company?.id !== 'string' || snapshotBody.company.id === '') {
      throw new Error('Web proxy /api/snapshot did not return the active company');
    }

    const details = {
      apiUrl, webUrl, apiPort, webPort,
      apiMode: apiLlm.mode, webProxyMode: proxyLlm.mode,
      snapshotCompanyId: snapshotBody.company.id,
      logs: [relativePath(apiLogPath), relativePath(webLogPath)],
    };
    logLine(logPath, JSON.stringify(details, null, 2));
    return details;
  } catch (error) {
    logLine(logPath, `startup failure: ${error instanceof Error ? error.message : String(error)}`);
    logLine(logPath, `--- API log tail ---\n${tail(apiLogPath)}`);
    logLine(logPath, `--- Web log tail ---\n${tail(webLogPath)}`);
    throw error;
  } finally {
    await stack.stop();
  }
}

async function main() {
  let failed = false;
  let buildFailed = false;

  if (!preflightOnly && autoInstall) {
    const before = await collectFacts();
    if (before.workspacePresent && !before.dependenciesPresent) {
      const installed = await runPnpmStep('install', 'Install dependencies', ['install', '--frozen-lockfile']);
      if (!installed) {
        failed = true;
        if (!keepGoing) {
          report.status = 'failed';
          process.exitCode = 1;
          return;
        }
      }
    }
  }

  const preflightOk = await runStep('preflight', 'Environment preflight', async (logPath) => {
    const facts = await collectFacts();
    const environmentReport = reportFromFacts(facts);
    report.preflight = environmentReport;
    logLine(logPath, JSON.stringify(environmentReport, null, 2));
    if (!environmentReport.ok) {
      const failures = environmentReport.checks.filter((check) => check.status === 'fail').map((check) => check.message);
      throw new Error(`environment preflight failed: ${failures.join('; ')}`);
    }
    return { warnings: environmentReport.checks.filter((check) => check.status === 'warn').map((check) => check.message) };
  });
  if (!preflightOk) failed = true;
  if (preflightOnly) {
    report.status = failed ? 'failed' : 'passed';
    if (failed) process.exitCode = 1;
    return;
  }

  const actions = [
    { id: 'typecheck', title: 'Typecheck all workspace packages', run: () => runPnpmStep('typecheck', 'Typecheck all workspace packages', ['typecheck']) },
    { id: 'lint', title: 'Lint tracked source files', run: () => runStep('lint', 'Lint tracked source files', runTrackedLint) },
    { id: 'architecture', title: 'Architecture guards and dependency-cruiser', run: () => runPnpmStep('architecture', 'Architecture guards and dependency-cruiser', ['architecture:check']) },
    { id: 'unit', title: 'Unit tests', run: () => runPnpmStep('unit', 'Unit tests', ['test:unit']) },
    { id: 'integration', title: 'Integration tests (preview test isolated)', run: () => runPnpmStep('integration', 'Integration tests (preview test isolated)', ['test:integration']) },
    { id: 'acceptance', title: 'Acceptance runtime tests', run: () => runPnpmStep('acceptance', 'Acceptance runtime tests', ['test:acceptance']) },
    { id: 'simulation', title: 'Simulation tests', run: () => runPnpmStep('simulation', 'Simulation tests', ['test:simulation']) },
    { id: 'build', title: 'Build API and Web', run: () => runPnpmStep('build', 'Build API and Web', ['build']) },
    { id: 'startup', title: 'Isolated API + Web startup smoke', run: () => runStep('startup', 'Isolated API + Web startup smoke', runStartup) },
  ];

  for (const action of actions) {
    if ((failed || !preflightOk) && !keepGoing) {
      recordSkipped(action.id, action.title, 'previous step failed');
      continue;
    }
    if (action.id === 'startup' && buildFailed) {
      recordSkipped(action.id, action.title, 'build failed');
      continue;
    }
    const ok = await action.run();
    if (!ok) {
      failed = true;
      if (action.id === 'build') buildFailed = true;
    }
  }
  report.status = report.steps.some((step) => step.status === 'failed') ? 'failed' : 'passed';
  if (report.status !== 'passed') process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  report.status = 'failed';
  report.error = error instanceof Error ? { message: error.message, stack: error.stack ?? null } : { message: String(error) };
  process.exitCode = 1;
  if (!jsonOutput) console.error(`Acceptance aborted: ${report.error.message}`);
} finally {
  writeReport();
  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nAcceptance ${report.status.toUpperCase()}: ${report.steps.filter((step) => step.status === 'passed').length} passed, ${report.steps.filter((step) => step.status === 'failed').length} failed, ${report.steps.filter((step) => step.status === 'skipped').length} skipped.`);
    console.log(`Report: ${relativePath(join(runDir, 'report.json'))}`);
    console.log('Model mode: mock (explicit; no live API calls). Browser E2E and G1.3 executor are not run.');
  }
}
