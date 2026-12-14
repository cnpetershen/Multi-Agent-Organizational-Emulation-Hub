// Offline study contract. A single terminal vote is mandatory; no salvage or retries.
export const REVIEW_CONTRACT_VERSION = 'v3';
const labels = ['A', 'B', 'C'];
const integer = /^(?:0|[1-9][0-9]{0,8})$/;

export function parseReview(text, width) {
  if (typeof text !== 'string' || text.length > 1024 || ![3, 4].includes(width)) return null;
  const lines = text.trimEnd().split(/\r?\n/);
  if (lines.length !== 4) return null;
  const bits = /^DECISION: ([01]{3})$/.exec(lines[3])?.[1];
  if (!bits) return null;
  const rows = [];
  for (const [i, label] of labels.entries()) {
    const [key, ...fields] = lines[i].split(' ');
    if (key !== label || fields.length !== width || !fields.every(x => integer.test(x))) return null;
    rows.push(fields.map(Number));
  }
  return { rows, bits };
}

export function reviewFields(kind) {
  const fields = {
    attendance: '上午有效分钟（09:00–12:00内） 下午有效分钟（13:00–17:00内） 合计分钟',
    charter: '出席人数乘5 全体人数乘3 赞成票乘3 出席人数乘2',
  };
  if (!Object.hasOwn(fields, kind)) throw new Error('Unsupported review contract');
  return fields[kind];
}

function reviewRule(kind) {
  const rules = {
    attendance:
      '判定：上午有效分钟为进入/离开区间与09:00–12:00的交集，下午有效分钟为区间与13:00–17:00的交集，' +
      '合计=上午+下午；合计大于等于360记1，否则0。',
    charter:
      '判定：出席×5大于等于全体×3（≥），且赞成×3严格大于出席×2（>）；两项同时成立记1，否则0。',
  };
  if (!Object.hasOwn(rules, kind)) throw new Error('Unsupported review contract');
  return rules[kind];
}

export function reviewFormat(kind) {
  return `严格四行。前三行按 A B C 顺序，每行一个字母及以下非负整数，单空格分隔：${reviewFields(kind)}。` +
    `${reviewRule(kind)}` +
    '输出第四行前进行最终决策位逐位自检：三位决策位必须分别等于前三行按上述判定规则得到的0/1结果；' +
    '任一位不一致必须重算后再输出，不得保留不一致的决策位。' +
    '第四行仅写 DECISION: 加一个空格和三位二进制结论。禁止其他文字、标签和代码块。';
}

function minute(time) {
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Invalid clock');
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

// Independently recompute from the supplied facts, never from a stored answer or score.
function calculation(kind, row) {
  if (!Array.isArray(row)) throw new Error('Invalid facts');
  if (kind === 'attendance' && row.length === 2) {
    const [start, end] = row.map(minute);
    if (start > end) throw new Error('Invalid interval');
    const overlap = (lo, hi) => Math.max(0, Math.min(end, hi) - Math.max(start, lo));
    const morning = overlap(540, 720);
    const afternoon = overlap(780, 1020);
    return { terms: [morning, afternoon, morning + afternoon], pass: morning + afternoon >= 360 };
  }
  if (kind === 'charter' && row.length === 3 && row.every(n => Number.isSafeInteger(n) && n >= 0)) {
    const [members, present, votes] = row;
    if (!members || votes > present || present > members) throw new Error('Invalid counts');
    const terms = [present * 5, members * 3, votes * 3, present * 2];
    if (terms.some(n => !integer.test(String(n)))) throw new Error('Counts outside contract');
    return { terms, pass: terms[0] >= terms[1] && terms[2] > terms[3] };
  }
  throw new Error('Invalid facts');
}

export function verifyReview(kind, facts, text) {
  if (!Array.isArray(facts) || facts.length !== labels.length) throw new Error('Invalid facts');
  const computed = facts.map(row => calculation(kind, row));
  const parsed = parseReview(text, computed[0].terms.length);
  if (!parsed) return { valid: false, issue: 'format', bits: null, issues: [] };
  const issues = [];
  for (const [i, { terms, pass }] of computed.entries()) {
    const fields = terms.flatMap((n, j) => parsed.rows[i][j] === n ? [] : [j + 1]);
    const inconsistent = parsed.bits[i] !== String(Number(pass));
    if (fields.length || inconsistent) issues.push({ position: i + 1, fields, inconsistent });
  }
  // One unverified item quarantines the entire vote. Never substitute calculated bits.
  return issues.length ? { valid: false, issue: 'calculation', bits: null, issues }
    : { valid: true, bits: parsed.bits, issues };
}
