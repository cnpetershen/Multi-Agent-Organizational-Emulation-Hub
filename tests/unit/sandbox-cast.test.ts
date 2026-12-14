import type { Simulation } from '@maoeh/kernel';
import { describe, expect, it } from 'vitest';
import { SandboxError, castSession } from '../../apps/api/src/sandbox-session';

function simulationWithEmployees(count: number): Simulation {
  const employees = Array.from({ length: count }, (_, index) => ({
    id: `employee-${String(index)}`,
    positionId: `position-${String(index)}`,
  }));
  const positions = employees.map((employee, index) => ({
    id: employee.positionId,
    title: `Title ${String(index)}`,
    capabilities: [],
    reportsToPositionId: index === 0 ? null : 'position-0',
  }));
  const agents = new Map(employees.map((employee, index) => [
    employee.id,
    { definition: { identity: { name: `Employee ${String(index)}` }, responsibilities: [] } },
  ]));
  return {
    organization: { company: { name: 'Tiny' }, employees, positions },
    agents,
  } as unknown as Simulation;
}

describe('sandbox cast independence', () => {
  it('keeps the legacy fallback for open discussion', () => {
    const cast = castSession(simulationWithEmployees(3));
    expect(cast).toHaveLength(4);
    expect(new Set(cast.map((entry) => entry.candidate.employeeId)).size).toBe(3);
  });

  it('refuses duplicate roles when independent review is requested', () => {
    expect(() => castSession(simulationWithEmployees(3), { requireFourDistinct: true }))
      .toThrow(SandboxError);
    const cast = castSession(simulationWithEmployees(4), { requireFourDistinct: true });
    expect(new Set(cast.map((entry) => entry.candidate.employeeId)).size).toBe(4);
    expect(cast.map((entry) => entry.role)).toEqual(['proposer', 'challenger', 'defender', 'evaluator']);
  });
});
