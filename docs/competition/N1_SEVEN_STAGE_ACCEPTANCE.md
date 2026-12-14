# N1 七阶段主线当前基线端到端验收

- 日期：2026-12-14（Asia/Shanghai）
- 基线：`main` @ `6813083`
- 性质：当前基线验收；**无真实模型调用、无 API 费用**；未修改 G2.1 暂停状态、G1.3 BLOCKED 状态、历史实验、冻结真值、评分标准或默认策略 `359a7a4`
- 验收结论：**PASS（确定性/Mock 全链路）**。七阶段 API、事件、工作流、任务、审批、推广、本地发布、重启恢复和发布追溯全部通过；未发现七阶段业务实现缺陷
- 重要边界：本验收使用 **Mock 认知**，不是 Live 模型验收；未运行浏览器 E2E、未启用 G1.3、未做公网发布

## 1. 审计结论与复用方式

### 1.1 只读审计发现

在修改任何测试前，逐项核对了现有 M3/G6.1 资产：

| 现有资产 | 审计结论 |
| --- | --- |
| [M3 七阶段总验收](M3_END_TO_END_ACCEPTANCE.md) | 有 2026-11-15 的一次真实 live 七阶段 7/7 PASS；早于 G2.2、G1.3a、G6.1 和当前基线，不是当前版本的验收 |
| [observability-events.test.ts](../../tests/integration/observability-events.test.ts) | 已用持久化事件日志跑通 requirement→plan→execution→approval→promotion→publication，并做一次重启；但未验证计划编辑、全部七阶段事件、发布页 HTTP、完整追溯、重启后的执行/审批/发布状态 |
| [planning-http.test.ts](../../tests/integration/planning-http.test.ts)、[planning-plan-http.test.ts](../../tests/integration/planning-plan-http.test.ts)、[planning-execution-http.test.ts](../../tests/integration/planning-execution-http.test.ts)、[planning-approval-http.test.ts](../../tests/integration/planning-approval-http.test.ts)、[promotion-http.test.ts](../../tests/integration/promotion-http.test.ts)、[publication-http.test.ts](../../tests/integration/publication-http.test.ts) | 各阶段分别覆盖较完整；但分散在多个 fixture，不能替代一次当前基线全链路验收 |
| [planning-execution-restart.test.ts](../../tests/integration/planning-execution-restart.test.ts) | 覆盖持久化事件日志 + 重启 + 审批；未延伸到推广/发布 |
| [publication-restart.test.ts](../../tests/integration/publication-restart.test.ts) | 覆盖发布记录/页面重启；使用 `eventLogPath:null`，不证明事件日志/工作流整体重启恢复 |
| G6.1 `pnpm verify` / G6.1 验收 | 10 步本地验收通过；不含七阶段全链、浏览器 E2E、真实模型或 G1.3 |

**复用决定**：不新建第二套七阶段 harness，不新增脚本或重复 fixture；直接扩展现有 `observability-events.test.ts` 的 M3.9 全链路用例，使其同时成为 N1 当前基线验收。生产代码本轮未改动。

### 1.2 验收入口

```powershell
pnpm exec vitest run tests/integration/observability-events.test.ts
```

测试使用临时目录、持久化事件日志 `events.jsonl`、临时 planning store；`startApiServer` 在随机回环端口启动，不上演示公司、不写 `.maoeh/audit`、不调用任何真实模型。`/api/llm` 在链路开始前和重启后均断言为 `mock`；推广 provenance 断言为 `mock`。

## 2. 七阶段逐项验收矩阵

| 阶段 | 真实实现/API | 状态与事件证据 | 重启/持久化证据 | 结果 |
| --- | --- | --- | --- | --- |
| ① 需求沙盘 | `POST /api/requirements/analyze`、`PUT /api/requirements/:id`、`POST /api/requirements/:id/confirm`；Planning 服务、planning store | 需求版本确认；`Document.RequirementAnalyzed` ×1、`Document.RequirementConfirmed` ×1，Theater 阶段 `sandbox`；`GET /requirements/:id` 的当前版本为 confirmed | 重启后 `GET /requirements/:id`、历史事件、`Document.Requirement*` 仍在 | **PASS**（分析文本由 Mock 生成，不代表 live 模型质量） |
| ② 智能体编排 | `POST /api/orchestrations`；能力→岗位路由、真实员工席位、draft workflow instance | `orchestration.status=ready`；`Workflow.InstanceStarted` → 阶段 `orchestration`（draft context）；未创建 Task；`GET /orchestrations/:id` 可读 | 重启后编排记录、requirement 关联与事件仍在 | **PASS**（确定性编排，不调用模型） |
| ③ 调整画布 | `POST /api/plans`、`PUT /api/plans/:id`（人工调整 node-1 标题/验收）、`POST /api/plans/:id/confirm`；planning store 版本 | Plan v1 → 编辑 v2（draft，`validation.ok=true`）→ 确认 v3（confirmed）；`GET /plans/:id` 有 3 个版本，v2 保留人工修改；`Workflow.StepAssignmentOverridden` ×3 → 阶段 `canvas`；执行使用 planVersion 3 | 重启后 v2 编辑内容、v3 confirmed、`GET /plans/:id/confirmed`、`execution.planVersion=3` 仍在 | **PASS**（见 §3 事件边界） |
| ④ 任务实施 | `POST /api/plans/:id/start`；真实 kernel/workflow-engine/TaskSystem/Agent 调度；Mock 认知决策 | `Workflow.InstanceStarted`、`Task.Created/Assigned/Accepted/Started/ProgressReported/Completed`、`Workflow.StepEntered/Completed`；3 个任务全部 completed、均有 artifacts；审批前 `awaiting_approval`、approval `open`；审批后 execution `completed`、workflow `completed` | 重启后 execution 仍 `completed`、3 tasks completed、artifacts 与 workflow `completed`/approval `granted` 一致 | **PASS**（真实工作流/任务/事件；模型认知为 Mock） |
| ⑤ 交付审批 | `POST /api/execution-approvals/:id/decide {action:'approve'}`；审批门/历史 | `Workflow.ApprovalGranted` → 阶段 `approval`；审批记录 `approve`、decidedBy、taskIds×3、artifacts；执行 `completed`；`GET /execution-approvals/:id` 历史 ×1；`approved` 列表含该 execution | 重启后审批历史 ×1、approved 列表、execution/approval 状态保持 | **PASS** |
| ⑥ 推广 | `POST /api/promotions`、`PUT /api/promotions/:id`（人工改标题）、`POST /api/promotions/:id/confirm` | Promotion v1 → 编辑 v2 → 确认 v3；`provenance.mode=mock`；`Document.PromotionGenerated` ×1、`Document.PromotionConfirmed` ×1 → 阶段 `promotion`；`GET /promotions/:id/confirmed` 为 v3 | 重启后 v2 编辑版本、v3 confirmed、事件仍在 | **PASS**（生成内容为确定性 Mock） |
| ⑦ 发布 | `POST /api/publications`、`POST /api/publications/:id/confirm`、`POST /api/publications/:id/publish`；本地页面/manifest | `Document.PublicationDrafted/Confirmed/Published` → 阶段 `release`；`local_page`/`local_manifest` 均 `published`；`GET publicPath` 返回 200 且包含 `LOCAL PUBLICATION`；发布记录保存 requirement/plan/execution/approval/promotion 版本与 artifacts/taskIds | 重启后发布记录、publicPath、页面 HTTP 200、所有追溯字段仍在 | **PASS（本地发布范围）** |

补充验证：

- **七阶段 Theater 事件覆盖**：`sandbox`、`orchestration`、`canvas`、`implementation`、`approval`、`promotion`、`release` 七个阶段在链路结束和重启后均有至少一个真实事件；各阶段有对应事件类型断言。
- **发布反向追溯**（重启前、重启后均校验）：

```text
publication
  → requirementId + requirementVersion      → GET /requirements/:id（confirmed）
  → planId + planVersion                    → GET /plans/:id/confirmed（confirmed）
      → orchestrationId + requirementId     → GET /orchestrations/:id
  → executionId + workflowInstanceId         → GET /executions/:id（completed, 3 tasks, artifacts）
  → approvalId                               → GET /execution-approvals/:id（approve, taskIds/artifacts）
  → promotionId + promotionVersion           → GET /promotions/:id/confirmed（confirmed）
  → sourceArtifacts + taskIds                → 发布记录本身
  → publicPath                               → 重启后 HTTP 200
```

- **重启恢复**：关闭 API 后，以同一 `eventLogPath`、同一 `planningDir` 重启；事件历史、requirements、orchestration、plan 版本/confirmed、execution、workflow、tasks、approval、promotion 版本、publication、本地页面与完整追溯全部恢复。测试输出显示重启恢复 `51 events, 6 employees`。

## 3. 缺陷、修复与架构边界

### 3.1 已修复：N1 验收覆盖缺口（测试层）

原 `observability-events.test.ts` 已有全链 fixture，但缺少：

1. 调整画布阶段的真实人工编辑（原链路直接确认未编辑的 v1 计划）；
2. 推广方案的人工编辑与版本核对；
3. `execution` 任务/artifacts/workflow 状态、`plans` 3 个版本、`promotions` 3 个版本断言；
4. 七阶段 Theater 事件覆盖矩阵与各阶段边界事件；
5. 发布 `publicPath` 的 HTTP 200、发布页内容、workspace 追溯字段；
6. 重启后的 execution/workflow/tasks/approval/publication/页面/追溯验证；
7. `/api/llm` 与推广 provenance 的显式 Mock 断言。

**修复**：在原有 M3.9 全链 fixture 上扩展，不新建 harness、不改生产实现。修复后 N1 测试通过。

### 3.2 已修复：测试启动端口可落入 fetch 禁用端口（测试层）

验收过程中有一次测试启动阶段出现 `fetch failed: bad port`，重跑即恢复；随后连续 5 次运行均通过。

- **已确认**：错误来自 WHATWG `fetch` 的 `bad port` 校验，不是连接拒绝或业务接口错误。
- **根因判断**：Windows 动态端口范围 `1024–59999` 覆盖了 `fetch` 的禁用端口（如 6000、10080 等）；`startApiServer(0)` 随机绑定可能落入这些端口。具体失败端口未记录，因此该端口号属于推断，不是已记录事实。
- **最小修复**：测试内新增 `startAcceptanceServer()`；对 OS 分配的端口先做只读 `/api/llm` 探测，若 fetch 拒绝则关闭并重新绑定，最多 5 次；只影响测试，不涉及产品代码/模型调用。修复后 N1 测试连续 5 次通过。
- **残留**：其它测试仍使用 `startApiServer(0)`，理论上同样有小概率问题；本项只加固了 N1 验收，未扩大为全仓测试基础设施改造。

### 3.3 架构边界（非本轮缺陷，明确记录）

- **阶段 ③ 的计划编辑/确认不是事件**：M3.4 的设计是 planning store 中的不可变 plan 版本（v1→v2→v3），不是 `Workflow.DraftConfirmed`。事件日志中 `canvas` 阶段的真实事实来自 `Workflow.StepAssignmentOverridden`（编排选座 pin + 实际改派同步）。本验收通过 plan 版本记录、confirmed 版本和 execution `planVersion` 证明编辑与确认；重启后这些 planning store 版本仍存在。
- 如果未来要求“每一次计划编辑/确认都必须直接成为事件”，那是对 M3.4 存储契约的独立架构改动，不应在 N1 验收中静默改变。
- **Mock 范围**：需求分析、Agent 认知/任务执行、推广生成走 Mock/确定性路径；计划、工作流、任务、审批、发布、事件和持久化是真实系统路径。不能把本次 PASS 写成 Live 模型或真实浏览器验收。
- **发布范围**：仅本地页面与 manifest；`external_wechat` 等外部平台仍为 unavailable/未接入，不声称外部发布成功。

## 4. 测试结果

### 4.1 N1 专项

| 命令 | 结果 |
| --- | --- |
| `pnpm exec vitest run tests/integration/observability-events.test.ts` | **1 文件 / 1 测试通过** |
| N1 稳定性复跑 | **连续 5 次通过**（每次约 7 秒） |
| 9 个相关阶段测试：`observability-events` + `planning` + `planning-plan` + `planning-execution` + `planning-execution-restart` + `planning-approval` + `promotion` + `publication` + `publication-restart` | **9 文件 / 36 测试通过** |
| `pnpm exec eslint tests/integration/observability-events.test.ts` | 通过 |

### 4.2 完整门禁 `pnpm verify`

当前基线（含本项测试改动）**10 步全部通过**，报告：`.maoeh/acceptance/2026-12-14T15-57-49-217Z-34144/report.json`。

| 检查 | 结果 |
| --- | --- |
| 环境预检、typecheck、已跟踪源码 lint、build、隔离启动 | 通过 |
| 架构守卫 / dependency-cruiser | 11 文件 / 62 测试通过 |
| 单元测试 | 171 文件 / 1379 测试通过 |
| 集成测试 | 70 文件 / 272 测试通过；预览 HTTP 单列 1 文件 / 2 测试通过 |
| Acceptance runtime | 9 文件 / 25 测试通过 |
| Simulation | 4 文件 / 25 测试通过 |
| 模型模式 | `mock`（显式无 live API 调用） |
| 未运行项 | 浏览器 E2E、真实模型、G1.3 隔离执行器 |

## 5. 边界与未验证项

- **不是 Live 验收**：真实模型（DeepSeek）未调用；模型质量、时延/成本、真实内容质量不在 N1 结论内。若需 live 七阶段验收，必须另行授权并记录预算/模型/失败边界。
- **不是浏览器 UI 验收**：本项通过 HTTP API + 服务端持久化验证业务主线；未点击前端页面、未验证视觉布局/导航/浏览器 console。阶段入口与导航属于下一项 N2。
- **G1.3 保持 BLOCKED**；G2.1 保持 PAUSED；未启用任何候选策略。
- **未验证外部发布、公网/多用户/跨平台**；不改变产品边界。
- **未修改历史实验/真值/评分**；本次只扩展测试并新增本报告。 
- 测试临时目录由 `afterAll` 删除，未接触演示公司或 `.maoeh` 运行数据。

## 6. 下一步建议

1. **N1 已通过，可以进入 N2**：七阶段阶段导航与名称统一（`PlanCanvas` 入口、阶段 `N/7`、与 Theater/页面名称对应；不重构五阶段/事件回放）。本报告不启动 N2；需下一条明确指令。
2. **N3**：在 N1 之后同步当前基线口径与证据；不要用 2026-11-15 历史 M3 数字替代当前基线记录。
3. **Live 验收**：若最终提交需要 live 七阶段确认，单独授权、单独记录，不能用本次 Mock PASS 代替。
4. **N4**：失败/返工确定性验收可选；G1.3/G3/G2.1 处理保持不变。

关联：[G1–G6 下一阶段计划](G1_G6_NEXT_PHASE_PLAN.md) · [M3 七阶段总验收](M3_END_TO_END_ACCEPTANCE.md) · [G6.1 验收](G6.1_ACCEPTANCE_REPORT.md) · [验收测试](../../tests/integration/observability-events.test.ts)
