import { existsSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { startLocalStack, waitForHttp } from './local-stack.mjs';
import { runLogged } from './lib/logged-process.mjs';
import { pnpmInvocation } from './lib/pnpm.mjs';
import { pickFreePort } from './ports.mjs';

const ROOT = process.cwd();
const flags = new Set(process.argv.slice(2));
const allowedFlags = new Set(['--no-build', '--check', '--help', '-h']);
const unknownFlags = [...flags].filter((flag) => !allowedFlags.has(flag));
if (unknownFlags.length > 0 || flags.has('--help') || flags.has('-h')) {
  if (unknownFlags.length > 0) {
    console.error(`Unknown option: ${unknownFlags.join(', ')}`);
    process.exitCode = 2;
  }
  console.log(`Usage: pnpm start:isolated [--no-build] [--check]

Builds the workspace, then starts the API and Web console on free loopback ports.
Existing services on 3001/5173 are left untouched. Model mode is forced to mock and
all company state is written to a temporary directory removed on exit.
--check verifies both endpoints and stops instead of waiting for Ctrl+C.

Environment:
  MAOEH_API_PORT  preferred API port (default 3001)
  MAOEH_WEB_PORT  preferred Web port (default 5173)`);
  process.exit();
}

const noBuild = flags.has('--no-build');
const checkOnly = flags.has('--check');
const preferredApiPort = Number(process.env.MAOEH_API_PORT ?? 3001);
const preferredWebPort = Number(process.env.MAOEH_WEB_PORT ?? 5173);

if (!noBuild) {
  const invocation = pnpmInvocation(['build']);
  const build = await runLogged(invocation.command, invocation.args, { cwd: ROOT, env: process.env });
  if (build.code !== 0 || build.error !== null) {
    console.error('Build failed; not starting the isolated stack.');
    process.exit(build.code ?? 1);
  }
}

if (!existsSync(join(ROOT, 'apps', 'api', 'dist', 'index.js'))) {
  console.error('API build is missing. Run `pnpm build` or omit --no-build.');
  process.exit(1);
}

const apiPort = await pickFreePort({ preferred: preferredApiPort });
let webPort = await pickFreePort({ preferred: preferredWebPort });
while (webPort === apiPort) webPort = await pickFreePort();

const stack = startLocalStack({ root: ROOT, apiPort, webPort });
const apiUrl = `http://127.0.0.1:${String(apiPort)}`;
const webUrl = `http://127.0.0.1:${String(webPort)}`;

try {
  await waitForHttp(`${apiUrl}/api/llm`, { label: 'isolated API', processEntry: stack.api });
  await waitForHttp(`${webUrl}/`, { label: 'isolated Web console', processEntry: stack.web });
  if (apiPort !== preferredApiPort) console.log(`API preferred port ${String(preferredApiPort)} unavailable; using ${String(apiPort)}.`);
  if (webPort !== preferredWebPort) console.log(`Web preferred port ${String(preferredWebPort)} unavailable; using ${String(webPort)}.`);
  console.log(`API: ${apiUrl}`);
  console.log(`Web: ${webUrl}`);
  console.log('Model mode: mock (explicit; no live API calls).');
  console.log(`Temporary state: ${stack.stateDir} (removed on exit).`);
  console.log('Existing services on other ports are untouched.');
  if (checkOnly) {
    console.log('Isolated start check passed; stopping the temporary services.');
    await stack.stop();
    process.exit(0);
  }
  console.log('Press Ctrl+C to stop.');
} catch (error) {
  console.error(`Isolated stack did not start: ${error instanceof Error ? error.message : String(error)}`);
  await stack.stop();
  process.exit(1);
}

let exitCode = 0;
const signal = new Promise((resolve) => {
  process.once('SIGINT', () => resolve('SIGINT'));
  process.once('SIGTERM', () => resolve('SIGTERM'));
});
const firstExit = Promise.race([
  stack.api.done.then((result) => ({ who: 'API', ...result })),
  stack.web.done.then((result) => ({ who: 'Web', ...result })),
]);
const outcome = await Promise.race([
  signal.then((name) => ({ kind: 'signal', name })),
  firstExit.then((result) => ({ kind: 'exit', ...result })),
]);
if (outcome.kind === 'exit') {
  exitCode = 1;
  console.error(`${outcome.who} exited unexpectedly (code ${String(outcome.code ?? 'none')}).`);
} else {
  console.log(`\n${outcome.name} received; stopping isolated services.`);
}
await stack.stop();
process.exitCode = exitCode;
