import type { CompanyId, EmployeeId, OrgEvent } from '@maoeh/shared-types';
import type { Task, TaskService } from '@maoeh/task-system';
import { z } from 'zod';

export const MEMORY_RECORDED = 'Runtime.MemoryRecorded';
export const TASK_MEMORY_RESOURCE = 'runtime:task-memory';
export const memoryRecordedSchema = z.strictObject({ taskId: z.string().regex(/^task-[1-9][0-9]*$/) });

export function isOwnedCompletion(task: Task | null, companyId: CompanyId, employeeId: EmployeeId): boolean {
  return task?.companyId === companyId && task.status === 'completed' && task.result?.producedBy === employeeId;
}

export function createTaskMemory(companyId: CompanyId, tasks: TaskService) {
  const recorded = new Map<EmployeeId, Set<string>>();
  return {
    project(events: readonly OrgEvent[]) {
      for (const event of events) {
        if (event.companyId !== companyId || event.type !== MEMORY_RECORDED ||
            event.actorKind !== 'employee' || event.actorId === null ||
            event.subjectType !== 'employee' || event.actorId !== event.subjectId) continue;
        const payload = memoryRecordedSchema.safeParse(event.payload);
        if (!payload.success) continue;
        const employeeId = event.actorId as EmployeeId;
        const ids = recorded.get(employeeId) ?? new Set<string>();
        ids.add(payload.data.taskId);
        recorded.set(employeeId, ids);
      }
    },
    has(employeeId: EmployeeId, taskId: string) {
      return recorded.get(employeeId)?.has(taskId) ?? false;
    },
    context(employeeId: EmployeeId, focusTaskId: string | null) {
      const ids = recorded.get(employeeId);
      const recent = ids === undefined ? [] : Array.from(ids).reverse()
        .filter((id) => isOwnedCompletion(tasks.get(id), companyId, employeeId));
      if (focusTaskId !== null && recent.includes(focusTaskId)) {
        recent.splice(recent.indexOf(focusTaskId), 1);
        recent.unshift(focusTaskId);
      }
      const eligible = tasks.all().filter((task) =>
        isOwnedCompletion(task, companyId, employeeId) && !ids?.has(task.taskId),
      ).slice(-3).reverse().map((task) => task.taskId);
      return { completedTaskMemory: recent.slice(0, 3), reflectionCandidates: eligible };
    },
  };
}
