import { expect, it } from 'vitest';
import { offlineReview, offlineTrial } from '../../scripts/offline-review.mjs';
import { scenarios } from '../../scripts/boundary-cases.mjs';
import { checks } from '../../scripts/score-boundary.mjs';
import { reviewFormat } from '../../scripts/structured-review.mjs';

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
        await gateway.generate({ actorContext: { employeeId: stage, correlationId: 'test' }, request: { requestId: `offline-${stage}` } });
      }
      expect(prompts).toHaveLength(2);
      expect(prompts[0]).toContain(reviewFormat(id));
      expect(prompts[1]).toContain(reviewFormat(id));
      expect(prompts[0]).toContain('最终决策位逐位自检');
      expect(prompts[1]).toContain('最终决策位逐位自检');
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

it('delivers the v3 field contract and isolates the run-01 invalid challenge before defence', async () => {
  const study = offlineTrial('window-01');
  const prompts: string[] = [];
  const gateway = study.gateway({ async generate({ request }: { request: { prompt: string } }) {
    prompts.push(request.prompt);
    return {
      ok: true,
      value: {
        text: prompts.length === 1
          ? 'A 120 179 299\nB 120 197 317\nC 120 239 359\nDECISION: 011'
          : 'RESOLVED: NONE\nA 180 179 359\nB 163 197 360\nC 116 240 356\nDECISION: 010',
      },
    };
  } });
  for (const stage of ['proposer', 'challenger', 'defender']) {
    await gateway.generate({
      actorContext: { employeeId: stage, correlationId: 'test' },
      request: { requestId: `offline-${stage}` },
    });
  }
  expect(prompts).toHaveLength(2);
  expect(prompts[0]).toContain('09:00–12:00');
  expect(prompts[0]).toContain('13:00–17:00');
  expect(prompts[1]).toContain('质询无效，隔离整票');
  expect(prompts[1]).toContain('不得把正确项改错');
  expect(prompts[1]).not.toContain('质询依据');
  expect(prompts[1]).not.toContain('A 120 179 299');
});

it('refuses self-review, delegation and cross-session evidence before the downstream call', async () => {
  const study = offlineReview('attendance');
  const calls: string[] = [];
  const gateway = study.gateway({ generate() { calls.push('sent'); throw new Error('unexpected'); } });
  const turn = (role: string, employeeId: string, correlationId: string, onBehalfOf?: string) => gateway.generate({
    actorContext: { employeeId, correlationId, onBehalfOf }, request: { requestId: `test-${role}` },
  });
  await turn('proposer', 'p', 'a');
  await expect(turn('challenger', 'p', 'a')).rejects.toThrow(/identity/);
  await expect(turn('challenger', 'c', 'b')).rejects.toThrow(/identity/);
  await expect(turn('challenger', 'c', 'a', 'p')).rejects.toThrow(/identity/);
  expect(calls).toEqual([]);
});
