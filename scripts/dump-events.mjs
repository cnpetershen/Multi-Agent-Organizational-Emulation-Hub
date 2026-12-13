import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
const file = process.argv[2];
const filter = process.argv[3] ?? '';
const limit = Number(process.argv[4] ?? 40);
const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
let n = 0;
for await (const line of rl) {
  if (!line.trim()) continue;
  let e; try { e = JSON.parse(line); } catch { continue; }
  if (/^System\.SimClockTicked$/.test(e.type)) continue;
  if (filter && !new RegExp(filter, 'i').test(e.type)) continue;
  if (n >= limit) break;
  n += 1;
  // Event payloads can contain prompts, model responses or credentials. This diagnostic
  // deliberately reports only a count; use the event store itself for authorized exports.
}
console.log(`matching events: ${n}`);
