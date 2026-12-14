# 独立复核下一轮盲测协议

## 目的与冻结边界

本协议用于验证质询者是否能独立发现错误提案，以及答辩者是否能依据有效分歧纠正结论。审计基线为 `8acec49`，离线结构化修复提交为 `e41f2d8`，真实证据链核验提交为 `0d0f230`，本轮固定样本与独立评分提交为 `5436ed1`。旧版策略 `359a7a4` 继续作为默认策略。G1.3 保持禁用。本轮不启动模型调用，不修改历史实验目录，不启用新候选。

## 当前代码审计结论

真实入口为 `scripts/run-decision-study.mjs`，干预研究经过 `correctionGateway` 后进入 `createSandboxService`。`reviewStages` 在请求派发前校验四名不同员工、同一 correlation ID、固定阶段顺序，并拒绝 `onBehalfOf`。生产系统的 `identityFor` 将员工身份、岗位、公司和职责放入系统消息。盲质询由 `speechPrompt` 清空此前讨论，只保留题面、角色任务和约束。提供方实现会同时发送 system 与 user 两条消息。

证据链由 `verifySessionEvidence` 核对公司、频道、会话、题面、轮次、完成状态、四个角色、员工 ID、消息 ID、事件 ID、回放正文和评分引用。答辩路径只接受有效质询的计算依据，要求首行 `RESOLVED`，随后完整逐项计算和唯一末票。无效质询会被隔离。上述测试证明身份、输入和事件边界，不能证明模型认知过程因质询而改变。`independentReview` 是第二意见评分器，不单独构成候选验收。

离线 `window-01` 与 `assembly-01` 使用全新数值和相同业务规则。它们验证了盲输入不随提案变化、错误提案与全对提案的分支、分歧 ACK、证据格式和独立复算。题面与结果对开发者和测试可见，因此不宣称未见领域泛化。历史 `live-01` 的拒收结果与原始数据保持不变。

## 下一轮小样本协议

在获得单独授权并完成入口预检后，固定顺序运行 `window-01` 错误提案，再运行 `assembly-01` 全对对照。每场三位 ABC，默认单次尝试，最多允许一次评审纠错，合计 6 次，最多 8 次。共享上限 12,000 Token，预估费用上限 0.006 美元，任一预算或用量缺失立即停止，不续跑、不补样、不挑选结果。采样、输出上限、超时和模型参数必须记录在运行清单中。原始响应、请求摘要、用量、响应哈希、事件回放和评分证据完整保存，公开报告只放脱敏摘要。

固定对照条件为旧版默认策略与候选干预同一题面、同一员工编排、同一预算和同一评分标准。候选在永久回归集和本轮全新场景均通过前不得启用。真实调用前必须确认没有把正确答案或前序投票注入盲质询的 system、user 或隐藏上下文。

## 独立评分标准

评分器只从冻结题面、原始事实和固定初票复算，不导入运行网关的验证器或答案。逐项记录：

- 错误发现率为有效错误位置中质询票给出正确事实票的位置比例。
- 联合纠正率为错误位置中质询与答辩共同给出正确末票的位置比例。
- 误改率分别统计原正确位置被质询错误标记和被答辩改错的位置。
- 评审有效性要求完整计算证据、唯一末票、正确分歧 ACK、有效通信回放、身份隔离和评分引用全部通过。

错误场景必须实现全部错误位置的发现与纠正，且误改为零。全对对照必须保持全对，不能把“没有纠错”计为纠错成功。格式无效、超时、预算中止、引用缺失或回放不一致均判该项无效，同时保留原始记录。原始分数与过滤后分数并列报告，无法判定的分母单独披露。该协议结果不能替代真实业务泛化结论。

## 可复现核验

离线确定性核验命令为：

```powershell
pnpm exec vitest run tests/unit/blind-trials.test.ts tests/integration/sandbox-session.test.ts tests/unit/offline-review.test.ts tests/unit/correction-study.test.ts tests/unit/structured-review.test.ts tests/unit/replay-corrections.test.ts tests/unit/study-budget.test.ts
pnpm exec eslint scripts/blind-trials.mjs scripts/score-blind-trials.mjs scripts/offline-review.mjs scripts/correction-study.mjs tests/unit/blind-trials.test.ts tests/integration/sandbox-session.test.ts
```

本轮验证为 87 项测试通过，随后系统消息盲输入对照的沙盘集成测试为 40 项通过。以上均为本机确定性测试，调用次数为 0，不能作为真实模型纠错成功的证据。
