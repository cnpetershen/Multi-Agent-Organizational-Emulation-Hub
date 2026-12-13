import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePreview } from '../../../apps/web/src/preview-hook';

const webRequire = createRequire(new URL('../../../apps/web/package.json', import.meta.url));
const { createElement } = webRequire('react') as typeof import('../../../apps/web/node_modules/@types/react');
const { renderToString } = webRequire('react-dom/server') as typeof import('../../../apps/web/node_modules/@types/react-dom/server');

afterEach(() => vi.unstubAllGlobals());

describe('preview UI safety', () => {
  it('neither starts automatically nor sends a start request from its controls', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    function Probe() {
      const preview = usePreview('task-1', 0);
      preview.start(); preview.rerun(); preview.stop(); preview.reload();
      expect(preview.status).toMatchObject({ available: false, previewUrl: null });
      return createElement('p', null, preview.status?.error);
    }
    expect(renderToString(createElement(Probe))).not.toBe('');
    expect(fetch).not.toHaveBeenCalled();
  });
});
