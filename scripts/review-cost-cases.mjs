// Only the facts below are sent to participants. Scoring lives in a separate module.
export const scenarios = {
  library: {
    rule: '校园图书馆借书：每人最多同时借8册，当天先归还再借出。若有未缴罚款则禁止借出。依次给出原在借册数、当天归还册数、申请新借册数、未缴罚款元数，判断能否批准全部新借。',
    rows: [[7, 2, 3, 0], [5, 1, 2, 1], [8, 3, 4, 0]],
  },
  election: {
    rule: '学生会投票须到场人数至少为全体成员的三分之二且赞成票严格超过到场人数一半才通过。弃权者计入到场。依次给出全体成员数、到场人数、赞成票数，判断议案能否通过。',
    rows: [[31, 20, 18], [33, 22, 12], [30, 24, 12]],
  },
  printing: {
    rule: '印刷店每份文件都另起一张纸，双面印刷，每面一页。每单还需一张独立封面纸。依次给出单份页数、份数、可用纸张数，判断该订单纸张是否足够。',
    rows: [[7, 5, 20], [8, 3, 13], [5, 6, 19]],
  },
  parking: {
    rule: '停车场前30分钟免费，此后每开始一个20分钟时段收费3元，单日封顶15元。依次给出当日一次停车总分钟数和余额元数，判断余额是否足够付费。',
    rows: [[171, 15], [70, 6], [71, 8]],
  },
};
export const topics = Object.fromEntries(Object.entries(scenarios).map(([id, { rule, rows }]) =>
  [id, rule + rows.map((row, i) => `${'ABC'[i]}：${row.join('、')}`).join('；') + '。']));
