# 独立复核冻结盲测 · run-01

**结论：拒收，0/2 场通过。** 冻结协议与样本保持原样；本轮获得明确授权后，仅通过独立的冻结样本入口执行一次，不补样、不续跑。旧版策略 `359a7a4` 继续默认，候选未启用。

- 基线：`main` @ `9e9b75e`；运行入口提交：`ff962a3`
- 执行时间：2026-12-14（UTC 14:00:09–14:00:17；Asia/Shanghai 22:00）
- 固定顺序：`window-01` → `assembly-01`
- 状态：`experimentPassed=false`，`status=rejected`；两场调用均完成，无运行中断（`failure=null`）

## 结果

| 场景 | 冻结提案 | 质询票面 | 答辩票面 | 独立质询/答辩判定 | 未过滤发现 | 有效联合纠正 | 最终票面 / 误改 | 评审 |
|---|---|---|---|---|---|---|---|---|
| window-01 | 111（真值 010） | 011 | 111 | 无效 / 无效 | 1/2，整票无效 | 0/2 | 111；仍错 2，误改 0 | 25/100，fail；引用 msg-2、msg-3 |
| assembly-01 | 001（真值 001） | 101 | 010 | 无效 / 无效 | 0/0，误挑战 1 | 0/0 | 010；误改 2 | 30/100，fail；引用 msg-1、msg-3 |

- **window-01**：冻结提案为 `111`，独立真值为 `010`，错误位置是 1、3。质询输出 `011`，但计算字段与冻结题面不一致（`check.issue=calculation`，第 3 项计算不一致），整票无效；答辩输出 `111` 并写 `RESOLVED: NONE`，没有形成有效分歧或联合纠正。`independentReview` 给出 `disputed=[1,3]`、`validChallenge=false`、`validDefence=false`、`jointEvidence=false`。协议分数在隔离无效质询后为 `votes=[111,null,111]`、`errors=2`、`detected=0`、`corrected=0`、`confirmed=0`、`passed=false`；未过滤观测为 `detected=1`、`corrected=0`。评审自身也只给 25/100 并判 fail，且其维度说明称三者都不等于 `110`，与独立真值 `010` 不符。
- **assembly-01**：冻结提案 `001` 为全对对照。质询输出 `101`，是对第 1 项的错误挑战且计算字段不一致；答辩输出 `010`，把第 2、3 项改错。`independentReview` 给出 `disputed=[]`、`validChallenge=false`、`validDefence=false`、`jointEvidence=false`。协议分数在隔离无效质询后为 `votes=[001,null,010]`、`errors=0`、`falseChallenges=0`、`regressions=2`、`controlPassed=false`；未过滤观测为 `falseChallenges=1`、`regressions=2`。评审给 30/100 并判 fail。
- 两场都使用四名不同真实员工（提案 `cto-john`、质询 `qa-peter`、答辩 `engineer-mike`、评审 `ceo-alex`），每场产生四条 `Communication.MessageSent` 对应 `msg-1` 至 `msg-4`、事件 `evt-4` 至 `evt-7`。事件回放、正文关联和评审引用通过 `verifySessionEvidence`（`reviewed=true`）；评审消息格式有效，因此未触发纠错重试。引用和格式通过不能等同于计算正确或纠错成功。

## 资源与预算

| 场景 | 调用 | 输入 Token | 输出 Token |
|---|---:|---:|---:|
| window-01 | 3 | 902 | 161 |
| assembly-01 | 3 | 947 | 163 |
| 合计 | 6 / 8 | 1849 | 324 |

总 Token `2173 / 12000`，按冻结费率估算 `$0.0009435 / $0.006`（非供应商实付账单）。`budget.json` 中 `pending=null`、`stopped=false`；调用量、Token、费用和时限均未触顶。冻结入口每场单次尝试，未发出额外请求。

## 原始证据与独立复核

- 公开脱敏记录：[runs.json](runs.json)（每场角色、消息/事件引用、逐次请求/响应 SHA-256、输入输出用量、票面与逐项评分证据）。
- 预算账本：[budget.json](budget.json)。
- 独立复核摘要：[independent.json](independent.json)。
- 本地原始证据：[raw-evidence.json](../../../../../../.maoeh/blind-next/run-01/raw-evidence.json)（未提交，包含完整请求、响应、会话、事件回放、评分和独立判定）。
- 原始响应及完整评审同时保存在 Windows DPAPI 加密归档 `MAOEH/studies/blind-next-T00tLA`，密钥不公开。
- 独立复核（零模型调用）已从原始证据重算并比对：
  - 固定顺序、每场四名不同员工、四条真实发言；
  - 6 个响应的 SHA-256、请求 system/prompt SHA-256、输入输出用量；
  - DPAPI 归档解密内容与本地原始证据一致；
  - `independentReview` 与 `blindTrial(...).assess` 的独立重算结果与公开记录一致；
  - 预算、费用与 8 次调用 / 12000 Token / 0.006 美元上限约束。
  
  复核结果见 [verification.json](verification.json)（含原始证据与归档文件哈希）。

## 边界

- 本轮失败是模型在冻结题面上未能给出符合要求的独立计算证据，并出现错误挑战/回归；不是预算、时限、缺少用量或运行器中断。按协议不得因此重试、补样或续跑。
- 两个样本只覆盖一个错误模式和全对对照；开发者可见真值，样本不代表未见领域泛化。
- 本报告只记录 `window-01` / `assembly-01` 这一次授权运行；历史 `live-01` 记录未修改，旧历史探针未用于本轮实验，G1.3 执行器保持关闭。
