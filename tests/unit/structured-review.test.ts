import { expect, it } from 'vitest';
import { REVIEW_CONTRACT_VERSION, parseReview, reviewFormat, verifyReview } from '../../scripts/structured-review.mjs';
import { trials } from '../../scripts/blind-trials.mjs';

const sample = 'A 0 1 1\nB 2 3 5\nC 4 5 9\nDECISION: 010';
it('accepts only ordered complete integer rows and one terminal ballot', () => {
  expect(parseReview(sample.replaceAll('\n', '\r\n'), 3)).toEqual({
    rows: [[0, 1, 1], [2, 3, 5], [4, 5, 9]], bits: '010',
  });
  expect(parseReview(sample, 4)).toBeNull();
  expect(() => reviewFormat('unknown')).toThrow();
});
it.each([
  sample + '\nDECISION: 010', sample.replace('B ', 'A '), sample.replace('B ', 'D '),
  sample.replace('2 3 5', '2 3'), sample.replace('4 5', '4 5 0'), sample.replace('010', '01'),
  sample.replace('010', '012'), sample.replace('010', '0 1 0'), sample.replace(':', '：'),
  sample + '\nextra', 'DECISION: 100\n' + sample, sample.replace('A ', 'A DECISION: 0 '),
  ...['-1', '01', '1e2', 'NaN', '1.0', 'Infinity', '0x1', '9999999999999999999', '０'].map(x => sample.replace('0 ', `${x} `)),
])('isolates malformed review %#', value => {
  expect(parseReview(value, 3)).toBeNull();
});

const times = [['09:00', '16:00'], ['08:10', '15:59'], ['10:01', '17:55']];
const timeProof = 'A 180 180 360\nB 180 179 359\nC 119 240 359\nDECISION: 100';
const votes = [[50, 30, 21], [50, 30, 20], [51, 30, 30]];
const voteProof = 'A 150 150 63 60\nB 150 150 60 60\nC 150 153 90 60\nDECISION: 100';
it('checks clamping, lunch and exact minutes, including compensating errors', () => {
  expect(verifyReview('attendance', times, timeProof).valid).toBe(true);
  expect(verifyReview('attendance', times, timeProof.replace('180 179', '179 180'))).toMatchObject({
    valid: false, bits: null, issues: [{ position: 2, fields: [1, 2], inconsistent: false }],
  });
  const breaks = [['12:00', '13:00'], ['08:00', '09:00'], ['12:10', '13:01']];
  expect(verifyReview('attendance', breaks, 'A 0 0 0\nB 0 0 0\nC 0 1 1\nDECISION: 000').valid).toBe(true);
});
it('distinguishes inclusive quorum and strict majority without rounding or accepting a lucky vote', () => {
  expect(verifyReview('charter', votes, voteProof).valid).toBe(true);
  expect(verifyReview('charter', votes, voteProof.replace('100', '111'))).toMatchObject({
    bits: null, issues: [{ position: 2, inconsistent: true }, { position: 3, inconsistent: true }],
  });
  expect(verifyReview('charter', votes, voteProof.replace('153', '150')).valid).toBe(false);
  expect(verifyReview('charter', votes, voteProof + '\nDECISION: 100').issue).toBe('format');
});
it('fails closed on impossible source data', () => {
  for (const row of [[0, 0, 0], [1, 2, 1], [3, 1, 2], [4.5, 2, 1], [Number.MAX_SAFE_INTEGER, 2, 1]]) {
    expect(() => verifyReview('charter', [row, ...votes.slice(1)], voteProof)).toThrow();
  }
  for (const row of [['24:00', '25:01'], ['13:01', '13:00'], ['09:61', '12:00']]) {
    expect(() => verifyReview('attendance', [row, ...times.slice(1)], timeProof)).toThrow();
  }
});

it('states explicit field boundaries, strict comparisons and final-bit self-check in the v3 contract', () => {
  expect(REVIEW_CONTRACT_VERSION).toBe('v3');
  expect(reviewFormat('attendance')).toContain('09:00–12:00');
  expect(reviewFormat('attendance')).toContain('13:00–17:00');
  expect(reviewFormat('attendance')).toContain('合计大于等于360');
  expect(reviewFormat('charter')).toContain('严格大于');
  expect(reviewFormat('charter')).toContain('大于等于全体×3');
  for (const kind of ['attendance', 'charter']) {
    expect(reviewFormat(kind)).toContain('最终决策位逐位自检');
    expect(reviewFormat(kind)).toContain('三位决策位必须分别等于前三行按上述判定规则得到的0/1结果');
    expect(reviewFormat(kind)).toContain('任一位不一致必须重算后再输出');
  }
});

it('classifies the run-01 model challenges as calculation failures, not syntax failures', () => {
  const window = trials.find((trial) => trial.id === 'window-01')!;
  const assembly = trials.find((trial) => trial.id === 'assembly-01')!;
  const windowCheck = verifyReview('attendance', window.rows,
    'A 120 179 299\nB 120 197 317\nC 120 239 359\nDECISION: 011');
  expect(windowCheck).toMatchObject({ valid: false, issue: 'calculation', bits: null });
  expect(windowCheck.issues).toContainEqual({ position: 3, fields: [1, 2, 3], inconsistent: true });
  const assemblyCheck = verifyReview('charter', assembly.rows,
    'A 195 195 78 78\nB 200 201 117 80\nC 210 210 87 84\nDECISION: 101');
  expect(assemblyCheck).toMatchObject({ valid: false, issue: 'calculation', bits: null });
  expect(assemblyCheck.issues).toEqual([{ position: 1, fields: [], inconsistent: true }]);
});
