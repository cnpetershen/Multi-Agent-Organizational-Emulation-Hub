# MAOEH 全站视觉统一整改记录

> 依据：[`docs/competition/UI_AUDIT.md`](../competition/UI_AUDIT.md)（2026-12-04 只读审计）、
> [`docs/ui/DESIGN-SYSTEM.md`](DESIGN-SYSTEM.md) 与用户 2026-12-15 的整改指令。
> 工作分支：`dsh/ui-unification`（从冻结基线 `b4186b2` 切出，不直接改 `main`）。

## 0. 工作区保护

- 开工前 `main` 与 `origin/main` 均为 `b4186b2`。
- 既有 `stash@{0}`（`DSH pre-sync WIP 2026-12-14`）保持原样，不 pop、不 apply、不 drop。
- 既有未跟踪文件全部保留；本分支只提交整改范围内的文件。
- 既有 `apps/web/src/theme.css`、`docs/competition/UI_AUDIT.md`、`docs/ui/DESIGN-SYSTEM.md`
  先在独立提交 `8823d85` 中按原样保存，作为设计输入的历史快照。
- 不修改业务逻辑、数据结构、实验结果与默认策略；只调整展示层与验收脚本。

## 1. 验收方式

新增 `tests/e2e/ui-visual-audit.mjs`：

- 启动隔离 API（强制 mock、临时事件日志、内存 ownership、临时状态目录）与构建后的
  Web 预览，不读写操作者真实公司状态。
- 用真实 HTTP 链生成数据：沙箱任务书 + 一条已确认方案执行到 M3.6 交付审批门（含 3 个
  已完成任务与证据），使交付审批、交付成果、成果交付中心等页面有真实内容。
- Chrome headless 通过 CDP 遍历 **19 个页面 × 桌面 1440×900 / 平板 768×1024 / 手机
  390×844**，将视口截图、桌面整页截图、Foundry 门禁与 Results 深链一并存入
  `docs/ui/evidence/<批次>/`，并输出 `report.json`：
  - 页面级横向溢出；
  - 文本行框重叠（忽略不可见/被滚动容器裁剪的离屏文本）；
  - 文本对比度（WCAG AA：普通文本 4.5:1、大文本 3:1，含背景合成）；
  - 被裁剪元素、加载/空态计数、浏览器控制台错误；
  - 当前阶段条（七阶段）所属页面。

## 2. P0 修复批次

整改前证据：`docs/ui/evidence/before/`；整改后证据：`docs/ui/evidence/p0-after/`。

### P0-1 交付审批证据文字对比度不足

- **根因**：`console.css` 的全局 `pre` 规则把背景设成浅色 `#fafbfc`，而
  `delivery-approval.css` 只改了证据预览的文字色 `#d5e4ee`，结果浅色文字落在浅色
  背景上（审计实测 **1.25:1**）。同页多处 9–11px 的灰色标签（`#74808c`、`#8b98a5`）
  在浅色底上也只有 **2.79–4.03:1**。
- **修复**：
  - `.delivery-artifact-preview pre` 明确透明背景、去掉多余顶边框，让深色预览容器
    的背景生效（`#d5e4ee` on `#0d1a22` = **13.60:1**）；
  - 证据与审批页的小号标签统一提高到 `#586574`（on `#fffdf8` / `#fbfcfd` /
    `#f7f9fb` = 5.64–5.85:1），证据结果的绿色小标签改为 `#1f6b45`（6.47:1）；
  - 交付审批主按钮与“要求修改”按钮的填充色加深，白字对比度达到 5.15:1 / 5.67:1。
- **验收**：`p0-after` 审计中交付审批页匹配 `delivery*` 与 `pre` 的文本对比度失败数为
  **0**；桌面与手机端证据预览均可读（见 `p0-after/desktop/DeliveryApproval.png`、
  `p0-after/phone/DeliveryApproval.full.png`）。

### P0-2 交付成果 390px 文字重叠

- **根因**：`console.css` 的全局 `header { height: 82px; padding: ... }` 命中页面里
  的 `<header className="project-card-head">`，把卡片头固定在 82px；390px 下卡片头改为
  纵向排列后内容溢出，状态标签/主按钮与下方指标行重叠（审计实测 3 组文本重叠）。
- **修复**：删除未限定作用域的全局 `header` 规则；顶栏已由 `.topbar` 完整定义，页面
  内的 `<header>` 完全交由其自身类名负责。
- **验收**：`Deliverables` 在 390×844 下文本重叠 **3 → 0**，横向溢出 0；布局改为
  身份 → 状态/打开按钮 → 指标行 → “谁做了什么”的单列顺序
  （见 `p0-after/phone/Deliverables.full.png`）。

### P0 测试

- `pnpm --filter @maoeh/web typecheck`：通过。
- `pnpm test:unit`：172 文件 / 1386 测试通过。
- `pnpm --filter @maoeh/web build`：通过（Vite 生产构建）。
- `node tests/e2e/viewport-smoke.mjs`：通过（Edge，11 个核心页 × 1024/390 + 七阶段条）。
- `node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/p0-after`：19 页 × 3 视口
  完成采集，无页面级横向溢出、无控制台错误；剩余对比度问题来自浅色主题的通用 muted
  色，进入下一批“统一设计系统”处理。

> 说明：工作区存在大量与本任务无关的未跟踪历史目录（`.dumate`、`.workbuddy` 等），
> 全仓 `pnpm lint` 会被这些未跟踪文件污染；本批对新整改文件单独执行 ESLint 通过。

## 3. 统一设计系统批次

整改后证据：`docs/ui/evidence/design-after/`（19 页 × 3 视口，57 个视口截图 +
桌面整页截图 + `report.json`）。

### 3.1 令牌层：单一来源

- 新增 `apps/web/src/tokens.css`，把原 `theme.css`、`phase1.css` 中两套相互覆盖的
  `:root` 合并为唯一一份深色令牌；全仓只有一个 `:root`。
- 语义分层：画布/表面层级（`--canvas`、`--surface`、`--surface-subtle`、
  `--surface-raised`、`--surface-hover`）、边框（`--border`、`--border-strong`、
  `--border-soft`）、文字（`--ink`、`--ink-soft`、`--muted`、`--faint`）、语义色
  （`--green/--amber/--red/--blue/--violet/--cyan` 及各自的 `-soft/-line/-fill/-fill-ink`）、
  代码预览（`--preview-*`）、纸张（`--paper-*`）、圆角（5 档）、间距（8 档）、
  字号/字重、阴影/焦点、动效时长与缓动。
- 字体统一为 `--font-sans`（Inter → Segoe UI → Microsoft YaHei/PingFang SC）与
  `--font-mono`；页面中 591 处字号声明改为 10 档字号令牌，47 处阴影改为 3 档阴影令牌，
  191 处圆角改为 5 档圆角令牌；所有 `gap` 声明改为 8 档间距令牌（1–2px 的微型间距保留）。
- 断点统一为 **520 / 700 / 900 / 1180**（折叠侧栏 `min-width: 701px`），原有
  640/680/760/820/860/980/1080/1100 等零散断点全部归并。
- 色彩字面量从审计时的 **956 处 hex / 423 个色值** 收敛为：除 `tokens.css`（78 个
  主题令牌色）与 `roles.css`（角色身份色板，按设计约定豁免）外，所有页面 CSS 的
  hex/rgba 字面量为 **0**；全站 `var(--…)` 引用约 3,676 处。
- 新增单测 `tests/unit/web/ui-design-system.test.ts` 作为守卫：只允许
  `tokens.css`/`roles.css` 出现颜色字面量、只允许一个 `:root`、断点白名单、
  必需令牌存在、`theme.css` 不再存在、shell 不再泄漏裸 `header/aside/pre` 选择器。

### 3.2 外壳与共用原语

- 重写 `console.css` 为只负责壳层结构（侧栏、顶栏、内容框、折叠轨、移动抽屉）；
  所有选择器限定在 `.shell` 作用域，不再污染页面元素。
- 重写 `phase1.css` 为元素与共用原语层：字体/排版、焦点、滚动条、表单、按钮
  （主按钮统一 `--green-fill` + `--green-fill-ink`，对比度 4.91:1）、卡片/面板、
  表格、状态标签（`pill` 五态）、反馈/错误/提示、空态/加载态、详情格。
- 删除旧的 `theme.css` 覆盖层：它的深色令牌并入 `tokens.css`，shell 规则并入
  `console.css`/`phase1.css`，不再存在“后置覆盖页面的主题补丁”。
- 调整 `App.tsx` 的样式导入顺序：`tokens → console → phase1 → 页面样式`，
  保证页面能在同一层叠上下文里覆盖共用样式。
- 导航、卡片、表单、按钮、表格、状态标签全部改走同一套令牌；侧栏图标、
  未读数、连接状态、顶栏运行时状态、语言切换同步统一为深色科技风。
- 文档预览保留纸张配色（`--paper-*`），但预览条、标签页、页脚等控制台外壳
  全部为深色令牌；`doc-tabs` 在深色条上达到 AA 对比度（修复 P0-3）。
- 角色头像改用已校准的深色身份色板，状态点与人工标记继续使用小圆点，不改变
  角色识别色语义。
- 平板/手机顶栏改为两行结构（标题行 + 控件行），避免页名被截断；文档预览条
  在 700px 以下自动换行，避免 `doc-sheet` 横向裁剪。

### 3.3 本批验收

- `pnpm --filter @maoeh/web typecheck`：通过。
- `pnpm exec vitest run tests/unit/web/ui-design-system.test.ts`：6 项通过。
- `pnpm test:unit`：173 文件 / 1392 测试通过（含新增 6 项设计系统守卫测试）。
- `pnpm --filter @maoeh/web build`：通过。
- `node tests/e2e/viewport-smoke.mjs`：通过（Edge，11 页 × 1024/390、七阶段条、
  PlanCanvas 侧栏直达、Theater/Communications 回归）。
- `node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/design-after`：
  57 个页面×视口采集完成；**页面级横向溢出 0、浏览器控制台错误 0、文本对比度
  失败 0**。剩余审计项为下一批的页面级响应式细化：平板/手机 `Network` 画布
  与 `Canvas` 画布的内部裁剪/节点徽标重叠、平板 `Deliverables` 贡献行的任务标题
  与状态标签挤压（归入任务实施阶段修复）、`Foundry` 装饰光晕的容器裁剪。

## 4. 七阶段页面批次

覆盖：规划台（需求沙盘 + 智能体编排）、调整画布、任务实施
（Tasks / Workflows / Deliverables / Results / 改派画布）、交付审批、推广、发布。
统一外观（深色令牌、七阶段阶段条、面板、表单、按钮、状态标签）已在第 3 批完成；
本批只处理这些页面在三个视口下的页面级缺陷与状态一致性。

整改后证据：`docs/ui/evidence/stage-after/`。

### 4.1 本批修复

- **交付成果（任务实施）**：`.project-task-list li` 允许换行、任务文案 `flex: 1 1 140px`、
  状态标签不收缩；768px 平板下 “Implementation” 标题与 “已完成” 标签重叠消失，
  任务行稳定变为“文案 + 状态/操作”两行结构。
- **调整画布**：工具栏允许折行、按钮 `white-space: nowrap`；390px 下“重置布局”
  不再被压成竖排文字。
- **改派画布（任务实施）**：标题与说明在 ≤900px 允许换行、顶栏左列设置
  `min-width: 0`、实例选择器限制为容器宽度；390px 下不再撑出 750px 的内部宽度。
  画布视口本身是有拖拽/缩放的交互面（`cursor: grab`），其内部裁剪按设计意图
  保留并在审计报告中单独归类。
- **推广 / 发布**：给审计指出的无样式 `.form-error` 补上统一错误提示样式
  （红软底、红边、`role="alert"` 沿用现有组件），并在基础层统一。
- 验收脚本的裁剪分类增加“可交互画布视口 / 省略号 / 行截断”等有意裁剪类型，
  继续把非预期裁剪与文本重叠作为失败项报告。

### 4.2 本批验收

- `pnpm --filter @maoeh/web typecheck`：通过。
- `pnpm test:unit`：173 文件 / 1392 测试通过。
- `pnpm --filter @maoeh/web build`：通过。
- `node tests/e2e/viewport-smoke.mjs`：通过（Edge，11 页 × 1024/390、七阶段条）。
- `node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/stage-after`：
  57 个页面×视口；**横向溢出 0、控制台错误 0、文本对比度失败 0、非预期裁剪 0**。
  唯一剩余项为 `phone/Network` 的节点徽标重叠（Network 属于下一批“其余页面”）。

## 5. 其余页面收尾批次

覆盖：总览、协同网络、AI 员工、审批、沟通、协作剧场、运行时、事件、建公司门禁。

### 5.1 协同网络的窄屏布局

- **根因**：`network-world` 原先 `inset: 0` 占满视口，节点用百分比坐标而节点卡片是固定
  像素宽度（136/164px）。单列布局压缩百分比坐标后，390px 下 4 个交付节点互相覆盖；
  数据越丰富越严重（仅少量节点时问题被掩盖）。
- **修复**：
  - ≤1180px：`.network-world` 固定为设计坐标空间 **1000×640**，节点/连线和节点文字按
    同一套世界坐标整体缩放，由视口裁剪，继续用原有拖拽与 70%–140% 缩放控件查看；
  - >1180px：保留原桌面布局；
  - ≤520px：隐藏节点内的草稿/审批徽标行、压缩工作流节点宽度；状态仍由节点边色与右侧
    实时检查器表达。
- **验收**：1440/768/390 三个视口 `Network` 均无文本重叠、无页面级横向溢出；节点在
  可拖拽/缩放画布中的视口裁剪在审计中归为有意裁剪。

### 5.2 其余页面与建公司门禁

- `Foundry` 的 `foundry-hero::after` 是 `overflow: hidden` 内的装饰光晕，审计归类为有意
  裁剪，不改动布局与业务。
- Overview / Agents / Approvals / Communications / Theater / Runtime / Events 均由同一套
  深色令牌驱动，沿用统一顶栏、面板、表格、状态标签、表单与空/加载样式。

### 5.3 真实数据验收中补修

- 使用更接近真实数据的两条执行链路复核时，发现：
  - 推广/发布工作台的 sticky 操作栏背景在前一批被映射为 `--border-soft`（半透明），
    会与滚动内容叠在一起；现改为 `--surface-overlay` + blur，≤900px 改为静态操作栏，
    不再遮挡表单内容。
  - 需求编辑器里关闭的 `<details>`（需求版本对比）内容被审计误报为文本重叠；审计脚本
    现在按浏览器实际渲染隐藏折叠内容，规划台三视口均 clean。
- 完整结果见最终验收（第 6 节，`docs/ui/evidence/final/`）。

## 6. 最终全量验收

### 6.1 执行方式

```bash
node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/final --full --interactions
```

- 隔离环境：临时 API（强制 mock）、临时事件日志、内存 ownership、临时状态/浏览器 profile，
  不读写操作者真实公司数据；状态目录在成功后删除。
- 真实 HTTP 种子链：
  - 1 条沙箱任务书（用于 Planning 会话、Theater 独立复核、工作流草案）；
  - 执行 A：已确认方案 → 真实 workflow/task/agent 执行 → 停在 M3.6 交付审批门；
  - 执行 B：同样执行完成后人工批准 → 推广方案创建并确认 → 发布草稿确认并执行本地发布。
- 19 页：17 个 `Page` 组件 + `Results` 深链 + `Foundry` 建公司门禁。
- 3 视口：桌面 1440×900、平板 768×1024、手机 390×844（`prefers-reduced-motion: reduce`）。

### 6.2 截图与指标

- `docs/ui/evidence/final/<viewport>/<Page>.png`：57 张视口截图（19 × 3）。
- `docs/ui/evidence/final/<viewport>/<Page>.full.png`：57 张整页截图（`--full`）。
- `docs/ui/evidence/final/contact-sheet-desktop.png`、`contact-sheet-phone.png`：全站总览拼图。
- `docs/ui/evidence/final/report.json`：每页/视口的完整指标、诊断值、9 项交互结果。
- 最终审计结果（57 个页面×视口）：
  - 页面级横向溢出：**0**
  - 浏览器控制台/未捕获错误：**0**
  - 文本对比度失败（WCAG AA）：**0**
  - 文本行框重叠：**0**
  - 非预期内容裁剪：**0**
  - 有意裁剪（省略号、行截断、可拖拽/缩放画布视口、装饰光晕）：单独归类，不计为缺陷。

关键诊断值（`report.json` 内的 `diagnostics`）：

| 项 | 位置 | 结果 |
| --- | --- | --- |
| 需求沙盘输入框 | Planning 桌面/手机 | **15.66:1**，文字 `--ink` on `--surface` |
| 编排节点标题 | Planning 桌面/手机 | **15.66:1** |
| 文档视图切换按钮 | Results 桌面/手机 | **7.73:1** |
| 交付审批证据预览 | DeliveryApproval 桌面/手机 | **14.78:1**（preview 面板上） |
| 交付审批证据标签 | DeliveryApproval 手机 | **7.43:1** |
| 交付成果卡片头高度 | Deliverables 手机 | **129px**（原全局 header 规则固定 82px 导致溢出） |
| 交付成果指标行 | Deliverables 手机 | **49px**，与卡片头无重叠 |

### 6.3 实际交互（`report.interactions`，9/9 通过）

1. 桌面侧栏折叠/展开。
2. 手机导航抽屉打开/关闭。
3. 交付成果筛选切换并恢复“全部”。
4. 交付成果卡片打开 `/results/:taskId` 深链。
5. 交付审批证据泊位切换，预览保留。
6. 规划台选择需求后显示编辑器与 4 个编排节点。
7. 运行时“高级详情”展开。
8. 语言切换（中文 → English → 中文，Overview 标题往返）。
9. 全部交互过程无浏览器错误。

### 6.4 测试报告

| 检查 | 结果 |
| --- | --- |
| `pnpm --filter @maoeh/web typecheck` | 通过 |
| `pnpm test:unit` | 173 文件 / **1392** 测试通过（含新增 6 项设计系统守卫） |
| `pnpm test:integration` | 70 文件 / 272 测试通过；预览 HTTP 1 文件 / 2 测试通过 |
| `pnpm test:acceptance` | 10 文件 / 30 测试通过 |
| `pnpm test:simulation` | 4 文件 / 25 测试通过 |
| `pnpm --filter @maoeh/web build` | 通过（仅既有的大 chunk 提示） |
| `node tests/e2e/viewport-smoke.mjs` | 通过（Edge 159，11 页 × 1024/390 + 七阶段条 + Theater/Communications） |
| `node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/final --full --interactions` | 57 个页面×视口全部 clean；9/9 交互通过 |
| ESLint（改动 TS/MJS 文件） | 通过 |

> 本工作区有大量与本任务无关的未跟踪历史目录，导致全仓 `pnpm lint` 报错（约 1274 项）；
> 该噪声在整改前即存在。这里只对触及的 TS/MJS/CSS 以及新增测试执行 ESLint 与设计系统守卫。
> 本分支未修改业务事件、API、数据结构、实验结果或默认策略；所有验证均为 Mock/确定性环境，
> 未调用真实模型。

### 6.5 变更清单（按范围）

- **设计令牌**：新增 `apps/web/src/tokens.css`；删除被合入的 `apps/web/src/theme.css`。
- **壳层/基础**：重写 `console.css`（作用域限定在 `.shell`）、`phase1.css`（基础元素/共用原语）；
  `App.tsx` 调整样式导入顺序并引入 `tokens.css`。
- **样式迁移**：页面与组件 CSS（31 个文件）移除字面量颜色/字号/圆角/阴影/断点，
  统一走令牌；保留 `roles.css` 角色身份色板作为约定例外。
- **文档预览**：`document.css` 采用 `--paper-*` 纸张令牌 + 深色控制台预览条；
  `delivery-package.css` 统一到 preview/深色令牌。
- **P0**：`console.css` 移除全局 `header` 影响；`delivery-approval.css` 修正证据预览背景与
  标签/按钮对比度。
- **七阶段**：`deliverables.css` 贡献行换行、`plan-canvas.css` 工具栏折行、
  `canvas.css` 手机顶栏换行、`phase1.css` 新增 `.form-error`。
- **其余页面**：`network.css` 窄屏固定 1000×640 世界坐标并保持拖拽/缩放；
  `promotion.css` sticky 操作栏背景与窄屏静态化。
- **验收工具**：新增 `tests/e2e/ui-visual-audit.mjs`、`tests/unit/web/ui-design-system.test.ts`；
  证据目录 `docs/ui/evidence/{before,p0-after,design-after,stage-after,final}/`；
  本文档 `docs/ui/UI_REMEDIATION.md`。
- **保留不动**：`stash@{0}`（DSH pre-sync WIP）未 pop/apply/drop；所有未跟踪历史文件保留；
  `main`/`origin/main` 未改（基线仍为 `b4186b2`）。

### 6.6 明确未纳入本分支的审计条目

以下条目会改动交互状态、业务外壳或导航命名，超出“视觉统一且不改业务逻辑/页面结构”的约束，
本分支有意保持原状，建议作为后续独立专题处理：

- 审计 P0-5 的首屏 loading 与空态区分（本次统一了 loading/empty 的视觉，但未重构各页
  首次请求的状态机）；
- 审计 P0-7 的 `window.confirm` 替换为自定义对话框；
- P1-1/P1-2 的双标题与重复页名（保留现有 i18n 与 E2E 标题选择器）；
- P1-7 对话框 Esc/焦点陷阱、P1-9 技术字段折叠、P2-8 图标体系升级。

### 6.7 Git 提交记录（分支 `dsh/ui-unification`）

| 提交 | 说明 |
| --- | --- |
| `8823d85` | chore(ui): preserve pre-remediation theme layer and audit inputs |
| `76a1144` | fix(ui): resolve P0 delivery evidence contrast and mobile deliverable overlap |
| `1d9742c` | feat(ui): unify the console on one dark token-driven design system |
| `0a8e6f0` | fix(ui): finish seven-stage page polish and responsive states |
| `21a5869` | fix(ui): finish remaining pages and harden visual audit coverage |
| 本提交 | docs(ui): add final 19-page acceptance evidence and report |

> 分支推送：`origin/dsh/ui-unification`。基线 `main` 仍为 `b4186b2`；未创建 PR，
> 可按 `https://github.com/cnpetershen/Multi-Agent-Organizational-Emulation-Hub/compare/main...dsh/ui-unification`
> 供 Codex 独立复核。

