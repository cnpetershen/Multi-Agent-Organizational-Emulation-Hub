import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenarios } from './review-cost-cases.mjs';
import { evaluate } from './score-generalization.mjs';

export const checks = {
  library: ([held, returned, requested, fine]) => fine === 0 && held - returned + requested <= 8,
  election: ([members, present, yes]) => present * 3 >= members * 2 && yes * 2 > present,
  printing: ([pages, copies, stock]) => Math.ceil(pages / 2) * copies + 1 <= stock,
  parking: ([minutes, balance]) => Math.min(15, Math.ceil(Math.max(0, minutes - 30) / 20) * 3) <= balance,
};
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = evaluate(JSON.parse(readFileSync(process.argv[2], 'utf8')), scenarios, checks);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
