import process from 'node:process';

/**
 * Build a cross-platform invocation for the repository's pnpm commands.
 * Windows cannot execute the `pnpm` shim with `spawn` directly, so it goes through cmd.exe.
 */
export function pnpmInvocation(args) {
  if (process.platform === 'win32') {
    return {
      command: process.env.ComSpec ?? 'cmd.exe',
      args: ['/d', '/s', '/c', 'pnpm', ...args],
    };
  }
  return { command: 'pnpm', args };
}
