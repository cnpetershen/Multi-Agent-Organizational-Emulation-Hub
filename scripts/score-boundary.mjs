import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenarios } from './boundary-cases.mjs';
import { evaluate } from './score-generalization.mjs';

function minutes(value) {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}
export const checks = {
  charter: ([members, present, yes]) => present * 5 >= members * 3 && yes * 3 > present * 2,
  bursary: ([income, grade, service]) => income <= 3200 && (grade >= 85 || service >= 30),
  gifts: ([bought, stock, reserved]) => bought + Math.floor(bought / 7) * 2 <= stock - reserved,
  attendance: ([start, end]) => [[540, 720], [780, 1020]].reduce((sum, [a, b]) =>
    sum + Math.max(0, Math.min(minutes(end), b) - Math.max(minutes(start), a)), 0) >= 360,
};
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = evaluate(JSON.parse(readFileSync(process.argv[2], 'utf8')), scenarios, checks);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
