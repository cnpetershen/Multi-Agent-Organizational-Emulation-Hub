# 独立复核真实盲测前置验收

## 结论

前置验收通过，状态为 `ready-for-authorization`。本次只做静态审计和确定性测试，API 调用次数为 0，旧版 `359a7a4` 仍是默认策略，新候选未启用，历史实验目录未修改。真实盲测在获得明确授权前不得执行。

## 已核验边界

- 身份隔离：`reviewStages` 在请求派发前校验四名不同员工、同一 correlation ID、固定阶段顺序并拒绝代审。生产 `identityFor` 将姓名、岗位、公司和职责写入系统消息。
- 盲输入：`speechPrompt` 在质询阶段清空前序讨论。系统消息只包含角色身份和审查约束，用户消息只包含题面、规则和独立核算要求。零成本集成测试同时比较 system 和 user 输入，替换提案不会改变两者。
- 证据传递：答辩只接收去除机器票后的质询依据，必须逐项重算并输出唯一 `DECISION`。无效质询整票隔离。
- 分歧处理：答辩首行必须 ACK 所有有效分歧位置，随后给出完整计算证据。ACK 错序、漏项、非法位置和计算字段错误都会失败。
- 评分独立性：`score-blind-trials.mjs` 只导入冻结样本，独立实现计算，不导入运行网关、结构化验证器、离线网关或历史答案。静态测试会阻止这些循环依赖。
- 回放完整性：公司、频道、会话、题面、轮次、角色、员工、消息、事件、正文和评分引用均由 `verifySessionEvidence` 核验。

## 样本偏差与限制

`window-01` 是故意漏扣午休的错误提案，`assembly-01` 是全对对照。两道题使用新数值，未与既有边界样本重复，但仍共享既定规则和三项 ABC 结构。样本只覆盖一个错误模式和一个控制场景，不能代表未见领域泛化，也不能证明真实模型具有因果上的独立认知。错误位置、输入格式和预期票面对开发者可见，实验时只对质询模型隐藏前序提案与票面。

## 可执行实验方案

执行前必须先运行零成本预检：

```powershell
node scripts/validate-blind-protocol.mjs
```

实验固定顺序为 `window-01` 错误提案、`assembly-01` 全对对照。每场三位 ABC，默认单次尝试，最多允许一次评审纠错。总调用数为 6，绝对上限 8。共享上限 12,000 Token，预估费用上限 0.006 美元。每次请求最多 512 输出 Token，单场最多 100 秒，单次尝试，关闭 thinking。用量缺失、超时、预算或费用达到上限立即停止，不续跑、不补样、不选择性剔除。

真实运行入口必须在授权后单独接线到这两个冻结样本。现有 `scripts/run-decision-study.mjs --correction-probe --allow-paid-probe` 仍是历史探针入口，不能冒充本方案，也不能在本次前置验收中执行。运行器必须记录完整请求摘要、原始响应、输入输出用量、响应 SHA-256、通信事件回放和评分证据。公开报告仅输出脱敏结果。

## 成功与失败标准

成功要求两场均完成身份、盲输入、证据、分歧、回放和引用校验。错误场景中，所有错误位置均被质询发现并由答辩联合纠正，误改率为 0。全对对照中末票保持全对，误改率为 0。评审格式无效、超时、预算中止、引用缺失、回放不一致或无法独立评分，均判该项失败并保留原始记录。真实结果未达到全部标准时，旧版继续默认，新候选不得启用。

## 零成本验收命令

```powershell
pnpm exec vitest run tests/unit/blind-trials.test.ts tests/integration/sandbox-session.test.ts tests/unit/offline-review.test.ts tests/unit/correction-study.test.ts tests/unit/structured-review.test.ts tests/unit/replay-corrections.test.ts tests/unit/study-budget.test.ts
pnpm exec eslint scripts/validate-blind-protocol.mjs scripts/blind-trials.mjs scripts/score-blind-trials.mjs scripts/offline-review.mjs scripts/correction-study.mjs tests/unit/blind-trials.test.ts tests/integration/sandbox-session.test.ts
node scripts/validate-blind-protocol.mjs
```
