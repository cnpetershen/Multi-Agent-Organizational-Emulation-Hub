import { describe, expect, it, vi } from 'vitest';
import { safeLog, type SafeLogEvent } from '@maoeh/observability';

describe('safe diagnostic logging', () => {
  it('only emits catalogued events and numeric fields, discarding sensitive values', () => {
    const sink = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const metadata = { port: 3001, prompt: 'private prompt', response: 'private response', password: 'secret', events: 'private' };
      safeLog('api.listening', metadata);
      safeLog('api.runtime.persistent', { events: 'secret', employees: 3, nested: metadata });
      safeLog('secret unknown event' as SafeLogEvent, metadata);
      expect(sink.mock.calls).toEqual([
        ['[maoeh] api.listening', { port: 3001 }],
        ['[maoeh] api.runtime.persistent', { employees: 3 }],
      ]);
    } finally { sink.mockRestore(); }
  });

  it('does not evaluate metadata getters or serialize exceptions', () => {
    const sink = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const info = vi.spyOn(console, 'log').mockImplementation(() => {});
    const dangerous = { get port(): never { throw new Error('private'); } };
    try {
      safeLog('api.sandbox.persistence_failed', new Error('private'));
      safeLog('api.runtime.memory', dangerous);
      safeLog('api.listening', dangerous);
      expect(sink.mock.calls).toEqual([
        ['[maoeh] api.sandbox.persistence_failed', {}],
        ['[maoeh] api.runtime.memory', {}],
      ]);
      expect(info).toHaveBeenCalledWith('[maoeh] api.listening', {});
    } finally { sink.mockRestore(); info.mockRestore(); }
  });
});
