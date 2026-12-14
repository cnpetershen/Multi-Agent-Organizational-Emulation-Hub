import { spawn } from 'node:child_process';
import { appendFileSync, createWriteStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Start one child process and optionally capture both output streams into a log file.
 * Without a log path the child inherits stdout/stderr, which is what the interactive launcher uses.
 */
export function spawnLogged(command, args, options = {}, logPath = null) {
  let log = null;
  if (logPath !== null) {
    mkdirSync(dirname(logPath), { recursive: true });
    log = createWriteStream(logPath, { flags: 'a' });
  }
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    stdio: log === null ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'],
    windowsHide: options.windowsHide ?? true,
  });

  if (log !== null) {
    const write = (chunk) => {
      log.write(chunk);
      options.onOutput?.(chunk);
    };
    child.stdout?.on('data', write);
    child.stderr?.on('data', write);
  }

  const done = new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (log === null) resolve(result);
      else log.end(() => resolve(result));
    };
    child.once('error', (error) => {
      if (log !== null) log.write(`\n[spawn error] ${error.message}\n`);
      finish({ code: null, signal: null, error });
    });
    child.once('exit', (code, signal) => finish({ code, signal, error: null }));
  });

  return { child, done, logPath };
}

export async function runLogged(command, args, options = {}, logPath = null) {
  const startedAt = Date.now();
  const processEntry = spawnLogged(command, args, options, logPath);
  const result = await processEntry.done;
  return { ...result, durationMs: Date.now() - startedAt, logPath };
}

export function logLine(logPath, line) {
  mkdirSync(dirname(logPath), { recursive: true });
  appendFileSync(logPath, `${line}\n`);
}
