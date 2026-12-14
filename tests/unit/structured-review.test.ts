import { expect, it } from 'vitest';
import { parseReview, reviewFormat } from '../../scripts/structured-review.mjs';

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
