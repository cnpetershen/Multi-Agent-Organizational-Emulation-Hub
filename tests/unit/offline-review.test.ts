import { expect, it } from 'vitest';
import { offlineReview } from '../../scripts/offline-review.mjs';
import { scenarios } from '../../scripts/boundary-cases.mjs';
import { checks } from '../../scripts/score-boundary.mjs';

const ballots = Array.from({ length: 8 }, (_, n) => n.toString(2).padStart(3, '0'));
const proof = {
  attendance: 'A 150 210 360\nB 180 179 359\nC 119 240 359',
  charter: 'A 105 105 45 42\nB 120 120 48 48\nC 105 108 60 42',
};

it.each(['attendance', 'charter'] as const)('checks every proposal/challenge pair for %s', async id => {
  const truth = scenarios[id].rows.map(row => Number(checks[id](row))).join('');
  const seen = new Set<string>();
  for (const proposal of ballots) {
    for (const challenge of ballots) {
      const study = offlineReview(id, `提案证据\\${proposal}\nDECISION: ${proposal}`);
      const prompts: string[] = [];
      const gateway = study.gateway({ async generate({ request }: { request: { prompt: string } }) {
        prompts.push(request.prompt);
        return { ok: true, value: { text: `${proof[id]}\nDECISION: ${challenge}` } };
      } });
      for (const stage of ['proposer', 'challenger', 'defender']) {
        await gateway.generate({ request: { requestId: `offline-${stage}` } });
      }
      expect(prompts).toHaveLength(2);
      seen.add(prompts[0]!);
      const defence = prompts[1]!;
      if (challenge !== truth) {
        expect(defence).toContain('隔离整票');
        expect(defence).not.toMatch(/质询依据|分歧位置|双方票面一致/);
        continue;
      }
      expect(defence).toContain(proof[id]);
      const differences = [1, 2, 3].filter(i => proposal[i - 1] !== truth[i - 1]);
      if (!differences.length) expect(defence).toContain('双方票面一致');
      else expect(defence).toContain(`分歧位置（从1开始）：${differences.join(',')}。`);
    }
  }
  expect(seen.size).toBe(1);
});
