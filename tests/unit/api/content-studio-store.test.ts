import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createContentStudioStore } from '../../../apps/api/src/content-studio-store';

const result = {
  provenance: 'mock' as const,
  provider: null,
  model: null,
  source: 'launch brief',
  calls: 1,
  assets: [{ platform: 'douyin' as const, name: '抖音', kind: '口播脚本', text: 'hook' }],
};

describe('content studio store', () => {
  it('persists generated assets and appends review history', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'maoeh-studio-')), 'assets.json');
    const store = createContentStudioStore({ path });
    const saved = store.save(result);
    expect(store.list()).toHaveLength(1);
    const reviewed = store.review(saved.id, 'douyin', 'approved', 'alice', 'looks good');
    expect(reviewed?.status).toBe('approved');
    expect(reviewed?.reviews).toEqual([
      expect.objectContaining({ platform: 'douyin', decision: 'approved', reviewer: 'alice', note: 'looks good' }),
    ]);
    const reopened = createContentStudioStore({ path });
    expect(reopened.list()[0]?.status).toBe('approved');
    const edited = store.update(saved.id, [{ ...result.assets[0], text: 'edited copy' }]);
    expect(edited?.status).toBe('draft');
    expect(edited?.assets[0]?.text).toBe('edited copy');
    expect(JSON.parse(readFileSync(path, 'utf8')).records[0].id).toBe(saved.id);

  });

  it('returns null for unknown review ids', () => {
    expect(createContentStudioStore({ path: null }).review('missing', 'douyin', 'rejected', 'operator')).toBeNull();
  });
});
