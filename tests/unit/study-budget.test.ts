import { expect, it, vi } from 'vitest';
import { studyBudget } from '../../scripts/study-budget.mjs';

const request = { system: 'test', prompt: '核算', maxTokens: 512 };
const ok = { ok: true, value: { model: 'deepseek-flash', inputTokens: 100, outputTokens: 50 } };
it('reserves before sending and settles usage without recording content', async () => {
  const save = vi.fn();
  const ledger = studyBudget(save);
  await ledger.generate(request, async () => {
    expect(save.mock.lastCall?.[0].pending.output).toBe(512);
    return ok;
  });
  expect(save.mock.lastCall?.[0]).toMatchObject({ estimatedNanoUsd: 90000, pending: null });
  expect(JSON.stringify(save.mock.calls)).not.toContain('核算');
});
it('refuses oversized UTF-8 input and never sends after exhaustion', async () => {
  const send = vi.fn().mockResolvedValue(ok);
  const ledger = studyBudget(vi.fn());
  await expect(ledger.generate({ ...request, prompt: '文'.repeat(4000) }, send)).rejects.toThrow('budget');
  await expect(ledger.generate(request, send)).rejects.toThrow('budget');
  expect(send).not.toHaveBeenCalled();
});
it('counts all attempts and refuses a ninth call', async () => {
  const send = vi.fn().mockResolvedValue(ok);
  const ledger = studyBudget(vi.fn());
  for (let i = 0; i < 8; i++) await ledger.generate(request, send);
  await expect(ledger.generate(request, send)).rejects.toThrow('budget');
  expect(send).toHaveBeenCalledTimes(8);
});
it('blocks on monetary limit even with tokens left', async () => {
  const send = vi.fn().mockResolvedValue({ ok: true, value: { ...ok.value, inputTokens: 800, outputTokens: 512 } });
  const ledger = studyBudget(vi.fn());
  for (let i = 0; i < 6; i++) await ledger.generate({ ...request, prompt: 'x'.repeat(800) }, send);
  await expect(ledger.generate({ ...request, prompt: 'x'.repeat(1400) }, send)).rejects.toThrow('budget');
  expect(send).toHaveBeenCalledTimes(6);
});
it.each([{ ok: false }, { ok: true, value: { model: 'deepseek-flash' } }, null])('keeps unresolved charges reserved', async response => {
  const save = vi.fn();
  const ledger = studyBudget(save);
  await expect(ledger.generate(request, async () => {
    if (!response) throw new Error('timeout');
    return response;
  })).rejects.toThrow('budget');
  expect(save.mock.lastCall?.[0]).toMatchObject({ stopped: true, pending: { output: 512 } });
});
