# 多 Agent 对照实验：记录与汇总

本工具只校验并汇总人工提供的实验记录，不调用模型、不启动或执行交付物，也不证明所填数据真实。[三组组织决策实测](decision-study/README.md)提供实际运行记录、独立程序评分及失败案例。另见[同条件决策质量复测](decision-study/retest-1fbfd11/README.md)。[新业务泛化验证](generalization/README.md)记录了四题三轮的正确率、重复一致性与用量。[协作效率复测](decision-efficiency/README.md)区分原题回归与新题前后对照。下方示例仍是合成数据，仅用于解释格式。

## 采集原则

1. 在开始前冻结任务、验收清单、计时起止规则、模型及版本、调用预算和超时。每个任务与重复序号分别运行 `single`、`multi` 和 `maoeh` 三组。
2. `mode` 区分 `mock` 和 `live`。相同任务、重复序号的三组必须使用相同 provider、模型、评分规则 ID、Token 预算和时间预算，才会进入配对汇总。
3. 每次运行都保留可审计的脱敏证据引用。评分员应按事先确定的验收清单评分；失败、超时和未能评分的运行也要记录，不能仅保留成功样本。
4. 安全隔离未就绪前，不在宿主机执行 AI 生成的程序。可记录人工审阅等不需要执行程序的指标；需真实运行的功能测试保持未评分。
5. 服务商未报告的 Token 填 `null`，不是 0；没有评分时 `passedCriteria` 和 `totalCriteria` 都填 `null`。结果不得推算未报告的费用或凭记录自称真实。

## 输入格式

将记录保存在 Git 跟踪以外的本地 JSON 文件，先检查脱敏。以下为**合成示例**，只展示一条记录，不能产生三组比较：

```json
{
  "schemaVersion": 1,
  "runs": [{
    "caseId": "synthetic-case-1", "repeat": 1, "arm": "single",
    "mode": "mock", "provider": "example", "model": "example-model",
    "rubricId": "rubric-v1", "budgetTokens": 10000, "budgetMs": 60000,
    "status": "completed", "durationMs": 1500,
    "inputTokens": null, "outputTokens": null,
    "passedCriteria": null, "totalCriteria": null,
    "evidenceRef": "synthetic-record"
  }]
}
```

`arm` 只能是 `single`、`multi`、`maoeh`；`status` 只能是 `completed`、`failed`、`timeout`。`evidenceRef` 是记录索引，不会被打开或验证，也不会输出到汇总中。时间和 Token 为非负整数；预算为正整数。

## 汇总

```bash
node scripts/compare-experiments.mjs path/to/study.json > report.json
# 生成离线静态报告；同样不会执行交付物
node scripts/render-experiment-report.mjs path/to/study.json > report.html
```

输出按模式、provider 和模型分组；每组只汇总任务、重复序号、评分规则及预算一致且三组齐全的试次。缺组、预算不一致或评分规则不一致会列在 `excludedTrials` 中。每组显示运行状态数量、评分覆盖、条件通过数、平均耗时的覆盖数及已报告 Token 的覆盖数；全部缺失时为 `null`。

验收条件通过率只使用三组都有评分的同一批试次。`assessedRuns` 是共同评分数，`recordedRuns` 是各组实际有评分的记录数。部分评分的试次仍计入运行状态、耗时和 Token 覆盖。实验者需要审查原始证据、披露缺失及排除的试次，并在答辩材料中标明运行模式。

静态 HTML 不加载外部资源，报告本身不包含脚本；模型名称等输入会转义显示。请将报告按实际来源标注，分享前仍需人工检查数据和隐私。
