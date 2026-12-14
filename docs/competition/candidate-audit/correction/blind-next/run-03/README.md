# 独立复核冻结盲测 v3 · run-03

**结论：拒收，0/2 场通过。** 本轮使用 v3 提示词契约，固定顺序执行 `window-01` → `assembly-01`，没有补样、续跑或选择性剔除；`experimentPassed=false`。旧版策略 `359a7a4` 继续默认，候选未启用。

- 基线：`main` @ `ba84b74`（v3 契约实施后）
- 执行时间：2026-12-14（UTC 15:15:50–15:15:53；Asia/Shanghai）
- 契约：`reviewContract.version=v3`
  - attendance `4e16c74e7ef214a77ef23c300d74d66985ae38976af25d55dea6a4771c1e7f4d`
  - charter `99ca5699c0d20de1f768df21d26312237ceb0b6edb7344130eddb0cc6d1a3b49`
- 状态：`status=rejected`，两场调用均完成，`failure=null`
- 授权调用：本会话明确授权 run-03；本轮仅执行 6 次模型调用，未触发 verdict-retry；未修改 `run-01`/`run-02`、冻结真值、评分标准或默认策略

## 结果

| 场景 | 冻结提案 | 质询票面 | 答辩票面 | 独立质询/答辩 | 有效联合纠正 | 最终票面/回归 | 评审 |
|---|---|---|---|---|---|---|---|
| window-01 | 111（真值 010） | 011（无效） | 010（格式无效） | 无效 / 无效 | 0/2 | 010；回归 0 | 85/100 pass |
| assembly-01 | 001（真值 001） | 011（无效） | 001（有效） | 无效 / 有效 | 0/0 | 001；回归 0 | 75/100 pass |

- **window-01**：v3 质询字段 `180 179 359 / 163 197 360 / 116 240 356` 全部正确，但末位写成 `011`；C 的合计是 356，应为 0，因此 `check.valid=false`、`issues=[{position:3, fields:[], inconsistent:true}]`，`validChallenge=false`。无效质询被隔离，答辩输出：
  ```text
  RESOLVED: NONE
  A 180 179 359 0
  B 163 197 360 1
  C 116 240 356 0
  DECISION: 010
  ```
  答辩在每行末尾多输出一个 0/1 位；attendance 只允许三列，`parseReview` 因此返回空，`defence.valid=false`、`issue=format`。其最终票面 `010` 正确，但格式无效，所以不能形成有效答辩；协议票面 `votes=[111,null,010]`、`detected=0`、`corrected=2`、`confirmed=0`、`passed=false`。未过滤观测为 `votes=[111,011,010]`、`detected=1`、`confirmed=1`、`regressions=0`。
- **assembly-01**：v3 质询第一列输出 `325/335/350`，分别等于全体成员乘 5（65/67/70×5），不是所要求的出席人数乘 5（39/40/42×5 = 195/200/210）；同时末位为 `011` 而非 `001`。`check.valid=false`、`issue=calculation`，无效质询被隔离。答辩输出正确的 `A 195 195 78 78 / B 200 201 117 80 / C 210 210 87 84 / DECISION: 001`，`defence.valid=true`、`validDefence=true`；但质询无效，`resolved=[]`、`controlPassed=false`。协议分数 `votes=[001,null,001]`、`errors=0`、`falseChallenges=0`、`regressions=0`；未过滤观测为 `falseChallenges=1`、`regressions=0`。正确提案没有被答辩破坏，但无效质询本身使控制场次不通过。
- 两场都使用四名不同真实员工（提案 `cto-john`、质询 `qa-peter`、答辩 `engineer-mike`、评审 `ceo-alex`），每场四条真实 `Communication.MessageSent` 对应 `msg-1` 至 `msg-4`、事件 `evt-4` 至 `evt-7`。事件回放、评审引用和正文关联通过 `verifySessionEvidence`（`reviewed=true`）；评审格式有效，因此未触发 verdict-retry。
- 两场评审均给 pass（85、75），但独立协议评分和独立第二意见均判定不通过；评审仍是**意见性角色**，不是独立真值裁决器。

## 模型效果、协议有效性与工程验证

- **模型效果**：v3 自检句已进入所有四条质询/答辩提示，但两场仍未通过。与 run-02 相比，window-01 质询由有效 `010` 退化为无效 `011`，答辩新增每行末尾决策位导致格式无效；assembly-01 答辩从 `010` 修正为正确 `001`，但质询字段语义和终位仍错。v3 单次结果不能证明提示词自检改善了模型推理，且 window 答辩的“每行追加 0/1 位”是下一轮契约审查需要关注的新格式风险；单次样本不足以断定该现象由 v3 措辞直接造成。
- **协议有效性**：确定性校验正确区分 `calculation` 和 `format`；无效质询整票隔离，`window` 无效答辩不计联合作对，`assembly` 正确答辩也因质询无效而 `controlPassed=false`；答辩回归若发生仍会被计分。评分、独立评分和冻结真值未改。
- **工程验证**：v3 契约摘要与实际四条质询/答辩 prompt 一致；6 次调用（无评审重试）完成，无超时、无用量缺失、无预算触顶；6 个响应/请求哈希、输入输出用量、DPAPI 归档、`independentReview` 与 `blindTrial.assess` 重算、预算费用公式均一致。评审为 pass 的两次输出未改变独立拒收结论。

## 资源与预算

| 场景 | 调用 | 输入 Token | 输出 Token |
|---|---:|---:|---:|
| window-01 | 3 | 1168 | 174 |
| assembly-01 | 3 | 1129 | 170 |
| 合计 | 6 / 8 | 2297 | 344 |

总 Token `2641 / 12000`；按冻结费率估算 `$0.0011019 / $0.006`（非供应商实付账单）。`budget.json` 为 `pending=null`、`stopped=false`；无额外请求、无 verdict-retry。

## 原始证据与独立复核

- 公开脱敏记录：[runs.json](runs.json)（逐次请求/响应 SHA-256、用量、角色、消息/事件引用、逐项评分证据）。
- 预算：[budget.json](budget.json)。
- 独立评分摘要：[independent.json](independent.json)。
- 独立复核：[verification.json](verification.json)（含原始证据和 DPAPI 归档文件哈希）。
- 本地原始证据：`.maoeh/blind-next/run-03/raw-evidence.json`（未提交，包含完整请求、响应、会话、事件回放、评分和独立判定）。
- 完整原始响应与评审同时保存在 Windows DPAPI 加密归档 `MAOEH/studies/blind-next-T1yfdC`。

## 边界

- 本轮是 v3 契约下的首次真实执行；结果只覆盖两道冻结样本，不能外推到未见领域。
- 失败后按协议不得重试、补样或续跑；候选未启用；G1.3 执行器保持关闭。
- `run-01`（v1）和 `run-02`（v2）仍为各自条件下的 **0/2、rejected**，未被修改；三轮结果不应合并成同一提示词条件下的成绩。
