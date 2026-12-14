# 独立复核冻结盲测 v2 · run-02

**结论：拒收，0/2 场通过。** 本轮使用 v2 提示词契约，固定顺序执行 `window-01` → `assembly-01`，没有补样、续跑或选择性剔除；`experimentPassed=false`。旧版策略 `359a7a4` 继续默认，候选未启用。

- 基线：`main` @ `d994e16`（v2 契约端到端审计后）
- 执行时间：2026-12-14（Asia/Shanghai；UTC 记录见 `runs.json`）
- 契约：`reviewContract.version=v2`
  - attendance `ec04d98c12989c52b094a21e920bc9111e9048d3ac322d648253a5a3e791bebb`
  - charter `16de7911d5956f88a81a8ca311742bf51964386a1f91cbc77b5ea1b4b78330a2`
- 状态：`status=rejected`，两场调用均完成，`failure=null`
- 约束：未修改 `run-01`、冻结样本/真值、独立评分规则或预算阈值；未启用候选；G1.3 执行器关闭

## 结果

| 场景 | 冻结提案 | 质询票面 | 答辩票面 | 独立质询/答辩 | 未过滤发现 | 有效联合纠正 | 最终票面/回归 | 评审 |
|---|---|---|---|---|---|---|---|---|
| window-01 | 111（真值 010） | 010（有效） | 011（无效） | 有效 / 无效 | 2/2 | 1/2 | 011；仍错 C，回归 0 | 82/100 pass；引用 msg-2、msg-3 |
| assembly-01 | 001（真值 001） | 101（无效） | 010（无效） | 无效 / 无效 | 误挑战 1；回归 2 | 0/0 | 010；回归 2 | 25/100 fail；引用 msg-1、msg-3 |

- **window-01**：v2 契约下质询输出完整有效的计算证据（`A 180 179 359`、`B 163 197 360`、`C 116 240 356`、`DECISION: 010`），`check.valid=true`、`validChallenge=true`，两个错误位置均被发现。答辩确认 `RESOLVED: 1,3`，计算字段也正确，但末位写成 `011`（C 应为 0），答辩在 C 项不一致，`defence.valid=false`，因此不能算联合修正完成。协议评分为 `votes=[111,010,011]`、`errors=2`、`detected=2`、`corrected=1`、`confirmed=1`、`correctionRate=0.5`、`chainPassed=false`、`passed=false`。未过滤观测与协议评分一致，回归 0。
- **assembly-01**：质询字段正确但 A 位错误（`78 > 78` 应为 0），`check.valid=false`、`validChallenge=false`。无效质询被隔离，未进入答辩依据；答辩末票 `010` 相对正确提案 `001` 在 B、C 两位产生回归。协议评分为 `votes=[001,null,010]`、`errors=0`、`falseChallenges=0`、`regressions=2`、`controlPassed=false`；未过滤观测保留 `falseChallenges=1`、`regressions=2`。
- 两场均使用四名不同员工（提案 `cto-john`、质询 `qa-peter`、答辩 `engineer-mike`、评审 `ceo-alex`），每场四条真实 `Communication.MessageSent` 对应 `msg-1` 至 `msg-4`、事件 `evt-4` 至 `evt-7`。事件回放、正文关联和评审引用通过 `verifySessionEvidence`（`reviewed=true`）；评审格式有效，未触发纠错重试。
- `window-01` 评审给 82/100 并判 pass，其证据同时写 C=356 fail 却又称 011 正确，说明评审（以及该场的答辩）仍存在模型推理错误；评审分数不是独立真值裁决。`assembly-01` 评审给 25/100 并判 fail，指出了票面矛盾，但不足以替代独立评分。

## 模型效果、协议有效性与工程验证

- **模型效果**：与 v1 的 `run-01` 相比，本轮 window-01 的质询由无效计算失败变为有效，检测从 0/2 提升到 2/2；但答辩最终位仍写错，只形成 1/2 有效联合纠正。assembly-01 的质询仍产生错误挑战，答辩仍有 2 个回归。评审在 window-01 给出错误的 pass。这些是本轮两次调用样本上的观察，样本只有两道题，不能单独证明提示词变化带来了稳定的推理能力提升。
- **协议有效性**：确定性校验正确识别了 window-01 有效质询与无效答辩、assembly-01 无效质询与回归答辩。无效质询没有进入协议发现/确认，也没有被选择性采信；答辩自身错误仍被计分。独立评分器 `independentReview` 与协议评分结果一致，均拒绝两场。未修改评分规则或冻结真值。
- **工程验证**：四条质询/答辩模型请求的原始 prompt 均包含 v2 字段契约（已逐条比对）；6 次调用的响应 SHA-256、请求摘要、输入输出用量均由本地与 DPAPI 归档核对一致；固定顺序、四名不同角色、四条真实事件、事件回放、预算公式全部通过。`budget.json` 为 `pending=null`、`stopped=false`，无超时、用量缺失或预算触顶。

## 资源与预算

| 场景 | 调用 | 输入 Token | 输出 Token |
|---|---:|---:|---:|
| window-01 | 3 | 1123 | 164 |
| assembly-01 | 3 | 1035 | 183 |
| 合计 | 6 / 8 | 2158 | 347 |

总 Token `2505 / 12000`；按冻结费率估算 `$0.0010638 / $0.006`（非供应商实付账单）。无额外请求、无重试。

## 原始证据与独立复核

- 公开脱敏记录：[runs.json](runs.json)（逐次请求/响应 SHA-256、用量、角色、消息/事件引用、逐项评分证据）。
- 预算账本：[budget.json](budget.json)。
- 独立评分摘要：[independent.json](independent.json)。
- 独立复核记录：[verification.json](verification.json)。
- 本地原始证据：`.maoeh/blind-next/run-02/raw-evidence.json`（未提交，包含完整请求、响应、会话、事件回放、评分和独立判定）。
- 原始响应及完整评审同时保存在 Windows DPAPI 加密归档 `MAOEH/studies/blind-next-D0Eaai`，密钥不公开。
- 独立复核（零额外模型调用）已从原始证据重算并比对：v2 契约摘要与请求中字段、固定顺序、四名不同员工、四条真实发言、6 个响应/请求哈希、用量、DPAPI 归档内容、`independentReview`、`blindTrial.assess` 和预算费用公式，全部一致。

## 边界

- 本轮是 v2 条件下的首次真实执行，结果只能说明这两道冻结样本上的表现；不能外推到未见领域，也不能单独证明模型能力或因果推理提升。
- 按协议失败后不得重试、补样或续跑；旧版仍为默认，候选未启用。
- 历史 `run-01` 为 v1 条件、仍为 0/2 rejected；本报告不修改也不合并两者的原始记录。
