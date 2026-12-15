# N4 失败—返工确定性验收

- 日期：2026-12-15（Asia/Shanghai）
- 基线：`main` @ `8b5e049`（N3 后）；N4 代码/测试提交 `d1b785c`（本报告提交为其后的文档提交）
- 性质：**确定性/Mock 失败—返工验收** + 最小分类修复；不启动浏览器、不启用 G1.3 执行器、不调用真实模型、不产生 API 费用、不重跑历史实验
- 结论：**N4 确定性范围 PASS**；**G1.1 仍 PARTIAL、G1.4 仍 PARTIAL、G1.3 仍 BLOCKED**。本报告不把确定性验收写成真实浏览器执行器验收
- 历史保护：历史实验、冻结真值、评分标准、默认策略 `359a7a4`、事件回放与五阶段展示均未改动

## 1. 结论摘要

| 项目 | 状态 | 说明 |
| --- | --- | --- |
| N4 失败—返工确定性验收 | **PASS** | 失败识别、返工任务创建、人工审批、独立复验、重试上限、持久化/重启、越权/异常/重复边界均有确定性测试与证据 |
| G1.1 QA 失败判定 | **PARTIAL**（未升级） | 当前版本 qa verdict→workflow 失败/审批阻断的确定性路径通过；仍缺当前版本稳定、无人工介入的真实失败闭环/live 证据 |
| G1.4 测试失败自动返工 | **PARTIAL**（未升级） | 返工协调器、G1.3a 桥接、真实 TaskService 建任务、审批/重启/复验确定性通过；**未接入生产 HTTP/UI**，真实浏览器失败→返工→复验仍依赖 G1.3 |
| G1.3 隔离浏览器执行 | **BLOCKED**（不变） | 未实现/启用隔离执行器、容器/网络隔离；N4 未启用、未绕过 |
| G2.1 独立复核 | **PAUSED**（不变） | 不迭代提示词、不启用候选、不跑真实盲测 |
| G6.3 文档口径 | **PASS**（N3 后不变） | 当前基线/历史口径已同步；N4 更新当前基线与状态记录 |

**一句话**：确定性链路已经能证明“失败不会被当成通过、返工经过人工门禁且有上限、重启可恢复”；它**不能**证明真实浏览器执行、真实模型质量或生产自动返工已闭环。

## 2. 只读审计：现有实现、测试与真实调用链

### 2.1 G1.1 失败识别与审批阻断

现有实现（本轮未重写）：

- `packages/workflow-engine/src/workflow-verification.ts` 的 `evaluateVerification`：
  - testing 任务没有显式 `passed: true`（`false`、`'false'`、缺失）时判 `fail`，不会因为“有提交结果”而通过；
  - deterministic 规则缺必填输出键时判 `fail`；报告带 `passed !== true` 时也判 `fail`；
  - 非 testing 任务的业务字段 `passed` 不被误读为 QA 判定。
- `packages/workflow-engine/src/workflow-engine.ts` 的 `settleSubmitted` / `settleFailed`：
  - `verdict.kind === 'fail'` 进入失败分支；有 `rejected` 分支时 `Task.Rejected` → `Workflow.StepRejected` → `Workflow.InstanceAborted`；
  - 无 `rejected` 分支时走重试/重派，到 `maxAttempts` 后中止；`failed` 与 `rejected` 的 provenance 分开（F2）。
- `apps/api/src/planning-service.ts` 的交付审批：
  - `approve` 只对已完成的执行授予审批；
  - `reject` / `request_changes` 让执行进入 `failed`，不进入 approved handoff；
  - `request_changes` 后必须由人修改已确认方案、重新确认、再启动**新**执行；原执行/任务/产物保留；
  - 通用 `Workflow.Approve` 不能绕过交付工作台审批。
- 发布侧：`promotion` 只能来自已批准且完成的执行；`publication` 只能来自已确认的 promotion 且源审批仍是 approved；相关既有 HTTP 测试通过。

现有测试（N4 复用，未改断言）：

| 证据 | 覆盖 | 结果 |
| --- | --- | --- |
| [planning-qa-verdict-http.test.ts](../../tests/integration/planning-qa-verdict-http.test.ts) | 真实 API/调度器；仅 QA 的确定性认知响应被脚本化：`passed=false`、`'false'`、缺失 → execution `failed`、QA `rejected`、无 `ApprovalRequested`、审批不可用；`passed=true` → `awaiting_approval` | 4/4 通过 |
| [workflow-verification.test.ts](../../tests/unit/workflow-verification.test.ts) | QA 判定只接受显式布尔 true；缺失/非法/字符串 false 拒绝；非 testing 的 `passed` 字段不误读；无结果 pending | 6/6 通过 |
| [workflow-engine-start.test.ts](../../tests/unit/workflow-engine-start.test.ts) | QA 报告字段齐全时 `passed=false/'false'` 触发重派、`passed=true` 完成；缺输出键 → 中止；无 rejected 分支重试有上限 | 13/13 通过 |
| [generated-failed-branch.test.ts](../../tests/unit/workflow-engine/generated-failed-branch.test.ts) | 真实 `Task.Failed` 选择 failed 分支；`Task.Rejected` 选择 rejected 分支；`Task.Cancelled` 独立中止 | 4/4 通过 |
| [pause-terminal-branches.test.ts](../../tests/unit/workflow-engine/pause-terminal-branches.test.ts) | 暂停期间 failed/rejected 的 provenance 在 resume 后仍选择正确分支 | 4/4 通过 |
| [planning-approval-http.test.ts](../../tests/integration/planning-approval-http.test.ts) | 批准只有完成执行；`reject`/`request_changes` → `failed` 且不批准；人工改方案→确认→新执行；通用批准被拒；未到审批点被拒；并发审批只留一个决定 | 8/8 通过 |
| [promotion-http.test.ts](../../tests/integration/promotion-http.test.ts) | pending/rejected 执行不能作为 promotion 来源；已批准且完成的执行才能进入 M3.7 | 5/5 通过 |
| [publication-http.test.ts](../../tests/integration/publication-http.test.ts) | 未确认 promotion 不能创建 publication；发布只使用已确认来源/源审批检查 | 通过（全量 verify） |
| [workflow-engine-approval.test.ts](../../tests/unit/workflow-engine-approval.test.ts) | 审批越权/系统裁决被拒/未到审批点/拒绝后中止/并发/重复决定；review 验证 pending→通过 | 8/8 通过 |

### 2.2 G1.4 返工协调器与 G1.3a 桥接

现有实现（本轮只修一处分类映射，见 §3）：

- `apps/api/src/acceptance-contract.ts`：
  - `summarizeAcceptanceResult` 以 `failed > timed_out > unavailable > not_run > passed` 派生总状态，调用方不能顶层伪造 pass；
  - `acceptanceFailureEvidence` 只在失败/超时/不可用/异常时产生证据；`passed`/`not_run` 返回 `null`，不制造返工。
- `packages/task-system/src/rework.ts`：
  - `analyze` 把证据映射为 assertion/timeout/environment/exception/unknown 与 low/high 风险；
  - `request` 按 `runId` 幂等；高风险在审批前**不创建**任务；低风险才创建；
  - `approve`/`reject` 需授权回调、拒绝需理由、空白 reviewer 被拒；高风险批准后才建任务；
  - `run` 有 `maxAttempts` 上限（默认 2，clamp 1–5）；先记录 executing，再执行；执行/复验异常转为可审查状态；只有复验通过才能 `passed`；
  - `createTaskReworkCoordinator` 通过真实 `TaskService.dispatch` 创建返工任务，保留源任务的 position/requiredSkills/verification/maxAttempts/priority；
  - `createFileReworkStore` 追加式持久化；重启时恢复记录、跳过截断尾行，并把中断的 `executing`/`awaiting_reverification` 收敛为 exhausted 或 awaiting approval，避免自动重跑。

**真实调用链审计结论（重要边界）**：

```text
真实 QA 失败（确定性认知）
  → workflow-engine.evaluateVerification → settleFailed
  → Task.Rejected / Workflow.StepRejected / Workflow.InstanceAborted
  → 无审批门 / 不能进入 approved handoff（G1.1 既有 HTTP 测试）

真实交付审批（HTTP）
  → reject / request_changes → execution=failed
  → 人工修改方案 → confirm → 新 execution（不自动建返工任务）
  → 原执行、任务、产物保留（G1.1 既有 HTTP 测试）

N4 确定性验收链（库 + 真实 TaskService，无 HTTP 路由）
  → acceptanceFailureEvidence(AcceptanceRunResult)
  → createTaskReworkCoordinator / createReworkCoordinator
  → TaskService.dispatch（真实任务/事件）
  → run → execute（测试替身/确定性执行）
  → verify（独立回调）→ passed / retry / awaiting approval / exhausted
  → file store → 重启恢复
```

- `rg` 核对：`createReworkCoordinator` / `createTaskReworkCoordinator` / `acceptanceFailureEvidence` 在 `apps/api/src`、`apps/web/src` 中**没有生产调用点**；G1.4 是任务系统库 + 测试/验收层协调器，**没有 HTTP/UI 自动返工入口**。`acceptanceFailureEvidence` 只在测试与 `planning-types` 的 schema 引用中出现；G1.3a 契约/桥接未接生产路由。
- 因此真实“浏览器失败 → 自动返工 → 复验”仍为 **BLOCKED/PARTIAL**：G1.3 执行器 BLOCKED；G1.4 未接入生产；N4 只证明确定性协调层与真实 TaskService 建任务链。
- 本轮未新增生产 API、未把协调器接进 UI、未启用 G1.3、未新增事件类型或默认策略。

## 3. N4 范围内发现的缺陷与最小修复

### 3.1 缺陷：G1.3a `assertion` 被 G1.4 降级为 `unknown`

- 现象：新验收链用 G1.3a 的 `AcceptanceCheckOutcome`（`errorCategory: 'assertion'`）生成失败证据，交给 `createReworkCoordinator` 后，`analysis.category` 为 `unknown`，应为 `assertion`。
- 根因：`rework.ts` 的 `categoryOf` 只识别旧 G1.4 调用方的 `scenario_assertion`，而 G1.3a `ACCEPTANCE_ERROR_CATEGORIES` 使用 `assertion`。既有测试没发现：
  - `acceptance-contract.test.ts` 的桥接测试用 `security_violation`，本来就期望 `unknown`；
  - `rework-coordinator.test.ts` 的内部证据用 `scenario_assertion`，不经过 G1.3a。
- 影响：断言失败仍按低风险创建返工任务，但分类错误，会误导返工原因/统计；不是“假通过”，但属于失败识别口径不一致。
- 修复（最小）：`packages/task-system/src/rework.ts` 的 `categoryOf` 同时接受 `assertion`（G1.3a）与 `scenario_assertion`（旧调用方），二者归 `assertion`；security/timeout/unavailable/exception 分支不动。
- 验证：新验收链断言 `category: 'assertion'`；既有 `rework-coordinator` 的 `scenario_assertion` 测试继续通过；未改评分、真值、默认策略或审批/发布语义。

### 3.2 未修改的边界

- 未把返工协调器接入 HTTP/UI；未新增自动返工/自动发布；未启用 G1.3 执行器。
- `security_violation` 仍按既有 G1.4 规则归 `unknown`（高风险由 location/环境规则决定）；既有桥接测试期望如此，未扩大改动。
- 未改 `workflow-verification`、workflow engine、审批、promotion/publication、TaskService 或默认策略。
- 持久化边界：`approve` 先调用外部 `createReworkTask`、再保存记录；若任务创建成功而 store 写入失败，二者无事务回滚，重启后理论上可能重试建任务。该窗口属于 G1.4 生产化/存储事务范围，N4 未接入生产且未改；本报告保留为残余风险，不称为已覆盖。

## 4. 验收矩阵

| 要求/边界 | 覆盖证据（新增/既有） | 结果 |
| --- | --- | --- |
| 成功路径 | 新验收：低风险 acceptance 失败 → 真实返工任务 → execute → 独立 verify → passed；既有 QA `passed=true` → awaiting approval | PASS |
| 失败识别 | 既有 QA `false/'false'/缺失` → failed、无 ApprovalRequested；新映射：timeout/unavailable/exception/assertion；`passed`/`not_run` 不产生返工证据 | PASS（确定性） |
| 返工任务创建 | 新验收：真实 `TaskService.dispatch`；保留 position/requiredSkills/verification/maxAttempts；高风险审批前任务数不变 | PASS |
| 重试上限 | 既有 `rework-coordinator`：2 次后 exhausted；新验收：verify 两次失败后 exhausted，第三次 `rework_not_runnable`；执行 2 次、任务 1 个 | PASS |
| 人工审批 | 新验收：高风险 unavailable → awaiting approval；重启后仍 pending；未授权 reviewer 拒绝；空白 reviewer 拒绝；拒绝需理由；批准后才建 1 个任务；重复批准拒绝；拒绝后 blocked；既有 M3.6 HTTP 审批/拒绝/request_changes | PASS（确定性/HTTP 既有） |
| 独立复验 | 新验收：execute `passed=true` 后 verify 才调用；verify 看到 awaiting_reverification；verify false 不通过；既有 verifier 异常 → exhausted | PASS（回调级，不是独立组织角色） |
| 状态持久化与重启 | 新验收：文件 store 重启后 passed/awaiting approval 保持、任务不重建；既有中断 executing/awaiting_reverification 恢复、截断尾行恢复、重复 request 幂等 | PASS |
| 越权 | 新验收：非授权 reviewer 被拒；无 DispatchWork 的 actor 建返工任务失败 → blocked、零任务；既有 workflow approval authority 拒绝/通用审批绕过被拒 | PASS（确定性/HTTP 既有） |
| 异常 | 既有 `rework-coordinator`：executor/verifier 抛异常 → exhausted/可审查状态；新映射：`scenario_exception` → exception；workflow 失败/中止分支既有测试 | PASS |
| 重复执行 | 新验收：并发 `run` 只有一个执行、另一个 `rework_not_runnable`；既有重复 request 返回同记录、重复 run 被拒；HTTP 并发审批只有一个决定 | PASS |
| 审批后任务创建失败 | 既有/新增 unit：approve 时 createReworkTask 返回 null → blocked、approval approved 但任务为空、不可运行 | PASS |
| 发布门禁 | 既有：pending/rejected execution 不能创建 promotion；未确认 promotion 不能创建 publication | PASS（既有） |
| 真实浏览器执行 | 无（G1.3 BLOCKED；未启用、未绕过） | **BLOCKED / 未验证** |

## 5. 专项测试与 `pnpm verify`

### 5.1 专项命令

```powershell
# 失败/返工/QA/审批/分支（8 文件）
pnpm exec vitest run tests/unit/rework-coordinator.test.ts tests/unit/api/acceptance-contract.test.ts tests/acceptance/failure-rework.test.ts tests/unit/workflow-verification.test.ts tests/unit/workflow-engine-start.test.ts tests/unit/workflow-engine/generated-failed-branch.test.ts tests/unit/workflow-engine/pause-terminal-branches.test.ts tests/unit/workflow-engine-approval.test.ts
# → 8 文件 / 58 测试通过

# 真实 HTTP 失败判定、人工审批/request_changes、promotion 来源门禁（3 文件）
pnpm exec vitest run tests/integration/planning-qa-verdict-http.test.ts tests/integration/planning-approval-http.test.ts tests/integration/promotion-http.test.ts
# → 3 文件 / 17 测试通过
```

### 5.2 完整门禁

`d1b785c`（干净代码/测试树）执行 `pnpm verify`：**10 步全部通过**；显式 Mock，无真实模型/API 费用；`trackedChanges=0`、`status=passed`、`liveCalls=not_run`。报告：`.maoeh/acceptance/2026-12-15T04-52-50-965Z-44256/report.json`（本机未跟踪）。

| 检查 | N4 结果 | 与 N3 对比 |
| --- | --- | --- |
| 架构守卫 / dependency-cruiser | 11 文件 / 62 测试 | 不变 |
| 单元测试 | **172 文件 / 1386 测试** | N3 172/1384；新增 2 项（映射 + 审批后创建失败） |
| 集成测试 | 70 文件 / 272 测试；preview 1 文件 / 2 测试 | 不变 |
| Acceptance runtime | **10 文件 / 30 测试** | N3 9/25；新增 `failure-rework` 5 项 |
| Simulation | 4 文件 / 25 测试 | 不变 |
| typecheck / lint / build / 启动冒烟 | 通过 | — |

文档修改后的最终复跑：`2026-12-15T04:57:18.215Z`–`04:58:39.868Z`，报告 `.maoeh/acceptance/2026-12-15T04-57-18-214Z-45328/report.json`（本机未跟踪）；`gitHead=d1b785c`、`trackedChanges=4`（仅 README/口径/计划/证据索引 4 个跟踪文档；N4 报告为新增未跟踪文件）、`status=passed`、`mode=mock`、`liveCalls=not_run`；分项与上表一致（unit 172/1386、acceptance 10/30 等）。

> `pnpm verify` 仍不包含真实模型、浏览器 E2E、G1.3 执行器或全量 `pnpm test`；N4 未重跑浏览器 smoke；N2 的浏览器 smoke 是 UI 导航的既有独立证据，不是失败/返工执行器验收。

## 6. 边界、残余风险与未做项

1. **不冒充真实执行器**：N4 没有启动浏览器、没有运行交付物、没有启用 G1.3；`execute`/`verify` 是确定性测试替身/协调器回调。报告与 README/口径表均明确。
2. **G1.4 未生产化**：协调器是库层 + 验收层；`acceptanceFailureEvidence` 桥接未接入 HTTP/UI；因此“真实浏览器失败→自动返工→复验”仍 BLOCKED/PARTIAL，N4 不宣称 G1.4 完成。
3. **“独立复验”是回调级**：`verify` 是注入的独立步骤，测试证明“execute 通过不能跳过 verify、verify false 不通过”；没有独立组织角色/认证，不声称“独立第三方”。
4. **“人工审批”在返工库层是授权回调**：`authorizeApproval` 由调用方注入；真实 HTTP 人工审批（M3.6）另有既有测试；N4 未给返工库新增 HTTP 审批路由。
5. **存储/外部副作用非事务**：`approve` 建任务与记录保存之间无分布式事务，store 写入失败后的重复建任务窗口未覆盖（见 §3.2）；这是 G1.4 生产化前的残余风险。
6. **G1.1 仍 PARTIAL**：QA 失败判定/审批阻断的确定性测试通过；当前版本的真实模型/真实浏览器失败闭环、无人工介入稳定性未验证。
7. **不重跑历史**：历史实验、冻结真值、评分、默认策略、M3 live 记录、G2.1 运行均未改、未重跑；G2.1 保持 PAUSED，G3 暂缓，G6.1 仍 PARTIAL。
8. **N4 只修一处代码**：`assertion` 分类映射；未改 workflow engine、审批、发布、TaskService 或默认策略；未新增事件/API。

## 7. 状态与下一步

- **N4 确定性范围 PASS**；G1.1 **PARTIAL**、G1.4 **PARTIAL**、G1.3 **BLOCKED**；G6.3 **PASS**（口径同步）；G6.1 **PARTIAL**；G2.1 **PAUSED**；G4/G5 既有 PASS 保持。
- 本轮不进入 N5；不启动真实模型、真实浏览器执行器或历史实验重跑。
- 若未来要把 G1.4 升级为生产自动返工：需单独设计 HTTP/UI 入口、审批授权/审计、任务创建与记录的事务/幂等方案，并重新做安全评审；G1.3 真实浏览器执行仍需单独授权与隔离验收。
- 下一步建议：材料冻结/答辩前抽查；G1.3/G1.4 保持诚实边界；任何 live 或真实浏览器验证另行立项。

关联：[N3 当前基线口径](N3_CURRENT_BASELINE_EVIDENCE_SYNC.md) · [N1 七阶段验收](N1_SEVEN_STAGE_ACCEPTANCE.md) · [N2 阶段导航](N2_SEVEN_STAGE_NAVIGATION.md) · [G1–G6 计划](G1_G6_NEXT_PHASE_PLAN.md) · [数字口径](NATIONAL_FINAL_METRICS.md)
