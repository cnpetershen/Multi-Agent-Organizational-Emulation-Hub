// Offline study contract. A single terminal vote is mandatory; no salvage or retries.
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

export function reviewFormat(kind) {
  const fields = {
    attendance: '上午有效分钟 下午有效分钟 合计分钟',
    charter: '出席人数乘5 全体人数乘3 赞成票乘3 出席人数乘2',
  };
  if (!Object.hasOwn(fields, kind)) throw new Error('Unsupported review contract');
  return `严格四行。前三行按 A B C 顺序，每行一个字母及以下非负整数，单空格分隔：${fields[kind]}。` +
    '第四行仅写 DECISION: 加一个空格和三位二进制结论。禁止其他文字、标签和代码块。';
}
