import { describe, expect, it } from 'vitest';
import { currentModelMode } from '../../../apps/web/src/components/ModelModeIndicator';
import { parseLlm } from '../../../apps/web/src/api';

describe('current model mode indicator', () => {
  it('uses the mode returned by the runtime', () => {
    expect(currentModelMode(parseLlm({ mode: 'mock' }), null)).toBe('mock');
    expect(currentModelMode(parseLlm({ mode: 'live' }), null)).toBe('live');
  });
  it('does not claim a current mode while loading, after a failed refresh, or for an unknown value', () => {
    expect(currentModelMode(null, null)).toBe('unknown');
    expect(currentModelMode(parseLlm({ mode: 'live' }), 'offline')).toBe('unknown');
    expect(currentModelMode(parseLlm({ mode: 'future-mode' }), null)).toBe('unknown');
  });
});
