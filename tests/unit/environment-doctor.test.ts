import { execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { probePort, reportFromFacts } from '../../scripts/doctor.mjs';

const facts = {
  nodeVersion: '22.1.0', pnpmVersion: '9.15.9', requiredPnpm: '9.15.9',
  workspacePresent: true, dependenciesPresent: true, envFilePresent: false, inheritedModelMode: null,
  ports: { API: { number: 3001, state: 'available' }, Web: { number: 5173, state: 'available' } },
};

describe('environment doctor', () => {
  it('blocks unsupported Node or missing dependencies, and warns without terminating occupied services', () => {
    expect(reportFromFacts(facts).ok).toBe(true);
    expect(reportFromFacts({ ...facts, nodeVersion: '20.0.0' }).ok).toBe(false);
    const missingDependencies = reportFromFacts({ ...facts, dependenciesPresent: false });
    expect(missingDependencies.ok).toBe(false);
    expect(missingDependencies.checks.find((check: { id: string }) => check.id === 'dependencies')?.action)
      .toContain('pnpm install --frozen-lockfile');
    expect(reportFromFacts({ ...facts, workspacePresent: false }).ok).toBe(false);
    expect(reportFromFacts({ ...facts, pnpmVersion: '10.0.0' }).ok).toBe(false);
    const occupied = reportFromFacts({ ...facts, ports: { API: { number: 3001, state: 'occupied' } } });
    expect(occupied.ok).toBe(true);
    expect(occupied.checks.find((check: { id: string }) => check.id === 'port-API')?.status).toBe('warn');
  });

  it('detects a port occupied by an actual local listener', async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (address === null || typeof address === 'string') throw new Error('missing listener port');
      expect(await probePort(address.port)).toBe('occupied');
    } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
  });

  it('produces JSON without disclosing the configured secret', () => {
    const secret = 'doctor-secret-do-not-print';
    const output = execFileSync(process.execPath, ['scripts/doctor.mjs', '--json'], {
      cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, MAOEH_LLM_API_KEY: secret },
    });
    expect(output).not.toContain(secret);
    expect(JSON.parse(output)).toHaveProperty('checks');
  });
});
