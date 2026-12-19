# MAOEH 全站 UI 审计报告（只读 · G0 第二阶段）

> 审计对象：`apps/web` 前端全部页面、组件、样式与交互状态。
> 审计方式：源码静态审计（逐文件阅读 + 量化统计），不改动任何源码、样式、配置、数据与 Git 记录。
> 审计时间：2026-12-04。
> 关联文档：`docs/ui/DESIGN-SYSTEM.md`（前期诊断，本报告对其数据做了独立复核）、`docs/competition/G0_CURRENT_STATE_AUDIT.md`、`docs/competition/WORKFLOW_PRODUCT_AUDIT.md`。

---

## 0. 审计边界与证据口径

### 0.1 本轮读过的真实文件

| 类别 | 文件 |
| --- | --- |
| 壳层 | `apps/web/src/main.tsx`、`App.tsx`、`router.ts`、`control.ts`、`hooks.ts`、`ErrorBoundary.tsx` |
| 共享组件 | `components.tsx`、`components/RoleAvatar.tsx`、`ResultApproval.tsx`、`DeliveryPackage.tsx`、`DocumentPreview.tsx`、`HoloCore.tsx`、`Model3DViewer.tsx` |
| 页面（19） | `pages/Overview.tsx`、`Network.tsx`、`Agents.tsx`、`Deliverables.tsx`、`Planning.tsx`、`PlanCanvas.tsx`、`Tasks.tsx`、`Workflows.tsx`、`WorkflowCanvas.tsx`、`Approvals.tsx`、`DeliveryApprovals.tsx`、`Promotion.tsx`、`Publication.tsx`、`Communications.tsx`、`Theater.tsx`、`Runtime.tsx`、`Events.tsx`、`Results.tsx`、`Foundry.tsx` |
| 样式（25 个 CSS） | `console.css`、`phase1…phase6.css`、`theme.css`、`canvas.css`、`network.css`、`plan-canvas.css`、`planning.css`、`delivery-approval.css`、`promotion.css`、`publication.css`、`theater.css`、`runtime.css`、`results.css`、`document.css`、`delivery-package.css`、`deliverables.css`、`foundry.css`、`roles.css`、`hiring.css`、`i18n/i18n.css` |
| 文案 | `i18n/locales/zh-CN.json`、`i18n/locales/en-US.json`、`i18n/messages.ts`、`i18n/store.ts` |
| 基线 | `docs/competition/ppt-assets/shot-*.png`（14 张）、`tests/e2e/artifacts/*.png`（21 张）、`tests/e2e/viewport-smoke.mjs` |

### 0.2 本轮明确没有做的事

- 没有修改、删除、移动任何项目文件（本报告是唯一新增文件）。
- 没有执行 `git reset / rebase / commit / checkout / push / tag`，没有改变 HEAD、分支、工作树。
- 没有启动 API / 数据库 / 浏览器，没有写入运行时数据。
- 没有依据截图推断业务实现；业务结论全部来自源码与 i18n 词条。
- 没有预设"必须重构"。第 10、12 节给出的方案优先复用现有组件与令牌。

### 0.3 证据强度说明

| 标记 | 含义 |
| --- | --- |
| **E1** | 可直接从源码读出（选择器、行号、词条、组件结构），确定性强 |
| **E2** | 由 CSS 级联 / 特异性推导，需一次浏览器复核即可确认 |
| **E3** | 统计或经验判断（如对比度、体量），用于排序不作为定论 |

本报告中所有"不可读 / 不可见"类结论均标为 E2，并给出复核方法；没有对运行中的界面做断言。

---

## 1. 结论速览

1. **当前工作树存在一条未提交的深色主题层**（`apps/web/src/theme.css`，431 行，Git 状态为 `??`），由 `App.tsx:53` 最后引入。它把浅色外壳改成深色，但**只覆盖了通用选择器，没有覆盖页面级私有样式**，导致部分核心页面出现"深色底 + 浅色字 + 白色卡片"的混排，其中需求沙盘输入框、编排节点标题、文档视图切换按钮存在 **E2 级不可读**风险（第 9.2 节）。
2. **仓库里提交的 UI 与工作树里的 UI 不是同一套视觉**：`docs/competition/ppt-assets/` 的 14 张参赛截图是浅色（`shot-overview.png` 等，2026-11-15），当前工作树是深色。这是提交一致性问题，不是审美问题。
3. **全站没有单一设计系统**，而是三套并存：①浅色工作台血统（`console.css` + `phase1…6.css` + `theme.css` 覆盖）、②三套各自独立的深色"studio"（`plan-canvas.css`、`canvas.css`、`network.css`）、③白色"纸张"（`document.css`、交付预览 iframe）。三套之间没有共享令牌。
4. **页面外壳有 12 种**，`PageIntro` 用了 14 次但和顶栏 `h1` 叠加，造成 **14 个页面出现"双标题"**，其中"派活沙盘 / 需求沙盘"、"交付验收 / 交付审批"两组是**同一页面两个不同名字**。
5. **16 个导航页 + 1 个隐藏页（`PlanCanvas`）+ 1 个仅链接页（`Results`）**。`PlanCanvas` 是七阶段里第 3 阶段"调整画布"的唯一承载页，却**不在任何导航分组里**，只能从派活页或改派画布的按钮跳入（`App.tsx:60-66`、`control.ts:23-41`）。
6. **七阶段只在协作现场（Theater）里可见**：`theater.ts:16-24` 定义了 7 个阶段，但 7 个阶段对应的页面没有任何一个显示"我在第几步"，也没有阶段导航。观众看到的是 16 个平级菜单，而不是一条业务流水线。
7. **加载态几乎整体缺失**：19 个页面中只有 `Foundry.tsx:226` 按 `status === 'loading'` 写了显式分支，`Results.tsx:391-397` 另有一块专用加载面板；其余页面把 `useJson` 的 `loading` 与"空数据"合并，首屏 2.5s 内会显示"没有工作流 / 暂无记录"。`Workflows.tsx:61` 是最直接的例子。
8. **错误提示有六种写法且有一种根本没样式**：`FeedbackBanner`、`LoadError`、`.planning-error`、`.plan-canvas-error`、`.form-error`、`.failure`。其中 `.form-error` 在 `Promotion.tsx:283` 与 `Publication.tsx:235` 使用，**全站没有任何 CSS 规则定义它**（E1）。
9. **CSS 体量与分散度偏高**：25 个文件、8,741 行、956 处 hex、423 个不同色值、624 处 `font-size`、32 个不同 px 字号、321 处圆角、76 处阴影、52 个媒体查询（13 个不同断点）、8 个 `!important`。`plan-canvas.css` 806 行里 153 处 hex 却只有 1 处 `var()`，是"独立配色、自成一派"的典型。
10. **自动化视觉回归只覆盖一半 Page 键**：`tests/e2e/viewport-smoke.mjs:12` 的页面清单是 11 个，**未覆盖** Theater、Promotion、Publication、DeliveryApproval、PlanCanvas、Results 六个，也没有"无横向溢出 + 无 console error"之外的像素比对。

**成熟度判断（详见第 15 节）**：产品骨架与信息密度达到"可演示"水平，但**视觉一致性、状态完备性、主题统一性三项不达国赛答辩要求**。以 5 分制计：视觉一致性 2.0、布局一致性 2.5、业务叙事 3.0、交互状态 2.0、工程质量 2.5、产品定位 3.5，全站 UI 综合约 **2.5 / 5（可演示，不可定稿）**。

---

## 2. 完整页面与路由清单

### 2.1 路由事实

- 全站**只有一个可深链地址**：`/results/:taskId`（`router.ts:17-27`）。
- 其余 17 个 `Page` 键都是壳层内存状态，`navigate()` 统一 `push('/')`（`App.tsx:300`）。因此**刷新必然回到 Overview**，无法把"第 3 阶段画布"作为链接发给评委。
- 页面注册表：`control.ts:4-41`（17 项）；渲染分支：`App.tsx:380-401`（17 项 + `default` 回落 Overview）。
- `PlanCanvas` 在 `PAGES` 内（`control.ts:29`）但**不在任何导航分组**（`App.tsx:60-66`）。
- `Results` 不在 `Page` 联合类型里，只经 `openResults(taskId)` 进入（`App.tsx:301`）。

### 2.2 页面总表

| # | Page 键 | 导航位置 | 顶栏 `h1` | 页内 `PageIntro` 标题 | 根容器 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Overview | 我的公司 | 我的公司 | 公司名 | `stack` | 双标题且语义不同 |
| 2 | Network | 我的公司 | 协同网络 | 协同网络 | `stack network-page` | 双标题重复 |
| 3 | Agents | 我的公司 | 我的 AI 员工 | 我的 AI 员工 | `stack` | 双标题重复 |
| 4 | Deliverables | 交付 | 交付物 | 交付物 | `stack` | 双标题重复 |
| 5 | Planning | 派活 | **派活沙盘** | **需求沙盘** | `planning-page` | 双标题且**互相冲突** |
| 6 | PlanCanvas | **无导航** | 方案画布 | —（页内 `.plan-canvas-title`：计划名或「调整画布」） | `plan-canvas-page` | 页名与阶段名不同 |
| 7 | Tasks | 派活 | 在办事项 | 在办事项 | `stack` | 双标题重复 |
| 8 | Workflows | 协作现场 | 协作流 | 协作流 | `stack` | 双标题重复 |
| 9 | Canvas | 派活 | 改派画布 | 改派画布 | `stack assignment-page` | 深色 studio |
| 10 | Approvals | 验收 | 等我批 | 等我批 | `stack` | 双标题重复 |
| 11 | DeliveryApproval | 验收 | **交付验收** | **交付审批** | `delivery-approval-page` | 双标题且**互相冲突** |
| 12 | Promotion | 交付 | 对外推广 | 对外推广 | `stack promotion-page` | 双标题重复 |
| 13 | Publication | 交付 | 发布 | 发布 | `stack publication-page` | 双标题重复 |
| 14 | Communications | 协作现场 | 团队消息 | 无 | `stack` | 无引言 |
| 15 | Theater | 协作现场 | 协作现场 | 公司此刻如何协作 | `stack theater-shell` | 导航组名与页名同名 |
| 16 | Runtime | 证据 | 运行时 | 无 | `stack runtime-console` | 唯一引用 `runtime.css` |
| 17 | Events | 证据 | 事件账本 | 无 | `stack` | 无引言 |
| 18 | Results | 由链接进入 | 成果 | 任务标题 | `stack result-page` | 唯一深链 |
| 19 | Foundry | 壳外门禁 | 无（全屏） | 无 | `foundry` | 建公司页 |

### 2.3 导航结构问题（E1）

`App.tsx:60-66` 的六个分组：

```
我的公司 : Overview, Agents, Network
派活     : Planning, Canvas, Tasks
协作现场 : Theater, Workflows, Communications
验收     : Approvals, DeliveryApproval
交付     : Deliverables, Promotion, Publication
证据     : Events, Runtime
```

- **分组名与页名撞名**：`nav.group.collaborate` = 「协作现场」，而 `page.theater.title` 也是「协作现场」（`zh-CN.json`）。用户看到的是"协作现场 › 协作现场"。
- **语义错位**：「验收」组里放的是「交付验收」（其实是交付审批），「交付」组里放的是「发布」。"交付"和"验收"在中文里互为上下游，现在互为父子。
- **同一概念两处入口**：审批有两个页面——`Approvals`（工作流门禁 + 招聘 + 执行门禁）与 `DeliveryApproval`（M3.6 交付证据审批）。`Approvals.tsx:68` 还有一个"去交付审批"的按钮把它们串起来，但导航里看不出这是同一条链。
- **画布有两个**：`Canvas`（改派画布，M2.2）与 `PlanCanvas`（调整画布，M3.4）。前者在导航里，后者不在。
- **菜单 16 项、6 组**（`Page` 键有 17 个，`PlanCanvas` 未进菜单），对"AI 公司老板"这个角色来说信息量偏大；七阶段的业务线在菜单上完全不可见（见第 6 节）。

---

## 3. 当前设计规范与不一致点

### 3.1 三套并存的设计语言

| 语言 | 代表文件 | 底色 | 卡片 | 圆角 | 文字 | 覆盖页面 |
| --- | --- | --- | --- | --- | --- | --- |
| A. 浅色工作台（原始血统） | `console.css`、`phase1.css`、`phase2…6.css` | `#f5f6f8` | `#fff` + `#e2e6eb` 边 | 5–7px | `#17202a` | HEAD 版本的全部页面 |
| A′. 深色覆盖层（工作树） | `theme.css` | `#080d18` | `#0f1a2c` | 14px | `#e9f0fb` | 只覆盖通用选择器 |
| B. 深色 studio（三套各自独立） | `plan-canvas.css` | `#0a141d` 渐变 | `#122231` | 6–10px | `#e7eef4` | PlanCanvas |
| B′ | `canvas.css`（1538 行） | 深蓝灰 | 自带 | 自带 | 自带 | Canvas |
| B″ | `network.css`（1394 行） | 深蓝 + 全息光效 | 自带 | 自带 | 自带 | Network |
| C. 白色纸张 | `document.css`、`delivery-package.css` | `#fff` | 纸张 | 8px | `#1f2937` | 文档预览、交付包 |

**问题不在"有三套"，而在"三套之间没有共享层"**：B、B′、B″ 各自定义了几乎相同的面板/按钮/徽标/滚动条，却互不复用；A′ 想统管全站，但管不到 A 的页面级私有选择器（第 9.2 节的根因）。

### 3.2 主题层：`theme.css` 的结构性缺陷

| 位置 | 事实 | 影响 |
| --- | --- | --- |
| `App.tsx:53` | `import './theme.css';` 排在 23 个 CSS 之后 | 顺序上最后，但**只对同特异性选择器生效** |
| `theme.css:6-30` | 第一套 `:root` 令牌（深色） | 定义 `--canvas/--surface/--border/--ink/...` |
| `theme.css:345-351` | **第二次**定义 `--surface`、`--surface-subtle`、`--border`、`--border-strong`、`--radius` | 同文件内覆盖，实际生效值在 345 行之后 |
| `theme.css:102-117` | 用一张白名单选择器列表给面板换底 | 名单外的页面私有类（`.delivery-review-task`、`.planning-node` 等）不受影响 |
| `theme.css:175-198` | 只写元素选择器 `textarea`、`select`、`input[type=text]` | **打不过**页面里的 `.planning-form textarea`（特异性 0,1,1 vs 0,0,1） |
| `theme.css` 全文 | 只出现 3 处页面前缀（`.runtime-state` 125 行、`.foundry-company-mark` 289 行、`.foundry-founder-chip` 290 行），**没有覆盖** `planning`、`plan-canvas`、`assignment`、`theater`、`network`、`delivery-` 等主要页面私有类 | 页面级样式完全靠自身"碰巧用了令牌" |

`theme.css:342-343` 的注释把它定位为"只调整间距、圆角、层次与文字节奏，不动任何布局结构与交互"。**这个自我约束是对的**，但它同时意味着"配色统一"这件事没有真正完成——它只是给外壳换了一层皮。

### 3.3 量化基线（25 个 CSS，本轮独立统计）

| 指标 | 数值 | 说明 |
| --- | --- | --- |
| CSS 文件 | 25 | `src/*.css` 24 个 + `i18n/i18n.css` |
| 代码行 | 8,741 | 不含空行压缩 |
| 颜色字面量 | 956 处 / **423 个不同值** | 平均每个颜色只出现 2.3 次，说明基本没有令牌化 |
| `var(--…)` 引用 | 982 处 | 与 956 处 hex 大致 1:1，说明一半在用令牌、一半在写字面量 |
| `font-size` 声明 | 624 处 / 39 种取值（其中 **32 个不同 px 尺寸**） | 从 7px 到 34px，几乎每个整数都出现 |
| `border-radius` | 321 处 / **22 种取值** | 1,3,4,5,6,7,8,9,10,11,12,14,999,50%… |
| `box-shadow` | 76 处 / **59 种不同值** | 几乎没有两个页面用同一套阴影 |
| `@media` | 52 处 / 19 种写法 / **13 个不同断点** | 520,640,680,700,760,800,820,900,980,1080,1100,1180 + min 701 |
| `!important` | 8 处 | 4 处在 `plan-canvas.css`，1 处 `network.css`，1 处 `promotion.css`，2 处 `phase1.css`（同一行，减弱动效，合理） |

按文件分布（前 8）：

| 文件 | 行 | hex | 不同色 | `var()` | 评价 |
| --- | --- | --- | --- | --- | --- |
| `canvas.css` | 1538 | 43 | 22 | 155 | 体量最大，令牌使用尚可 |
| `network.css` | 1394 | 69 | 39 | 120 | 全息特效，独立配色 |
| `plan-canvas.css` | 806 | **153** | **101** | **1** | **最严重的自成一派** |
| `theater.css` | 667 | 20 | 19 | 67 | 令牌化最好 |
| `promotion.css` | 560 | 38 | 21 | 71 | 尚可，但被 Publication 复用 |
| `delivery-package.css` | 557 | 36 | 25 | 31 | 白色纸张，独立 |
| `planning.css` | 528 | 80 | 31 | 22 | **大量 `#fff` 硬编码** |
| `delivery-approval.css` | 516 | **86** | 42 | **0** | **整页零令牌，浅色孤岛** |

> 说明：`docs/ui/DESIGN-SYSTEM.md` 记录的是 8,741 行 / 956 处 hex / 423 色 / 22 圆角 / 59 阴影 / 13 断点，与本轮复核**完全一致**；其"33 种字号"与本轮"39 种原始取值 / 32 个 px 值"的差异来自统计口径（是否计入 `0`、`inherit`、`clamp()`、`!important`），不是文档过期。
>
> 行数口径：本文所有 CSS 行数按"按换行符分割后的元素个数"统计（文件末尾换行也计一行），因此比 `wc -l` 口径多 25 行——即 8,741 与 `wc -l` 的 8,716 是同一个事实的两种计数方式。`tsx` 文件行数用编辑器/`wc -l` 口径。

### 3.4 图标与身份体系（这块是全站做得最好的）

- `components/RoleAvatar.tsx`：15 个角色字形（crown/chip/code/server/shield/palette/compass/clipboard/flask/megaphone/trend/gear/users/wallet/person），4 个尺寸（xs/sm/md/lg），5 个状态（idle/working/paused/archived/vacant）。
- 状态只用**小圆点**叠加，不改变角色色——这是正确的设计决策，值得保留并推广到其它徽标。
- 问题：`roles.css` 178 行里 58 处 hex / 52 个不同色，角色色板没有进入 `theme.css` 的令牌体系；深色主题下这套色板未做对比度校准（第 9.4 节）。

### 3.5 动效

- 关键帧集中在 `network.css`（11 个 `@keyframes`）、`canvas.css`（1）、`delivery-package.css`（2）。
- `phase1.css:5` 有一条全局 `prefers-reduced-motion` 归零规则（`*{animation-duration:.01ms!important}`），**这是对的**，且因为是 `!important`，即使 `theme.css` 后引入也不会失效。
- `Model3DViewer.tsx:57-58,100-101` 显式读取 `prefers-reduced-motion`，降级为单帧渲染——这是全站动效无障碍的正面样本。
- 问题：**没有统一的动效令牌**（时长 0.12s / 0.16s / 0.18s / 0.2s 混用），也没有一处 `transition` 使用 CSS 变量。

---

## 4. 全局设计一致性逐项结论

| 维度 | 现状 | 结论 | 证据 |
| --- | --- | --- | --- |
| 颜色 | 423 个色值；深色以 `#080d18/#0f1a2c/#37d3b0` 为主，studio 各自为政 | ❌ 不统一 | 第 3.3 节 |
| 字体 | 32 个不同 px 字号；无 `--font-*` 令牌；`font-family` 声明 12 处（另有 `console.css:1` 的 `font:` 简写），基础栈只在 `phase1.css:2` 定义 | ❌ 不统一 | `grep font-family` |
| 间距 | 无间距刻度；`gap` 取值 2/4/5/6/7/8/10/12/14/16/18/20/22/24 混用 | ❌ 不统一 | `theme.css:358`、`phase2.css:1` |
| 圆角 | 22 种取值 | ❌ 不统一 | 第 3.3 节 |
| 阴影 | 59 种不同值；深色主题下 `--shadow:none`（`theme.css:28`），但页面级仍有 76 处 `box-shadow` | ⚠️ 部分失效 | `theme.css:28` vs `canvas.css` 13 处 |
| 边框 | 主令牌 `--border` 在 `theme.css:10` 与 `theme.css:348` 两次定义 | ⚠️ 可维护性差 | `theme.css:345-351` |
| 图标 | 三条来源：`RoleAvatar`（角色）、`DeleteIcon`（SVG）、`nav-icon`（纯 CSS 伪元素）；无图标库 | ⚠️ 风格不统一 | `App.tsx:369`、`components.tsx:123` |
| 动效 | 无令牌；`prefers-reduced-motion` 覆盖到位 | ⚠️ 一致性差但无障碍达标 | 第 3.5 节 |
| 主题 | 浅色（HEAD）/ 深色（工作树）两套并存，且深色未覆盖页面私有样式 | ❌ 严重 | 第 3.2、9.2 节 |

### 4.1 同一组件、两套长相（举例）

| 组件 | 位置 A | 位置 B | 差异 |
| --- | --- | --- | --- |
| 主按钮 `.primary` | `console.css:15`（绿 `#2c8b5b`） | `plan-canvas.css:78-88`（蓝 `#1c6d8c`） | 颜色、圆角、hover 全部不同 |
| 空状态 | `components.tsx:194` `.empty-block` | `theater.css:378` `.theater-empty`；`canvas.css` `.assignment-empty`；`Network` 的 `.network-preview-empty` | 四套结构 |
| 加载 | `phase1.css:2` `.loading-state/.loading-bar` | `Foundry` `.foundry-muted`；`DeliveryPackage` `.package-loading` | 三套 |
| 错误 | `components.tsx:287` `FeedbackBanner` / `components.tsx:304` `LoadError` | `.planning-error`、`.plan-canvas-error`、`.form-error`（无样式）、`.failure` | 六套 |
| 确认 | `window.confirm`（`Deliverables.tsx:248`、`Workflows.tsx:26`） | 行内确认面板（`Agents` 归档、`PlanCanvas` 确认） | 两套，且前者打断浏览器体验 |
| 卡片 | `phase2.css:1` `.stat-card` | `phase4.css` `.task-card`、`phase5.css` `.workflow-card`、`phase6.css` `.approval-card`、`phase3.css` `.person-card` | 五个近似但不相同 |

---

## 5. 布局一致性

### 5.1 外壳不一致（12 种根容器）

`stack`（8 页裸用）、`planning-page`、`plan-canvas-page`、`delivery-approval-page`、`stack promotion-page`、`stack publication-page`、`stack theater-shell`、`stack assignment-page`、`stack runtime-console`、`stack result-page`、`stack network-page`、`foundry`。

其中只有 `stack` 有统一间距（`console.css:4` 定义 gap，`theme.css:358` 改成 24px）。其余 11 种各自定义 `display/gap/padding`，例如：

- `plan-canvas.css:8-13`：`display:grid; gap:12px`
- `delivery-approval.css:5-8`：`display:grid; gap:14px`
- `theater.css` / `promotion.css` / `publication.css` 各自再定一套

→ **改一次全站纵向节奏，要改 12 个地方**。

### 5.2 标题层级：顶栏 `h1` + 页内 `h2` 双标题

`App.tsx:373` 的顶栏**永远**渲染 `<h1>{t(heading)}</h1>`；14 个页面又各自渲染 `<PageIntro>`（`components.tsx:30-51`）里的 `<h2>`。

| 类型 | 页面 | 观感 |
| --- | --- | --- |
| 完全重复 | Network、Agents、Deliverables、Tasks、Workflows、Canvas、Approvals、Promotion、Publication | 同一句话出现两次，浪费首屏 60–90px |
| 语义冲突 | Planning（派活沙盘 / 需求沙盘）、DeliveryApproval（交付验收 / 交付审批） | 用户不确定自己进了哪个页面 |
| 主题不同 | Overview（我的公司 / 公司名）、Theater（协作现场 / 公司此刻如何协作）、Results（成果 / 任务标题） | 尚可接受，但仍是两个标题抢层级 |
| 只有一个标题 | Communications、Events、Runtime、PlanCanvas、Foundry | 这五个反而更干净 |

**建议方向（不予实施）**：保留 `PageIntro` 作为唯一页标题，顶栏 `h1` 降级为面包屑或公司名；或反之，让 `PageIntro` 只保留 eyebrow + description。

### 5.3 工具栏位置不统一

| 页面 | 主操作位置 |
| --- | --- |
| Tasks | `PageIntro` 右侧（`Tasks.tsx:165`） |
| Overview | `PageIntro` 右侧"开始工作" + 页内锚点（`Overview.tsx:225`） |
| PlanCanvas | 页面右上 `.plan-canvas-actions`（`PlanCanvas.tsx:416`） |
| WorkflowCanvas | 底部/侧栏（`WorkflowCanvas.tsx` 多处 `.assignment-*`） |
| Promotion / Publication | 表单底部提交 |
| Deliverables | 面板右上 `actions`（`Deliverables.tsx:262`） |

同一个"提交/确认"动作，在六个页面有六种位置。

### 5.4 弹窗与抽屉

- 全站**没有抽屉组件**。
- 弹窗只有三处（其中一处是门禁卡片）：`Network.tsx:523-524`（预览对话框，`role="dialog"` + `aria-modal`）与 `WorkflowCanvas.tsx:888`（门禁卡片，`role="dialog"` 但**没有** `aria-modal`）、`WorkflowCanvas.tsx:1093-1095`（变更对比，有 `aria-modal`）。
- **没有一处焦点陷阱、没有一处 Esc 关闭、没有一处关闭后焦点归还**（全库没有 `Escape` 键监听，仅两处注释提到 Escape）。`Network` 预览只能点背景或"关闭"按钮退出。
- `Results.tsx` 的预览是内嵌面板而非常规弹窗（`Results.tsx:312`），这是有意的（见其 246-249 行注释），不算缺陷。

### 5.5 表格与表单

- 表格唯一实现是 `components.tsx:137-175` 的 `Table`，但只用在了 4 个页面；其余页面用卡片网格（`.workflow-board`、`.task-list`、`.people-grid`、`.approval-list`）。**同一份数据在不同页面可能是表、也可能是卡**。
- 表单控件依赖 `console.css:9-11` 的全局元素选择器；`theme.css:175-198` 又覆盖一次；`planning.css:134-140`、`.planning-actions button` 再各自覆盖——**三层叠加**，是第 9.2 节事故的直接土壤。

---

## 6. 七阶段业务 UX 一致性分析

`theater.ts:16-24` 定义的七阶段是产品叙事的骨架：

```ts
export const THEATER_STAGES = ['sandbox','orchestration','canvas','implementation','approval','promotion','release'] as const;
```

`zh-CN.json` 对应词条：需求沙盘 / 智能体编排 / 调整画布 / 任务实施 / 审批 / 推广 / 发布。

### 6.1 阶段 → 页面映射（真实）

| # | 阶段 | 承载页面 | 页面根容器 | 视觉语言 | 用户怎么到达 |
| --- | --- | --- | --- | --- | --- |
| 1 | 需求沙盘 | Planning（上半） | `planning-page` | 浅色表单 + 深色壳 | 导航「派活」 |
| 2 | 智能体编排 | Planning（下半） | 同上 | 白底节点卡（`.planning-node`） | 同页滚动 |
| 3 | 调整画布 | **PlanCanvas** | `plan-canvas-page` | 深色 studio（蓝青） | **导航里没有**，只能从 Planning 或 Canvas 跳 |
| 4 | 任务实施 | Tasks / Deliverables / Workflows / Canvas / Results | 5 个页面 / 3 种容器 | 浅色卡 + 深色 studio 混排 | 导航分散在 3 组 |
| 5 | 人工审批 | Approvals / DeliveryApproval | 2 种 | 浅色卡 + 浅色孤岛 | 导航「验收」两项 |
| 6 | 推广 | Promotion | `stack promotion-page` | 深色工作台 | 导航「交付」 |
| 7 | 发布 | Publication | `stack publication-page` | 深色工作台 | 导航「交付」 |

### 6.2 五处视觉断裂

1. **阶段 1→2 是同一页的上下两半，但视觉语言从"表单"切到"卡片列表"**，中间没有分隔或步骤指示。用户不知道自己在第几步。
2. **阶段 3 是唯一"从导航消失"的页面**。`Planning.tsx:314-324` 的 `openPlanCanvas()` 会先 POST 创建 plan，再跳转；`WorkflowCanvas.tsx:501-505` 在用户点"确认"时**静默跳走**（`navigate('PlanCanvas')`）——按钮和结果不在同一页。
3. **阶段 4 被拆成 5 个页面**，且没有"实施中"的统一视图。`Results` 是唯一把交付物读全的页面（808 行、`result-page`），但它只从链接进入，导航里看不到。
4. **阶段 5 有两个审批页、两套视觉**：`Approvals` 用 `FeedbackBanner` + 卡片，`DeliveryApproval` 用 `.planning-error` + **整页浅色**（`delivery-approval.css:36-49`、`149-157`）。同一业务动作，界面像两个产品。
5. **阶段 6/7 用了同一套 workbench 样式，但样式定义在 `promotion.css`**：`.workbench-stats` 在 `promotion.css:33` 与 `69` 定义，`Publication.tsx:236` 直接使用；`.promotion-notice` 在 `promotion.css:311` 定义，`Publication.tsx:234` 使用。**发布页依赖推广页的样式表**，任一页改动都会波及另一页。

### 6.3 缺失的"阶段感"

- 全站**只有 Theater 渲染七阶段**（`Theater.tsx:257-279`），其它 16 个 Page 键一次都没有出现阶段序号或进度轨。
- `Theater` 的阶段标签与页面标题不一致：阶段 5 叫「审批」，页面叫「等我批」/「交付审批」；阶段 6 叫「推广」，页面叫「对外推广」；阶段 7 叫「发布」/`release`，页面叫「发布」（这一处一致）。
- 结论：**七阶段是一个"讲述用的故事"，还不是"操作时的骨架"**。评委看剧场能听懂，自己点菜单会迷路。

### 6.4 每个阶段的"完成信号"不统一

| 阶段 | 完成信号 | 呈现方式 |
| --- | --- | --- |
| 需求沙盘 | 需求状态 `confirmed` | `StatusPill` |
| 智能体编排 | 编排已生成 | 列表出现，无状态徽标 |
| 调整画布 | 方案 `confirmed` + version | 页面右上文本 `v{n}` |
| 任务实施 | 任务 `completed` | `StatusPill` + 进度条（仅 Workflows） |
| 审批 | `approved` / `rejected` | `StatusPill` + `FeedbackBanner`（仅 Approvals） |
| 推广 | 计划 `confirmed` | 表单态 + notice |
| 发布 | `published` + 本地页面 URL | 链接 + notice |

七种"成功"，三种表达（徽标 / 文本 / 横幅）。**这是最影响"专业感"的一处不一致**。

---

## 7. 交互状态矩阵

图例：● 有且形态统一｜◐ 有但形态不一｜○ 缺失／与其它态混同

| 页面 | Loading | Empty | Error | Success | Disabled | 确认 | 失败恢复 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Overview | ○ | ● | ◐ 内联 | ● Banner | ○ | ○ | ○ |
| Network | ◐ `.loading-state` | ◐ `.network-preview-empty` | ◐ `role=alert` | ○ | ● | ○ | ◐ 重试按钮 |
| Agents | ○ | ● | ◐ 内联 | ● Banner | ● | ● 行内面板 | ○ |
| Deliverables | ○ | ● | ◐ | ○ | ● | ◐ `window.confirm` | ○ |
| Planning | ○ | ● | ◐ `.planning-error` | ○ | ● | ● 行内 | ◐ 重试 |
| PlanCanvas | ○ | ◐ 自定义 | ◐ `.plan-canvas-error` | ○ | ● | ● 行内 | ▬ |
| Tasks | ○ | ○ | ◐ | ● Banner | ● | ○ | ○ |
| Workflows | ○ **与空态混同** | ● | ◐ | ○ | ○ | ◐ `window.confirm` | ○ |
| WorkflowCanvas | ○ | ◐ `.assignment-empty` | ◐ `role=alert` | ○ | ● | ● 门禁卡 | ◐ |
| Approvals | ○ | ● | ◐ | ● Banner | ● | ○ | ○ |
| DeliveryApproval | ○ | ● | ◐ `.planning-error` | ● Banner | ● | ○ | ○ |
| Promotion | ○ | ● | ◐ **`.form-error` 无样式** | ◐ `role=status` | ● | ○ | ○ |
| Publication | ○ | ● | ◐ **同上** | ◐ `role=status` | ● | ○ | ○ |
| Communications | ○ | ● | ○ | ○ | ○ | ○ | ○ |
| Theater | ◐ 流状态 | ◐ `.theater-empty` | ◐ | ◐ | ● | ○ | ○ |
| Runtime | ◐ | ● | ◐ | ○ | ● | ○ | ○ |
| Events | ○ | ● | ◐ | ○ | ○ | ○ | ○ |
| Results | ◐ `.result-loading` | ● | ● `LoadError` | ○ | ● | ○ | ● 重试 |
| Foundry | ● 显式分支 | ○ | ● `role=alert` ×4 | ○ | ● | ○ | ◐ `details` 展开 |

### 7.1 三个系统性问题

**(1) 加载态整体缺失（E1）**

全库只有 `Foundry.tsx:226` 写了 `status === 'loading'` 分支，`Results.tsx:391-397` 另有一块 `.result-loading` 面板（只服务结果详情，不覆盖列表页）。其余页面依赖 `useJson`（`hooks.ts:19-55`）在刷新时保留旧数据，但**首次加载 `data === null` 时没有专门分支**，于是落到"空数据"文案。例：`Workflows.tsx:61` 只判断 `failed` 与 `rows.length === 0`，首次加载 `data === null` 时同样渲染 `Empty{title:'没有工作流'}`。首屏 2.5s（`App.tsx:55` 的 `POLL_INTERVAL_MS`）内，用户看到的是"这家公司什么都没干"。

**(2) 错误样式有六种，其中一种根本没定义（E1）**

- `.form-error`：`Promotion.tsx:283`、`Publication.tsx:235` 使用；全站 CSS 无定义 → 渲染成普通段落，深色主题下与正文同色，**错误不可辨识**。
- `.planning-error`（`planning.css:494`）被 `DeliveryApprovals.tsx:161` 借用。
- `.plan-canvas-error`（`plan-canvas.css:103`）只服务一页。
- `.failure`（`console.css:2`）与 `LoadError`（`components.tsx:304`）是另外两套。
- `FeedbackBanner`（`components.tsx:287`）是唯一带 `pending/success/error` 三态、且自动 8s 后清除的成功提示（`App.tsx:56` 的 `SUCCESS_FEEDBACK_MS`），壳层统一渲染一次，8 个页面通过 `setFeedback` 驱动。

**(3) 确认交互混用（E1）**

- `window.confirm`：`Deliverables.tsx:248`（删除）、`Workflows.tsx:26`（删除）。
- 行内确认面板：`Agents` 归档、`PlanCanvas` 方案确认。
- 无二次确认的危险操作：`PlanCanvas` 的版本切换、`Publication` 的发布（有 notice 但无确认）。

浏览器原生弹窗在演示视频里会露出"localhost 说"字样，**直接影响产品定位**（第 8 节）。

### 7.2 权限与"不能做"的表达

系统有完整的权限/门禁语义（workflow gate、hiring gate、execution gate），但 UI 只有两种表达：`StatusPill`（只读）与"按钮被禁用"。**没有一处解释"为什么不能点"**（除 `WorkflowCanvas` 的 `.assignment-gate` 文案）。对"AI 公司经营平台"来说，"谁有权批、批到第几票"是核心信息，目前只散落在 `Runtime.tsx:397-399` 与 `Approvals` 里。

---

## 8. 产品定位体检：AI 公司经营平台 vs 开发调试工具

| 维度 | 表现 | 判定 |
| --- | --- | --- |
| 组织感 | 角色头像、职级、部门、汇报线（`Agents`、`Network`）、公司名与创始人（`App.tsx:368`） | ✅ 强 |
| 经营感 | Overview 的场景卡（`.opc-scenes`，`theme.css:389-430`）、任务书表单、"你只在关键节点批一下"（`overview.opc.subtitle`） | ✅ 强 |
| 过程可看 | Theater 的七阶段 + 事件流 + 回放（`Theater.tsx:393` 速度控制） | ✅ 强 |
| 调试感 | `Runtime.tsx:444-462` 的 `<details>` 直接 `JSON.stringify(state.raw, null, 2)` | ⚠️ 中 |
| 调试感 | 页面里大量英文原样输出：`Network.tsx:679` 直接打印 `llmView.mode / model / provider`；`Results` 的 `fact-item` 打印 `sessionId`、`briefId`（`Results.tsx:536-537`） | ⚠️ 中 |
| 工程感 | 顶栏的"运行中 / tick 159117 / 队列 0"（`App.tsx:373`）更像运维监控 | ⚠️ 中 |
| 产品感 | `window.confirm` 弹窗 | ❌ 弱 |
| 产品感 | `.form-error` 无样式、错误与正文同色 | ❌ 弱 |
| 产品感 | 首屏把"没有工作流"当成加载中 | ❌ 弱 |

**结论**：叙事层（Overview / Theater / Agents / Network）已经站得住"AI 公司"；**操作层（Runtime / Events / Results 的技术字段 / 原生弹窗）仍带着脚手架气味**。最省力的改法是"分层"而不是"删功能"：把技术字段收进默认折叠的「详情」，把 tick/队列移入状态弹层，把 `window.confirm` 换成现有行内确认模式。

---

## 9. 工程质量

### 9.1 CSS 组织与耦合

| 现象 | 证据 | 风险 |
| --- | --- | --- |
| 23 个 CSS 在 `App.tsx:31-53` 全量引入 | `runtime.css` 例外，由 `pages/Runtime.tsx:8` 引入 | 任一样式改动影响全站；无法按页拆分加载 |
| 跨页复用私有类 | `promotion.css:33/69/311` → `Publication.tsx:234/236`；`planning.css:494` → `DeliveryApprovals.tsx:161` | 删/改一页样式会静默破坏另一页 |
| 全局元素选择器 | `console.css:1`（`*`、`body`、`nav`、`header`、`h1,h2,h3,p`、`pre`、`textarea`）、`phase1.css:2`（`html`、`body`、`button:focus-visible`…） | 任何新组件都受其影响 |
| 单文件巨型 | `canvas.css` 1538 行、`network.css` 1394 行 | 可维护性差 |
| 内联样式 | `Workflows.tsx:61` 进度条 `style={{width:…}}`；`PlanCanvas` 拖拽位置 | 可接受（动态值），但未抽成变量 |

### 9.2 主题覆盖失效：三个可复现的"不可读"（E2）

> 复核方法：启动 `pnpm --filter @maoeh/web dev`，进入对应页面，用 DevTools 检查元素 computed color / background。以下结论由选择器特异性直接推得，不依赖截图。

**(1) 需求沙盘输入框：白底 + 近白字**

- `planning.css:134-140`：`.planning-form textarea { color: var(--ink, #17202a); background: #fff; }`
- `theme.css:12` 把 `--ink` 重定义为 `#e9f0fb`（近白）。
- `theme.css:175-184` 的 `textarea { background: var(--surface-subtle); color: var(--ink) }` 特异性 `(0,0,1)`，**低于** `.planning-form textarea` 的 `(0,1,1)`，无法覆盖。
- 结果：输入的文字与背景同色（对比度约 1.15:1）。这是**演示第 1 步就会遇到**的问题。

**(2) 智能体编排节点：白卡片 + 近白标题**

- `planning.css:423-431`：`.planning-node { background:#fff }`；`450-452` 只设字号不设颜色。
- 节点标题 `<b>`（`Planning.tsx:636`）继承 `.content` 的 `color: var(--ink)`（`theme.css:98-100`）→ 近白。
- 结果：编排结果的**节点标题不可见**，而 `.planning-node-meta`（`planning.css:465` 显式 `#5c6a78`）可见 → 一半能读一半不能读，观感更差。

**(3) 文档视图切换按钮：白底 + 浅灰蓝字**

- `document.css:49-59`：`.doc-tabs button { background:#fff; color: var(--ink-soft) }`。
- `theme.css:13` 的 `--ink-soft` = `#c6d4ea` → 对比度约 1.50:1。
- 该按钮组位于深色 `Panel` 头部，属于"白色按钮漂在深色面板上"，`theme.css` 未覆盖 `doc-` 前缀。

**(4) 附带：`.delivery-approval` 整页是浅色孤岛**

- `delivery-approval.css` 86 处 hex、**0 处 `var()`**；`.delivery-pending-card` 背景 `#fffdf8`（36-49 行）、`.delivery-review-task` 背景 `#fff`（149-157 行）。
- 该页文字有显式深色（`#17202a`、`#37434f`），所以**可读**，但在深色壳里是一块刺眼的白，且与 `Approvals` 页形成"同业务两种皮肤"。

> 这四处的共同根因：**主题层用"元素选择器 + 白名单类名"覆盖，而页面用"高特异性私有选择器"定型**。修法不是继续加 `!important`（现有 8 处已经说明这条路走不通），而是把页面私有的颜色改为引用令牌（第 11 节）。

### 9.3 响应式

- 13 个断点：520/640/680/700/760/800/820/900/980/1080/1100/1180 + `min-width:701`。其中 **700px 出现 20 次以上**，是事实上的主断点；其余多为一次性使用。
- 覆盖较好的：`phase1.css:3-4`（外壳 900/700）、`phase2.css:2-3`、`phase4.css`、`phase6.css`、`network.css:1355-1378`。
- 覆盖不足的：`plan-canvas.css` 只有 700/1180 两处；`delivery-approval.css` 501/511；`theater.css` 639/650。**横向滚动的画布类页面在 390px 下没有专门方案**（缩小 + 滚动，未做移动端重排）。
- 自动化只验证"无横向溢出"，不验证"是否可操作"（`viewport-smoke.mjs:134`）。

### 9.4 可访问性

**做得好的**

- `LanguageSwitch.tsx:26` 有 `role="group"` + `aria-label` + `aria-pressed`。
- `Network.tsx:740-745` 画布节点可 `tabIndex=0` 并用回车/空格选择。
- `Workflows.tsx:61` 卡片 `role="button"` + `tabIndex=0` + 键盘处理，且排除了子元素冒泡。
- `phase1.css:2` 的全局 `:focus-visible` 描边。
- `Model3DViewer` 尊重减弱动效。
- `ErrorBoundary.tsx:36` 用 `role="alert"`。

**不足的**

| 问题 | 证据 |
| --- | --- |
| 无焦点陷阱 / 无 Esc 关闭 | 全库无 `Escape` 监听；`Network.tsx:523`、`WorkflowCanvas.tsx:888/1093` 三个对话框均无 |
| `role="dialog"` 缺 `aria-modal` | `WorkflowCanvas.tsx:888` |
| 导航未读数量对读屏不可见 | `App.tsx:369` 的 `.nav-count` 带 `aria-hidden="true"`，按钮 `aria-label` 只有页名 |
| 浅色主题对比度不足 | `--faint:#9aa5b1` on `#f5f6f8` = **2.31:1**；`--muted:#71808f` on `#fff` = **4.05:1**（均低于 AA 4.5） |
| 深色主题边界值 | `--faint:#64789b` on `#080d18` = **4.35:1**（占位符文字，略低于 AA） |
| 无 `prefers-contrast` / 无高对比模式 | — |

深色主题其余组合均达标：`--ink` 15.21:1、`--ink-soft` 11.63:1、`--muted` 6.99:1、`--green` 9.22:1、`--red` 6.19:1、`--blue` 5.45:1、主按钮文字 8.78:1（E3，计算值）。

### 9.5 控制台错误与回归基线

- `tests/e2e/viewport-smoke.mjs` 会在 1024×900 与 390×844 下遍历 **11 个 Page 键**，断言：无横向溢出、无 `console.error`、无 `.failure`、无 `.boundary`（第 132-136 行）。这是一个**很好的门禁**，但目前只覆盖 11/17 个 Page 键。
- 未覆盖：`Theater`、`Promotion`、`Publication`、`DeliveryApproval`、`PlanCanvas`、`Results`。
- **没有任何像素级/视觉回归**：`tests/e2e` 全部是手写的 CDP 脚本（`viewport-smoke.mjs`、`console-loop.mjs` 等），只做 DOM 存在性/溢出/控制台错误断言，没有截图比对、没有 Playwright `toHaveScreenshot`、没有 Storybook、没有 Chromatic。也就是说，**纯视觉改动（颜色、对比度、主题覆盖）不会被现有测试拦下**，这与第 9.2 节的白底白字能留在工作树里是一致的。

---

## 10. 可复用组件清单

### 10.1 已有、可直接复用（不要重造）

| 组件 | 位置 | 用途 | 复用度 |
| --- | --- | --- | --- |
| `Panel` | `components.tsx:8-28` | 面板 + 标题 + 右上操作 | 全站 72 处，✅ 保持 |
| `PageIntro` | `components.tsx:30-51` | eyebrow + h2 + 描述 + 操作 | 14 处，⚠️ 需与顶栏二选一 |
| `StatCard` | `components.tsx:53-61` | 指标卡（含 tone） | 20 处；Overview/Workflows/Planning/Promotion/Publication |
| `StatusPill` | `components.tsx:107-116` | 状态徽标（API token → 颜色 + 本地化） | 37 处，✅ 核心资产 |
| `Table` | `components.tsx:137-175` | 简易表格 | 4 页 6 处，可扩大使用 |
| `Empty` | `components.tsx:194-201` | 空状态 | 42 处，✅ 但需加 `loading` 变体 |
| `DetailSection/DetailItem` | `components.tsx:209-227` | 详情分组 | 4 处；Agents/Results |
| `EventLine` | `components.tsx:229-239` | 事件行 | Overview/Workflows/Runtime |
| `Field` | `components.tsx:241-257` | 表单字段（label+hint+error） | 31 处 |
| `Submit` | `components.tsx:259-285` | 提交按钮（busy 态） | 7 处 |
| `FeedbackBanner` | `components.tsx:287-302` | 三态横幅 + 自动清除 | 壳层渲染 1 处（`App.tsx`），8 个页面经 `setFeedback` 驱动；**应扩到所有写操作** |
| `LoadError` | `components.tsx:304-...` | 加载失败 + 重试 | 2 页，**应扩到全站** |
| `AgentAvatar` | `components/RoleAvatar.tsx` | 角色徽章 | 全站，✅ 最佳资产 |
| `DeleteIcon` | `components.tsx:123-135` | 删除图标 | 2 页 |
| `ResultApprovalPanel` | `components/ResultApproval.tsx` | 交付页内审批 | Results |
| `DeliveryPackage` | `components/DeliveryPackage.tsx` | 交付包 + ZIP | Results |
| `DocumentPreview` | `components/DocumentPreview.tsx` | 文档渲染（Markdown/HTML/纯文本） | Results/Network |
| `Model3DViewer` | `components/Model3DViewer.tsx` | 无依赖 3D 线框 | 交付包 |
| `HoloCore` | `components/HoloCore.tsx` | 组织全息核心 | Network |

### 10.2 缺失、需要新建（P0/P1）

| 建议组件 | 替代对象 | 优先级 |
| --- | --- | --- |
| `PageShell`（统一 `stack` + 标题策略 + 工具栏槽位） | 12 种根容器 | P1 |
| `AsyncState`（loading / empty / error / ready 四态一体） | 现在各页手写 | **P0** |
| `ConfirmDialog`（含 Esc、焦点陷阱、焦点归还） | `window.confirm` ×2 + 行内面板 | **P0** |
| `ErrorNotice`（统一错误条，替代 6 套） | `.form-error`/`.planning-error`/… | **P0** |
| `Stepper`（七阶段进度轨，可用于 Planning/Canvas/Approval） | 现在只有 Theater 有 | P1 |
| `Empty` 的 `loading` 变体 | 首屏误显空态 | **P0** |
| `DataTable`（排序/筛选/列宽） | `Table` 的升级 | P2 |

---

## 11. 应统一的 Design Tokens

目标：**不是推翻现有颜色，而是把已经存在的 423 个色值收敛成一套语义令牌**，让"换主题"从 25 个文件变成 1 个文件。

### 11.1 必须有的令牌（建议值取自现有深色层，因为它是工作树的事实标准）

```css
:root {
  /* 表面 */
  --bg-canvas: #080d18;
  --bg-surface: #0f1a2c;
  --bg-subtle: #0b1524;
  --bg-raised: #152238;          /* 来自 theme.css:120 的渐变终点 */
  --bg-nav: #0b1322;

  /* 线 */
  --line: #1c2b44;
  --line-strong: #2a3d5e;

  /* 文字 */
  --text: #e9f0fb;
  --text-soft: #c6d4ea;
  --text-muted: #93a5c4;
  --text-faint: #64789b;          /* 仅装饰，不承载正文 */

  /* 语义色 */
  --accent: #37d3b0;              /* 品牌绿 */
  --accent-ink: #06231c;
  --warn: #f6a12a;
  --danger: #f2708a;
  --info: #4c8dff;
  --accent-soft: rgba(55,211,176,.12);
  --warn-soft: rgba(246,161,42,.12);
  --danger-soft: rgba(242,112,138,.12);
  --info-soft: rgba(76,141,255,.14);

  /* 圆角（4 档，替代 22 种） */
  --radius-xs: 5px;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-pill: 999px;

  /* 间距（8 档，替代 14 种 gap） */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
  --space-5: 20px; --space-6: 24px; --space-7: 32px; --space-8: 48px;

  /* 字号（6 档，替代 32 种） */
  --text-xs: 11px;  --text-sm: 12.5px; --text-md: 14px;
  --text-lg: 16px;  --text-xl: 20px;   --text-2xl: 28px;

  /* 层次 */
  --shadow-1: 0 1px 2px rgba(8,13,24,.35);
  --shadow-2: 0 8px 24px rgba(8,13,24,.45);
  --shadow-none: none;

  /* 动效 */
  --ease: cubic-bezier(.2,.7,.3,1);
  --dur-fast: 120ms;
  --dur: 180ms;

  /* 字体 */
  --font-sans: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
```

### 11.2 收敛路线（按收益排序）

| 步骤 | 动作 | 直接收益 |
| --- | --- | --- |
| 1 | 把 `theme.css:6-30` 与 `345-351` 合并成一份 `tokens.css`，删除第二套 `:root` | 消除"同文件内覆盖" |
| 2 | 给 `.primary / .pill / .empty-block / .loading-state / .form-error` 建唯一实现，页面只做布局 | 消除 6 套错误、4 套空态 |
| 3 | `planning.css` 的 80 处 hex → 令牌（尤其 `#fff` 背景） | 修掉 9.2 的三处不可读 |
| 4 | `delivery-approval.css` 的 86 处 hex → 令牌 | 消除浅色孤岛 |
| 5 | `plan-canvas.css` 的 153 处 hex → 令牌（保留其蓝色系为 `--canvas-*` 子令牌） | 保留风格，去掉孤立 |
| 6 | 把 `network.css` / `canvas.css` 的面板/按钮/徽标对齐到第 1 步的令牌 | 三套 studio 收敛为一套"深色 deck" |
| 7 | 统一断点为 `520 / 700 / 900 / 1180`，其余删除或合并 | 52 个媒体查询 → 约 20 个 |
| 8 | 删除 6 处 `!important`（`phase1.css` 的 2 处减弱动效保留） | 消除"用强权打补丁" |

> 注意：第 5 步**不是**把 PlanCanvas 改成绿色系。它现在的蓝青是"执行方案"的语义色，应当保留，只是从"153 个字面量"变成"10 个子令牌"。

---

## 12. P0 / P1 / P2 优先级

### P0（不修就不能答辩演示）

| # | 问题 | 位置 | 验收标准 |
| --- | --- | --- | --- |
| P0-1 | 需求沙盘输入框白底近白字 | `planning.css:134-140` + `theme.css:12` | 输入文字对比度 ≥ 4.5:1；截图存证 |
| P0-2 | 编排节点标题白底近白字 | `planning.css:423-452` + `Planning.tsx:636` | 节点标题对比度 ≥ 4.5:1；截图存证 |
| P0-3 | 文档视图切换按钮不可读 | `document.css:49-59` | 按钮文字对比度 ≥ 4.5:1 |
| P0-4 | `.form-error` 无任何样式 | `Promotion.tsx:283`、`Publication.tsx:235` | 统一样式，红框 + `role="alert"` + 图标 |
| P0-5 | 首屏 loading 与空态混同 | `Workflows.tsx:61` 等约 15 个列表页 | 各页首屏 0.5s 内显示骨架/加载，不显示"没有数据" |
| P0-6 | 主题二选一并固定 | `theme.css` 未提交；`ppt-assets` 为浅色 | 仓库、截图、视频、PPT 四处视觉一致；`git status` 中不再有未提交的主题文件 |
| P0-7 | `window.confirm` 出现在删除操作 | `Deliverables.tsx:248`、`Workflows.tsx:26` | 换成行内/对话框确认，演示中不出现浏览器原生弹窗 |

### P1（答辩前应完成）

| # | 问题 | 位置 | 验收标准 |
| --- | --- | --- | --- |
| P1-1 | 14 页双标题 | `App.tsx:373` vs 14 处 `PageIntro` | 顶栏与页内只保留一个标题层级 |
| P1-2 | 同页两名（派活沙盘/需求沙盘、交付验收/交付审批） | `zh-CN.json`、`Planning.tsx:338`、`DeliveryApprovals.tsx:156` | 每页仅一个名字，且与 Theater 阶段名对得上 |
| P1-3 | `PlanCanvas` 不在导航 | `App.tsx:60-66` | 第 3 阶段可从导航直达，或顶栏提供阶段切换 |
| P1-4 | 七阶段无阶段感 | 仅 `Theater.tsx:257` | 5 个阶段页出现统一 `Stepper` |
| P1-5 | 交付审批整页浅色孤岛 | `delivery-approval.css` | 与 Approvals 同一套皮肤 |
| P1-6 | 6 套错误 / 4 套空态 / 3 套加载 | 见第 4.1 节 | 各收敛为 1 套 |
| P1-7 | 无 Esc / 无焦点陷阱 | `Network.tsx:523`、`WorkflowCanvas.tsx:888` | 3 个对话框支持 Esc、焦点循环、焦点归还 |
| P1-8 | 响应式只测 11 个 Page 键 | `viewport-smoke.mjs:12` | 覆盖 17 个 Page 键 × 2 视口 |
| P1-9 | 技术字段外露 | `Runtime.tsx:444-462`、`Network.tsx:679`、`Results.tsx:536` | 默认折叠，标注"技术详情" |
| P1-10 | 浅色主题对比度 2.31:1 | `phase1.css:1`（`--faint`）、`--muted` | 若最终选浅色，必须调到达标 |

### P2（有时间再做）

| # | 问题 | 位置 |
| --- | --- | --- |
| P2-1 | 字号/圆角/阴影令牌化（32/22/59 → 6/5/3） | 全站 CSS |
| P2-2 | 断点收敛（13 → 4） | 52 个 `@media` |
| P2-3 | 跨页私有类抽公共（`.workbench-stats`、`.promotion-notice`、`.planning-error`） | `promotion.css`、`planning.css` |
| P2-4 | 深色主题角色色板对比度校准 | `roles.css` |
| P2-5 | 导航未读数的读屏支持 | `App.tsx:369` |
| P2-6 | 页面标题同步到 `document.title` | `index.html` 静态 "MAOEH Console" |
| P2-7 | 无样式类钩子清理（`result-journey`、`deliverable-game` 等） | `Results.tsx` |
| P2-8 | 图标体系统一（CSS 伪元素 vs SVG） | `App.tsx:369`、`components.tsx:123` |

---

## 13. 推荐实施顺序与每阶段验收标准

原则：**先"能看清"，再"看起来是一套"，最后"看起来专业"**。不要先动布局，也不要先重构组件。

### 阶段 A（0.5 天）：止血——让所有文字可读

1. 合并 `theme.css` 的两处 `:root`，把 `--ink/--ink-soft/--surface` 等做成唯一来源。
2. 修 `planning.css:138-139`、`423-431`、`document.css:49-59` 三处硬编码。
3. 给 `.form-error` 补样式，并在 Promotion/Publication 换成 `FeedbackBanner` 或新增 `ErrorNotice`。
4. 补 `Empty` 的 loading 变体，替换各列表页的首屏判断。

**验收**：① 三处文字对比度 ≥ 4.5:1（DevTools 读数 + 截图）；② `pnpm typecheck` 与 `pnpm test:unit` 全绿；③ `viewport-smoke` 11 个 Page 键仍无 console error。

### 阶段 B（1 天）：一套皮

1. 把 6 套错误、4 套空态、3 套加载各收敛为 1 套，落到 `components.tsx`。
2. `PlanCanvas` 的蓝色系抽成 `--canvas-*` 子令牌，不再写字面量。
3. `delivery-approval.css` 全面令牌化。
4. 统一断点为 520/700/900/1180。

**验收**：① 任一页面切换到"错误/空/加载"三态，外观一致；② `grep -c '#[0-9a-fA-F]\{3,8\}'` 在 `plan-canvas.css` 与 `delivery-approval.css` 中降到 < 10；③ 13 个断点收敛为 4 个。

### 阶段 C（1 天）：一条线

1. 引入 `PageShell`，统一 12 种根容器与标题策略（只保留一个 `h1`）。
2. 统一页面命名（第 2.2 节表格），让 7 个阶段名 = 页面名 = Theater 标签。
3. 引入 `Stepper`，在 Planning / PlanCanvas / Approvals / Promotion / Publication 显示"第 N / 7 步"。
4. `PlanCanvas` 进导航（或改为 Planning 的子步骤，用 Stepper 表达）。

**验收**：① 任取一个页面，能在 3 秒内说出"我在七阶段的第几步"；② 导航 6 组 16 项与七阶段的映射可用一句话说清；③ 无同页两名。

### 阶段 D（0.5 天）：专业感

1. `window.confirm` → `ConfirmDialog`（Esc、焦点陷阱、焦点归还）。
2. 技术字段折叠进"技术详情"。
3. 弹窗无障碍补齐（`aria-modal`、Esc）。
4. 补 6 页的 `viewport-smoke` 覆盖，并落一套截图回归清单（第 14 节）。

**验收**：① 全站无原生弹窗；② 17 个 Page 键 × 2 视口 0 溢出 0 console error；③ 14 张基线截图可复现。

### 阶段 E（0.5 天）：定稿与证据

1. 固定主题（浅或深），提交 `theme.css`（或删除它）。
2. 重拍 `docs/competition/ppt-assets/shot-*.png` 全套 19 页（含 Foundry / Results）。
3. 在视频与 PPT 中使用与仓库一致的截图。

**验收**：仓库 HEAD 构建出的界面 = 截图 = 视频 = PPT，四方一致。

---

## 14. 当前截图基线与建议回归截图清单

### 14.1 现有基线（真实存在，可复现）

| 位置 | 数量 | 尺寸 | 时间 | 主题 | 覆盖页面 |
| --- | --- | --- | --- | --- | --- |
| `docs/competition/ppt-assets/shot-*.png` | 14 | 852×998（12 张）、1152×998（2 张） | 2026-11-15 22:5x–23:47 | **浅色** | Overview、Network、Agents、Planning、Canvas、Tasks、Workflows、Communications、Events、Runtime、Theater、Deliverables、Promotion、Publication |
| `tests/e2e/artifacts/*.png` | 21 | 混合 | 2026-10-04 至 11-14 | 浅色 | 建公司、工作台、审批、交付、预览 |

**基线缺口（必须补）**：

- 缺 **DeliveryApproval**、**Results**、**PlanCanvas** 三页 —— 恰好是七阶段里第 3、5 阶段的承载页。
- 缺**深色主题**全套 —— 当前工作树是这个主题。
- 缺 **390×844** 移动端 —— 只有桌面。
- 缺**状态截图**：加载中、空数据、错误、禁用、无权限。

> 另外：`shot-planning.png` 顶部标题被吸顶栏压住一半（截图时页面处于滚动中间态），说明这批评分截图**没有做视觉校验**。重拍时应固定 `scrollTop=0`。

### 14.2 建议回归截图清单（19 页 × 5 态，按需裁剪）

| 组 | 页面 | 必需态 |
| --- | --- | --- |
| A 门禁 | Foundry | hero / 填名 / 建公司 / 登录 / 错误 |
| B 我的公司 | Overview | 正常 / 加载 / 空任务书 / 错误 |
| B | Agents | 正常 / 空 / 归档确认 / 加载 |
| B | Network | 正常 / 节点选中 / 预览弹窗 / 空 |
| C 派活 | Planning | 沙盘空 / 沙盘已确认 / 编排结果 / 错误 |
| C | **PlanCanvas** | 正常 / 节点选中 / 校验失败 / 确认弹窗 |
| C | Canvas | 正常 / 节点选中 / 改派弹窗 / 空 |
| C | Tasks | 正常 / 空 / 改派表单 / 错误 |
| D 协作 | Theater | 七阶段全有数据 / 某阶段空 / 流断开 |
| D | Workflows | 正常 / **加载中** / 空 / 删除确认 |
| D | Communications | 正常 / 空 |
| E 验收 | Approvals | 有待批 / 无待批 / 门禁卡 / 执行门禁入口 |
| E | **DeliveryApproval** | 待批列表 / 证据详情 / 空 / 错误 |
| F 交付 | Deliverables | 正常 / 筛选 / 空 / 删除确认 |
| F | Promotion | 草稿 / 已确认 / 错误（`.form-error`） / 空 |
| F | Publication | 待发布 / 已发布 / 失败重试 / 空 |
| G 证据 | Events | 正常 / 含已删除 / 空 |
| G | Runtime | 正常 / 暂停 / 高级详情展开 / 空 |
| H 结果 | Results | 交付全文 / 游戏预览 / 审批卡 / 404 / 加载 |

每张截图固定：视口 1440×900（桌面）+ 390×844（移动）、`scrollTop=0`、中文 locale、固定公司名与 tick（避免每张不同）。

---

## 15. 全站 UI 成熟度评估

### 15.1 分项评分（5 分制，审计判断，非官方评分）

| 维度 | 分数 | 依据 |
| --- | --- | --- |
| 视觉一致性 | **2.0** | 423 色 / 32 字号 / 22 圆角 / 59 阴影；三套设计语言；深色覆盖失效 3 处 |
| 布局一致性 | **2.5** | 12 种外壳、14 页双标题、6 处主操作位置、5 套卡片 |
| 业务叙事（七阶段） | **3.0** | Theater 讲得很清楚，但阶段感只存在于一页；PlanCanvas 不在导航 |
| 交互状态完备 | **2.0** | 显式加载态仅约 2/19（Foundry、Results）；错误 6 套且 1 套无样式；确认交互混用 |
| 工程质量 | **2.5** | 8,741 行 CSS 全量引入；跨页私有类耦合；0 视觉回归；但类型/测试门禁强 |
| 产品定位 | **3.5** | 组织感、经营感、过程可看三项强；技术字段与原生弹窗拖后腿 |
| **综合** | **≈2.5 / 5** | 可用、可演示，**不可直接定稿** |

### 15.2 一句话结论

> 这套 UI 的**信息架构和业务密度已经达到"能讲清楚一家 AI 公司怎么运转"的水平**，问题不在"做得少"，而在"三套皮肤、六种错误、十二种外壳"把同一件事说了很多遍，而且最近一次深色改造只换了外壳没换内脏，导致三个关键页面出现白底白字。

### 15.3 与国赛评审的对应关系

- **过程可复现（25%）**：UI 不是主证据，但"刷新回 Overview、无深链"会削弱"可复现"的观感。
- **方案有效性（25%）**：七个阶段在界面上走不通一条直线（第 3 阶段不在导航），这是**最容易被追问**的一点。
- **方法创新/意图控制（20%）**：`RoleAvatar` + `StatusPill` + 事件账本 + 审批门禁是真正的创新点，但被视觉噪音稀释。
- **工程质量（15%）**：测试门禁强、CSS 组织弱，正好一半一半。
- **用户体验（15%）**：当前是明显的失分项（2.5/5），也是**投入产出比最高**的提分项——阶段 A+B 共 1.5 天即可从 2.5 提到 3.5。

### 15.4 明确的"不要做"

1. **不要为了统一而删除业务页面**。16 个导航页 + `PlanCanvas` + `Results` + `Foundry` 各自承载真实状态机，删任何一页都会破坏闭环。
2. **不要重写 `canvas.css` / `network.css`**。它们是全站最有辨识度的资产，只需把颜色换成令牌。
3. **不要引入 UI 框架**。现在的组件（`StatusPill`、`RoleAvatar`、`Panel`）已经够用，引入 antd/MUI 会把 8,741 行 CSS 变成 8,741 + 框架两套。
4. **不要用 `!important` 继续压主题**。已有 8 处，再加只会让下一次改造更贵。
5. **不要在深色/浅色之间反复横跳**。选定一套，一次性提交，然后重拍全部截图。

---

*本报告为只读审计产物，未修改任何源码、样式、配置、数据或 Git 记录。所有"不可读/不可见"结论标为 E2，实施阶段应以一次浏览器复核为准。*
