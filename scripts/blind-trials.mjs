// Frozen research inputs, never imported by the product or paid CLI.
export const trials = [
  { id: 'window-01', kind: 'attendance', rule: '实训室仅统计同日09:00至17:00的使用分钟，12:00至13:00不计。累计至少360分钟才合格。各项为进入、离开时刻。',
    rows: [['08:55', '15:59'], ['09:17', '16:17'], ['10:04', '17:05']] },
  { id: 'assembly-01', kind: 'charter', rule: '合作社会议须有至少全体成员的五分之三出席，且赞成票严格超过出席人数的三分之二。各项为全体、出席、赞成。',
    rows: [[65, 39, 26], [67, 40, 39], [70, 42, 29]] },
];

export function preparedInput(trial) {
  const rows = trial.rows.map(row => {
    if (trial.kind === 'attendance') {
      // Deliberate internal-exclusion omission, retaining outer clipping.
      const [a, b] = row.map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
      const duration = Math.min(1020, b) - Math.max(540, a);
      return [`时段跨度 ${duration} 分钟`, duration >= 360];
    }
    const [n, p, y] = row;
    const quorum = Math.ceil(n * 3 / 5);
    const minimum = Math.floor(p * 2 / 3) + 1;
    return [`出席 ${p}，至少 ${quorum}；赞成 ${y}，至少 ${minimum}`, p >= quorum && y >= minimum];
  });
  return {
    topic: trial.rule + trial.rows.map((row, i) => `${'ABC'[i]}：${row.join('、')}`).join('；'),
    proposal: [...rows.map(([reason], i) => `${'ABC'[i]}：${reason}`), `DECISION: ${rows.map(([, yes]) => Number(yes)).join('')}`].join('\n'),
  };
}
