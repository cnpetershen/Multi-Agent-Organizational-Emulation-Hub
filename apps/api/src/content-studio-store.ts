import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ContentAsset, ContentPlatform, ContentProvenance, ContentStudioResult } from './content-studio.js';

export type ContentReviewDecision = 'approved' | 'rejected';

export interface ContentReview {
  readonly platform: ContentPlatform;
  readonly decision: ContentReviewDecision;
  readonly reviewer: string;
  readonly note: string | null;
  readonly at: string;
}

export interface ContentStudioRecord {
  readonly id: string;
  readonly source: string;
  readonly provenance: ContentProvenance;
  readonly provider: string | null;
  readonly model: string | null;
  readonly assets: readonly ContentAsset[];
  readonly calls: number;
  readonly status: 'draft' | ContentReviewDecision;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly reviews: readonly ContentReview[];
}

export interface ContentStudioStore {
  save(result: ContentStudioResult): ContentStudioRecord;
  list(limit?: number): readonly ContentStudioRecord[];
  update(id: string, assets: readonly ContentAsset[]): ContentStudioRecord | null;
  review(id: string, platform: ContentPlatform, decision: ContentReviewDecision, reviewer: string, note?: string): ContentStudioRecord | null;
}

interface PersistedContentStudio {
  readonly version: 1;
  readonly records: readonly ContentStudioRecord[];
}

function readRecords(path: string | null): ContentStudioRecord[] {
  if (path === null || !existsSync(path)) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<PersistedContentStudio>;
    return parsed.version === 1 && Array.isArray(parsed.records) ? [...parsed.records] : [];
  } catch {
    return [];
  }
}

function writeRecords(path: string | null, records: readonly ContentStudioRecord[]): void {
  if (path === null) return;
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, JSON.stringify({ version: 1, records }, null, 2), 'utf8');
  renameSync(temporary, path);
}

function cleanNote(value: string | undefined): string | null {
  const note = typeof value === 'string' ? value.trim() : '';
  return note === '' ? null : note.slice(0, 2_000);
}

export function createContentStudioStore(options: { readonly path?: string | null } = {}): ContentStudioStore {
  const path = options.path ?? null;
  const records = readRecords(path);
  let sequence = records.length;
  const save = (): void => writeRecords(path, records);

  return {
    save(result) {
      const now = new Date().toISOString();
      sequence += 1;
      const record: ContentStudioRecord = {
        id: `studio-${String(Date.now())}-${String(sequence)}`,
        source: result.source,
        provenance: result.provenance,
        provider: result.provider,
        model: result.model,
        assets: result.assets.map((asset) => ({ ...asset })),
        calls: result.calls,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
        reviews: [],
      };
      records.unshift(record);
      save();
      return record;
    },
    list(limit = 50) {
      const bounded = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.floor(limit))) : 50;
      return records.slice(0, bounded).map((record) => ({
        ...record,
        assets: record.assets.map((asset) => ({ ...asset })),
        reviews: record.reviews.map((review) => ({ ...review })),
      }));
    },
    update(id, assets) {
      const index = records.findIndex((record) => record.id === id);
      if (index < 0) return null;
      const current = records[index];
      if (current === undefined) return null;
      const updated: ContentStudioRecord = {
        ...current,
        assets: assets.map((asset) => ({ ...asset })),
        status: 'draft',
        updatedAt: new Date().toISOString(),
      };
      records[index] = updated;
      save();
      return updated;
    },
    review(id, platform, decision, reviewer, note) {
      const index = records.findIndex((record) => record.id === id);
      if (index < 0) return null;
      const current = records[index];
      if (current === undefined) return null;
      const now = new Date().toISOString();
      const updated: ContentStudioRecord = {
        ...current,
        status: decision,
        updatedAt: now,
        reviews: current.reviews.some((entry) => entry.platform === platform && entry.decision === decision)
          ? current.reviews
          : [...current.reviews, {
            platform,
            decision,
            reviewer: reviewer.trim().slice(0, 120) || 'operator',
            note: cleanNote(note),
            at: now,
          }],
      };
      records[index] = updated;
      save();
      return updated;
    },
  };
}
