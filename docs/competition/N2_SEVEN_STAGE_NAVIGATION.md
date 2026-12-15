# N2 七阶段导航与名称统一 · 验收记录

- 日期：2026-12-15（Asia/Shanghai；工作跨 12-14 至 12-15）
- 基线：`main` @ `765c864`
- 性质：UI 导航/名称最小实现；**不修改业务 API、事件、工作流、任务、审批/发布/推广状态语义；不调用真实模型、不产生 API 费用**
- 结论：**通过**。七阶段正式名称、`第 N/7 步`、PlanCanvas 直达、阶段条/侧栏跳转、Theater 与 Communications 保留均通过；无主线状态回归
- 约束：G2.1 保持 PAUSED；G1.3 保持 BLOCKED；未开始 N3

## 1. 审计：实际页面、路由、导航与阶段名称

### 1.1 路由事实

当前控制台是单页 shell，不是每页一条 URL：

- `apps/web/src/control.ts` 的 `Page` 联合类型定义 17 个页面键；
- `App.tsx` 用本地 `page` 状态切换页面，侧栏 `NAV_GROUPS` 调用 `control.navigate(page)`；
- 唯一深链接是 `/results/:taskId`（`router.ts` 的 `parseRoute`），其余页面没有独立 pathname；
- 因此“阶段导航”复用现有 `control.navigate`，不新增路由、不新增 API、不改 URL 语义。

### 1.2 修改前缺口

| 审计项 | 修改前事实 | 影响 |
| --- | --- | --- |
| 阶段→页面映射 | 七阶段只在 Theater 的 `THEATER_STAGES` 中展示；页面没有统一的阶段条 | 观众能听讲解，操作时不知道“我在第几步” |
| PlanCanvas 入口 | `PlanCanvas` 页面存在、可从 Planning/Canvas 流程跳转，但不在 `NAV_GROUPS` | 不能从侧栏直接访问第 3 阶段 |
| 阶段名称 | Theater 第 5 阶段叫“审批”；官方七阶段名是“交付审批”；页面标题分别为“规划台 / 调整画布 / 工作流 / 交付审批 / 推广 / 发布” | 正式名称与页面标题缺少统一映射 |
| 阶段顺序/步骤 | 没有共享的 `第 N/7 步` 展示 | 无法一眼确认当前阶段在主线中的位置 |

### 1.3 阶段—页面映射（N2 采用）

| N | 阶段正式名称 | 主页面 | 阶段条显示 | 说明 |
| ---: | --- | --- | --- | --- |
| 1 | 需求沙盘 | Planning（规划台） | 第 1/7 步 | 与第 2 步同页；两者同时高亮 |
| 2 | 智能体编排 | Planning（规划台） | 第 2/7 步 | M3.3 同一页的下半段；不拆新页 |
| 3 | 调整画布 | PlanCanvas | 第 3/7 步 | 新增侧栏入口；保留 Planning/Canvas 原有跳转 |
| 4 | 任务实施 | Workflows | 第 4/7 步 | Tasks、Deliverables、Canvas 仍在侧栏，作为任务/交付细查入口 |
| 5 | 交付审批 | DeliveryApproval | 第 5/7 步 | Approvals 仍是通用审批收件箱，不冒充 M3.6 交付工作台 |
| 6 | 推广 | Promotion | 第 6/7 步 | 不变 |
| 7 | 发布 | Publication | 第 7/7 步 | 不变；仍仅本地页面/manifest |

设计原则：**阶段条是七阶段的 canonical 导航**；页面标题保留各自产品名称（规划台、工作流等），阶段条和 Theater 使用同一组正式名称。这样不改变页面职责，也不把 Tasks/Workflows/Deliverables 错误合并成一个页面。

## 2. 最小修改内容

### 2.1 新增阶段模型

- [stages.ts](../../apps/web/src/stages.ts)
  - 复用 `THEATER_STAGES` 的顺序/ID；只新增 stage→page 映射；
  - `SEVEN_STAGES` 固定 1–7 编号；
  - `STAGE_BY_PAGE` 仅包含有阶段条的主页面：Planning（1+2）、PlanCanvas、Workflows、DeliveryApproval、Promotion、Publication；
  - `stagesActiveOnPage` 是纯函数，供组件与测试共用。

### 2.2 新增只读阶段条

- [StageNav.tsx](../../apps/web/src/components/StageNav.tsx)
  - 在六个主阶段页面顶部显示“七阶段业务主线”与当前 `第 N/7 步 · 阶段名`；
  - 七个阶段按钮统一显示 `第 N/7 步` + 正式名称；
  - 当前步骤用 `aria-current="step"` 与 active 样式标记；Planning 同时标记步骤 1、2；
  - 点击只调用既有 `control.navigate(stage.page)`，不写 API、不写事件、不改业务状态；
  - 使用 `<div role="navigation" data-testid="stage-nav">` 而非第二个 `<nav>`，避免现有基于 `nav button` 的浏览器脚本把阶段按钮误认成侧栏按钮。

### 2.3 侧栏与壳层接入

- [App.tsx](../../apps/web/src/App.tsx)
  - `NAV_GROUPS` 的工作组加入 `PlanCanvas`，侧栏可直接进入第 3 阶段；
  - 非 `/results/:taskId` 路由渲染 `<StageNav control={control} page={page} />` 后再渲染页面；
  - `/results/:taskId` 不添加阶段条（它是交付详情深链，不是阶段主页面）；
  - 未修改任何页面组件、`renderPage` 或业务命令。

### 2.4 名称/文案

- [zh-CN.json](../../apps/web/src/i18n/locales/zh-CN.json) / [en-US.json](../../apps/web/src/i18n/locales/en-US.json)
  - 新增 `stage.nav.title`、`stage.nav.aria`、`stage.step = "第 {number}/7 步"` / `"Step {number}/7"`；
  - Theater 第 5 阶段名称由“审批/Approval”改为“交付审批/Delivery Approval”，与官方七阶段和交付审批页对齐；
  - 其它六个正式名称原本已与 Theater 一致，保持不变。

### 2.5 样式

- [stage-nav.css](../../apps/web/src/stage-nav.css)
  - 仅使用既有 CSS 变量，不引入主题/全站样式改造；
  - 桌面端横向排列七个步骤；小屏可横向滚动，不制造页面级横向溢出；
  - 当前步骤使用现有 green 语义色，保持与主舞台/现有控制台一致。

## 3. 验收证据

### 3.1 单元测试（新增）

[tests/unit/web/stages.test.ts](../../tests/unit/web/stages.test.ts)：5 个测试覆盖：

- 阶段顺序与 `THEATER_STAGES` 一致、编号 1–7、每个 stage 映射到真实 `PAGES`；
- 各主页面 active stage（Planning 1+2，其余 3–7；Overview/Tasks/Theater 无阶段条）；
- 中英文正式名称与 Theater 目录一致（含“交付审批/Delivery Approval”）；
- `第 {number}/7 步` / `Step {number}/7` 格式；
- `App.tsx` 的侧栏包含 `PlanCanvas`，壳层挂载 `<StageNav>`。

同时运行：

| 测试 | 结果 |
| --- | --- |
| `tests/unit/web/stages.test.ts` | 5 通过 |
| `tests/unit/web/i18n.test.ts` | 12 通过（双语 key/占位符/翻译检查） |
| `tests/unit/web/hook-order.test.ts` | 3 通过 |
| `tests/unit/web/sandbox-review.test.ts`（五阶段复核） | 10 通过 |
| `tests/unit/web/theater-view.test.ts` | 13 通过 |
| 合计 | **5 文件 / 43 测试通过** |

### 3.2 浏览器 smoke

**脚本**：[tests/e2e/viewport-smoke.mjs](../../tests/e2e/viewport-smoke.mjs)（在现有 G6.1 浏览器 smoke 上扩展 N2 阶段条检查；未另建一套浏览器 harness）。

**运行命令**：

```powershell
$env:MAOEH_LLM_MODE='mock'
node tests/e2e/viewport-smoke.mjs
```

**结果**（Microsoft Edge `Edg/159.0.4402.55`，API 为 Mock 模式，临时状态目录）：

```text
[edge] Edg/159.0.4402.55 connected
[edge] 1024px: 11 pages clean, no horizontal overflow, no React/console errors
[edge] 390px: 11 pages clean, no horizontal overflow, no React/console errors
[edge] PlanCanvas is directly reachable from the sidebar with the stage bar
[edge] stage sandbox: 规划台 · sandbox orchestration clean
[edge] stage orchestration: 规划台 · sandbox orchestration clean
[edge] stage canvas: 调整画布 · canvas clean
[edge] stage implementation: 工作流 · implementation clean
[edge] stage approval: 交付审批 · approval clean
[edge] stage promotion: 推广 · promotion clean
[edge] stage release: 发布 · release clean
[edge] Theater stage label and Communications are clean; replay surface preserved
```

覆盖：

- 原有 11 个核心页面 × 1024/390 两视口：无 console error、无 React 错误、无页面级横向溢出；
- 中文环境下侧栏“调整画布”直接进入 PlanCanvas；
- 从阶段条依次点击七阶段，检查 heading、`data-current-stage`、active 步骤数量、`第 N/7 步`、阶段正式名称、console error、横向溢出；
- 中文 Theater 的阶段条包含“交付审批”；Communications 页面仍可进入且无 console error；
- 没有启动真实模型调用：浏览器 smoke 运行环境显式 `MAOEH_LLM_MODE=mock`，API 使用临时事件日志与内存所有权。

### 3.3 完整门禁

`pnpm verify` 在最终代码上 **10 步全部通过**：

| 检查 | N2 结果 |
| --- | --- |
| 环境预检、typecheck、已跟踪源码 lint、build、隔离启动 | 通过 |
| 架构守卫 / dependency-cruiser | 11 文件 / 62 测试通过 |
| 单元测试 | 172 文件 / 1384 测试通过（较 N1 增加 `stages.test.ts` 5 项） |
| 集成测试 | 70 文件 / 272 测试通过；预览 HTTP 单列 1 文件 / 2 测试通过 |
| Acceptance runtime | 9 文件 / 25 测试通过 |
| Simulation | 4 文件 / 25 测试通过 |
| 模型模式 | `mock`（无 live API 调用；浏览器 E2E 不在此步骤内） |

报告：`.maoeh/acceptance/2026-12-14T16-09-14-844Z-41428/report.json`。

### 3.4 需求逐项核对

| 要求 | 结果 |
| --- | --- |
| 1. 统一显示七阶段正式名称及“第 N/7 步” | 通过：阶段条 + Theater 名称同源；第 5 阶段改为“交付审批” |
| 2. 导航和阶段条可直接进入对应页面，PlanCanvas 可访问 | 通过：侧栏新增“调整画布”；阶段条 7 项均可直接点击；浏览器实测 |
| 3. 不改变七阶段业务流程、API、事件和状态语义 | 通过：仅 UI 壳层/组件/i18n/CSS；未改业务服务或事件 |
| 4. 保留五阶段复核、Communications、Theater、事件回放 | 通过：相关组件/事件读取逻辑未改；G2.1 目标测试通过；浏览器进入 Theater/Communications 无错误 |
| 5. 浏览器 smoke | 通过：见 §3.2 |
| 6. 相关回归及完整 verify | 通过：见 §3.1–§3.3 |

## 4. 边界、风险与未做项

1. **阶段 1/2 共页**：Planning 同时是“需求沙盘”和“智能体编排”的页面；阶段条同时高亮两步，不新增路由、不拆页，也不自动滚动到页面下半段。点击第 2 步仍进入 Planning（当前页面）；这是 M3.3 单页设计的如实映射。
2. **页面标题保留产品名**：规划台、工作流等页面 h1 未改；阶段条和 Theater 统一显示正式阶段名。阶段条是七阶段导航的 canonical 入口；页面标题仍用于页面自身职责。若后续要求 h1 也改成阶段名，需单独评估现有测试/演示口径，不在本轮扩大。
3. **第 4 阶段主入口为 Workflows**：Tasks、Deliverables、Canvas 仍保留在侧栏，用于任务/交付细查；阶段条第 4 步直接到 Workflows（执行进度视图）。若老师要求以 Tasks 作为第 4 阶段主入口，只需改一处映射并重跑本 smoke。
4. **第 5 阶段与通用 Approvals 区分**：Approvals 是通用审批收件箱，仍保留；第 5 阶段阶段条与阶段名指向 DeliveryApproval（M3.6 交付工作台）。
5. **未做全站 UI 重构**：未改主题、未改布局/CSS 体系、未改其它页面；既有 UI 审计中未在 N2 范围内的视觉/可读性问题未处理。
6. **浏览器 smoke 范围**：`viewport-smoke` 覆盖 11 个核心页面与七阶段页/阶段条中文检查；未运行完整 `console-loop` 操作闭环、未运行其它历史 e2e 脚本；`pnpm verify` 不包含浏览器 E2E。
7. **未改五阶段复核**：`SandboxReviewPanel`、`Communications`、`Theater` 的阶段/回放逻辑未改；仅 Theater 第 5 阶段显示名按正式名称对齐。G2.1 Paused、G1.3 BLOCKED 不变。

## 5. 下一步建议

- **N2 通过**；本轮未启动 N3。下一步按计划进入 **N3：当前基线数字口径与证据同步（G6.3）**。
- 若最终提交需要 Live 七阶段验收，仍须单独授权与记录；本次浏览器 smoke 为 Mock，不是 live 验收。
- 下一步保持：不启动 G2.1、不启用候选、不启动 G1.3；继续保留事件回放和五阶段复核。

关联：[N1 七阶段验收](N1_SEVEN_STAGE_ACCEPTANCE.md) · [G1–G6 下一阶段计划](G1_G6_NEXT_PHASE_PLAN.md) · [N2 阶段模型](../../apps/web/src/stages.ts) · [N2 阶段条](../../apps/web/src/components/StageNav.tsx)
