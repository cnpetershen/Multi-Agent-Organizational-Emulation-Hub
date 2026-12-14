import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenarios } from './transfer-cases.mjs';
import { evaluate } from './score-generalization.mjs';

function minutes(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}
export const checks = {
  lab: ([end, start]) => minutes(end) + 10 <= minutes(start) - 15,
  credits: ([a, b, c, d, attendance]) => attendance >= 9 && a + b + c + d - Math.min(a,b,c,d) >= 3 * 80,
  returns: ([total, broken, defects]) => defects * 100 > (total - broken) * 5,
  dispatch: ([cold, normal, trucks]) => Math.ceil(cold / 12) + Math.ceil(normal / 12) <= trucks,
};
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = evaluate(JSON.parse(readFileSync(process.argv[2], 'utf8')), scenarios, checks);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
