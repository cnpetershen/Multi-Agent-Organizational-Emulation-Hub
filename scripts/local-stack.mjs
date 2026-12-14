import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { spawnLogged } from './lib/logged-process.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Start an isolated API + Vite development server on explicit loopback ports.
 * The state directory is redirected to a temporary directory so the operator's real
 * companies, event log, planning store and sandbox sessions are never touched.
 */
export function startLocalStack({ root, apiPort, webPort, stateDir, apiLogPath, webLogPath, env = {} }) {
  const apiEntry = join(root, 'apps', 'api', 'dist', 'index.js');
  const viteEntry = join(root, 'apps', 'web', 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(apiEntry)) throw new Error('API build is missing; run pnpm build first.');
  if (!existsSync(viteEntry)) throw new Error('Vite is not installed; run pnpm install --frozen-lockfile first.');

  const ownedStateDir = stateDir === undefined;
  const actualStateDir = stateDir ?? mkdtempSync(join(tmpdir(), 'maoeh-local-stack-'));
  const baseEnv = {
    ...process.env,
    ...env,
    // Acceptance and the isolated launcher must never make live model calls or touch real state.
    MAOEH_LLM_MODE: 'mock',
    MAOEH_LLM_API_KEY: '',
    MAOEH_EVENT_LOG: join(actualStateDir, 'events.jsonl'),
    MAOEH_OWNERSHIP: join(actualStateDir, 'companies.json'),
    LOCALAPPDATA: actualStateDir,
    XDG_STATE_HOME: actualStateDir,
  };
  const apiEnv = { ...baseEnv, PORT: String(apiPort) };
  // Vite's proxy target is resolved from process.env.PORT when vite.config.ts loads.
  const webEnv = { ...baseEnv, PORT: String(apiPort) };

  const api = spawnLogged(process.execPath, [apiEntry], { cwd: root, env: apiEnv }, apiLogPath ?? null);
  const web = spawnLogged(
    process.execPath,
    [viteEntry, '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
    { cwd: join(root, 'apps', 'web'), env: webEnv },
    webLogPath ?? null,
  );

  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await Promise.all([stopChild(api), stopChild(web)]);
    if (ownedStateDir) rmSync(actualStateDir, { recursive: true, force: true });
  };

  return { apiPort, webPort, stateDir: actualStateDir, api, web, stop };
}

async function stopChild(entry, timeoutMs = 5_000) {
  if (entry.child.exitCode !== null || entry.child.signalCode !== null) return;
  entry.child.kill();
  const timedOut = await Promise.race([
    entry.done.then(() => false),
    sleep(timeoutMs).then(() => true),
  ]);
  if (!timedOut) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(entry.child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    entry.child.kill('SIGKILL');
  }
  await entry.done;
}

export async function waitForHttp(url, { label = url, timeoutMs = 45_000, processEntry } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (processEntry !== undefined && processEntry.child.exitCode !== null) {
      throw new Error(`${label} exited early with code ${String(processEntry.child.exitCode)}; see ${processEntry.logPath ?? 'process output'}`);
    }
    try {
      const response = await fetch(url, {
        headers: { connection: 'close' },
        signal: AbortSignal.timeout(3_000),
      });
      await response.arrayBuffer();
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label} (${url})`);
    await sleep(200);
  }
}
