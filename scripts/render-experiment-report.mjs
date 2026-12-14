import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareStudy } from './compare-experiments.mjs';

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const number = (value) => value === null ? '—' : String(value);
const coverage = (reported, total) => `${reported} / ${total} 次有记录`;

function armRow(label, data) {
  const score = data.criteria.total === null ? null : Math.round(data.criteria.passed / data.criteria.total * 1000) / 10;
  const width = score === null ? 0 : Math.min(100, Math.max(0, score));
  return `<tr><th scope="row">${escape(label)}</th>
    <td><b>${data.completed} / ${data.runs}</b><small>失败 ${data.failed} · 超时 ${data.timedOut}</small></td>
    <td><b>${score === null ? '—' : `${score}%`}</b><div class="bar" aria-hidden="true"><i style="width:${width}%"></i></div><small>共同评分 ${data.criteria.assessedRuns} / ${data.runs} 次${score === null ? '' : ` · ${data.criteria.passed}/${data.criteria.total} 条`}<br>本组评分 ${data.criteria.recordedRuns} / ${data.runs} 次</small></td>
    <td><b>${number(data.durationMs.mean)}${data.durationMs.mean === null ? '' : ' ms'}</b><small>${coverage(data.durationMs.reportedRuns, data.runs)}</small></td>
    <td><b>${number(data.inputTokens.total)} / ${number(data.outputTokens.total)}</b><small>输入 ${coverage(data.inputTokens.reportedRuns, data.runs)}<br>输出 ${coverage(data.outputTokens.reportedRuns, data.runs)}</small></td></tr>`;
}

/** HTML is static, self-contained and escapes every input-derived label. */
export function renderExperimentReport(study) {
  const report = compareStudy(study);
  const cohorts = report.cohorts.map((cohort) => `<section class="panel">
    <div class="panel-head"><div><p class="eyebrow">${cohort.mode === 'mock' ? '模拟运行' : '记录标记为真实模型'}</p><h2>${escape(cohort.provider)} · ${escape(cohort.model)}</h2></div><span class="badge">${cohort.matchedTrials} 个配对试次</span></div>
    <div class="table-wrap"><table><thead><tr><th>对照组</th><th>完成情况</th><th>验收条件</th><th>平均耗时</th><th>已报告 Token<br><small>输入 / 输出</small></th></tr></thead><tbody>
    ${armRow('单 Agent', cohort.arms.single)}${armRow('普通多 Agent', cohort.arms.multi)}${armRow('MAOEH', cohort.arms.maoeh)}
    </tbody></table></div></section>`).join('');
  const exclusions = report.excludedTrials.map((trial) => `<li><b>${escape(trial.caseId)}</b> · ${escape(trial.provider)} / ${escape(trial.model)} · ${trial.mode === 'mock' ? '模拟' : '记录标记为真实'} · #${trial.repeat} <span>${escape(trial.reason)}</span></li>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>MAOEH · 对照实验报告</title><style>
    :root{color-scheme:light;--ink:#17202a;--muted:#657482;--line:#e0e6eb;--surface:#fff;--accent:#25855a}*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:var(--ink);font:14px/1.55 system-ui,-apple-system,'Segoe UI',sans-serif}main{max-width:1120px;margin:auto;padding:40px 24px 64px}.hero{padding:24px 26px;border-radius:10px;background:#17221f;color:#f6fbf8}.eyebrow{margin:0 0 4px;color:#81c9a4;font-size:11px;font-weight:700;letter-spacing:.08em}h1,h2,p{margin:0}h1{font-size:26px;line-height:1.25}.hero p:last-child{margin-top:10px;color:#c6d8ce;font-size:13px}.note{margin:16px 0;color:var(--muted);font-size:12px}.panel{margin-top:14px;background:var(--surface);border:1px solid var(--line);border-radius:9px;overflow:hidden}.panel-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:17px 20px;border-bottom:1px solid var(--line)}.panel-head .eyebrow{color:var(--accent)}h2{font-size:16px;overflow-wrap:anywhere}.badge{flex:none;padding:4px 8px;border:1px solid var(--line);border-radius:20px;color:var(--muted);font-size:11px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:720px;text-align:left}th,td{padding:13px 16px;border-bottom:1px solid #edf0f2;vertical-align:top}thead th{color:var(--muted);font-size:11px;font-weight:650}tbody th{font-size:13px}td b{display:block;font-size:14px}small{color:var(--muted);font-size:11px}td small{display:block;margin-top:5px;line-height:1.45}.bar{width:100%;height:5px;margin-top:7px;background:#e8eeea;border-radius:10px}.bar i{display:block;height:100%;background:var(--accent);border-radius:10px}.empty{padding:20px;color:var(--muted)}.excluded{padding:0 20px 18px;margin:0;list-style:none}.excluded li{padding:8px 0;border-bottom:1px solid #edf0f2;font-size:12px;overflow-wrap:anywhere}.excluded span{color:#a36b12}@media(max-width:700px){main{padding:20px 14px 40px}.hero{padding:20px}h1{font-size:22px}.panel-head{align-items:flex-start;flex-direction:column}}@media print{body{background:#fff}main{max-width:none;padding:0}.panel,.hero{break-inside:avoid}.table-wrap{overflow:visible}}
  </style></head><body><main><header class="hero"><p class="eyebrow">MAOEH · EXPERIMENTS</p><h1>多 Agent 对照实验报告</h1><p>仅汇总相同任务、模型、预算和评分规则的配对记录。</p></header><p class="note">共 ${report.inputRuns} 条自报记录。证据与评分尚需独立审查；缺失数据不会按零计算。该报告没有执行交付程序，也不是费用账单。</p>
  ${cohorts || '<section class="panel"><p class="empty">暂无可比较的配对试次。</p></section>'}
  <section class="panel"><div class="panel-head"><h2>未纳入比较</h2><span class="badge">${report.excludedTrials.length} 个试次</span></div>${exclusions ? `<ul class="excluded">${exclusions}</ul>` : '<p class="empty">没有被排除的试次。</p>'}</section>
  </main></body></html>`;
}

function main() {
  try {
    const path = process.argv[2];
    if (path === undefined) throw new Error('Usage: node scripts/render-experiment-report.mjs <study.json>');
    if (statSync(path).size > 4 * 1024 * 1024) throw new Error('Study file exceeds 4 MiB');
    console.log(renderExperimentReport(JSON.parse(readFileSync(path, 'utf8'))));
  } catch {
    console.error('Unable to render study');
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
