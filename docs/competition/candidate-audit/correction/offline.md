# 独立复核离线验证

本轮没有模型请求。`scripts/offline-review.mjs` 只供确定性研究测试使用。未接入在线实验入口、产品路由或默认策略。此前真实实验 `live-01` 的两场失败保持原判。

质询输出为三行按 A、B、C 排列的非负整数计算证据，加一行唯一的三位票。培训按上午、下午、合计分钟核实，章程按两组交叉乘积核实。边界分别为有效时长包含相等、出席包含相等、赞成票严格超过。只支持这两个有明确规则的研究场景，不解析任意自然语言。

任一行格式、计算项或结论有误即隔离整票，不向答辩传递其正文、投票、诊断结果或正确答案。有效票仅传递数值依据、列含义和分歧位置。答辩仍须独立重算。原始消息及评审引用通过通信事件回放核验。`observed` 保留未经隔离的原始评分，`score` 反映可用质询，防止把原本错误的质询记成成功。完全正确的提案无纠错机会，纠错率为空。

离线穷举两题各 8 种提案票 × 8 种质询票，固定各题正确计算证据，共 128 组路由断言。每题 56 组票与计算不符被隔离、7 组传递分歧、1 组一致。每题 64 组的盲算输入完全相同。错误中间值、重复标签、正确项被改错、答辩未采纳和事件回放另由单元及集成测试覆盖。

```sh
pnpm exec vitest run tests/unit/offline-review.test.ts tests/unit/structured-review.test.ts tests/unit/correction-study.test.ts tests/unit/replay-corrections.test.ts tests/unit/study-budget.test.ts tests/integration/sandbox-session.test.ts
```

这些测试仅证明校验与隔离逻辑，不是模型纠错率。后续若开展真实验证，应单独冻结协议，报告原始错误与拦截情况，并保留永久回归及全新场景准入要求。
