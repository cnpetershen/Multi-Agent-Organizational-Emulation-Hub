/** A closed set of diagnostic events. Never pass user data, errors, prompts or responses. */
const EVENTS = {
  'api.listening': { level: 'log', fields: ['port'] },
  'api.runtime.persistent': { level: 'log', fields: ['events', 'employees'] },
  'api.runtime.memory': { level: 'warn', fields: [] },
  'api.runtime.persistence_failed': { level: 'warn', fields: [] },
  'api.sandbox.persistence_failed': { level: 'warn', fields: [] },
} as const;

export type SafeLogEvent = keyof typeof EVENTS;

/** Unknown fields and all strings, objects and errors are dropped at runtime. */
export function safeLog(event: SafeLogEvent, metadata?: unknown): void {
  if (!Object.prototype.hasOwnProperty.call(EVENTS, event)) return;
  const spec = EVENTS[event];
  const safe: Record<string, number> = {};
  if (typeof metadata === 'object' && metadata !== null && !Array.isArray(metadata)) {
    for (const key of spec.fields as readonly string[]) {
      const descriptor = Object.getOwnPropertyDescriptor(metadata, key);
      const value: unknown = descriptor !== undefined && 'value' in descriptor ? descriptor.value : undefined;
      if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000) {
        safe[key] = value;
      }
    }
  }
  console[spec.level](`[maoeh] ${event}`, safe);
}
