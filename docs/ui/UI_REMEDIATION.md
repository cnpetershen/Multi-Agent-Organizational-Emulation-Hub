# MAOEH 全站视觉统一整改记录

> 依据：[`docs/competition/UI_AUDIT.md`](../competition/UI_AUDIT.md)（2026-12-04 只读审计）、
> [`docs/ui/DESIGN-SYSTEM.md`](DESIGN-SYSTEM.md) 与用户 2026-12-15 的整改指令。
> 工作分支：`dsh/ui-unification`（从冻结基线 `b4186b2` 切出，不直接改 `main`）。
>
> **第二轮（2026-12-15）**：Codex 对 `dsh/ui-unification@7dc1345` 的独立复核判为 FAIL，
> 指出 B1–B6 六个阻断项（协同网络坐标/重置、主按钮四态对比度、整页截图 12000px 截断、
> 验收脚本失败不退出、四个未定义 CSS 变量、阶段导航当前步骤可见性）。第二轮定点修复、
> 前后证据与复测见 **第 7 节**；第 7 节为第二轮历史结论。
>
> **第三轮（2026-12-15）**：Codex 对 `dsh/ui-unification@8d28c5d` 的第二轮独立复核指出四项问题：
> 语言切换后阶段导航当前步骤不可见（B6）、零页面验收假通过（B4）、截图检查器假通过、
> 手机抽屉键盘焦点缺陷。第三轮定点修复、正负向证据、完整验收与提交记录见 **第 8 节**；
> 第 8 节为第三轮历史结论。
>
> **合并（2026-12-19）**：Codex 第四轮复核 PASS；`dsh/ui-unification@4e38e90` 已通过
> `--no-ff` 合并至 `main`，合并提交 `9962d77`。合并前 refs、合并后构建/类型检查/核心 UI
> 验收/`viewport-smoke` 结果与七阶段、三视口确认见 **第 9 节**；第 9 节为当前最终结论。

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

## 6. 最终全量验收（第一轮，历史记录）

> 本节记录第一轮验收（`dsh/ui-unification@7dc1345`）。该版本的验收脚本没有把视觉/交互
> 失败转成非零退出，且未覆盖主按钮四态对比度、阶段导航可见性、协同网络几何和真实整页
> 高度，因此其“全部 clean”结论被第二轮复核修正。第二轮结果与证据见第 7 节；
> `docs/ui/evidence/final/` 已替换为第二轮产物，第一轮 `final/` 可在 Git 历史 `7dc1345` 查看。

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
| `7dc1345` | docs(ui): add final 19-page acceptance evidence and report |

> 分支推送：`origin/dsh/ui-unification`。基线 `main` 仍为 `b4186b2`；未创建 PR，
> 可按 `https://github.com/cnpetershen/Multi-Agent-Organizational-Emulation-Hub/compare/main...dsh/ui-unification`
> 供 Codex 独立复核。

## 8. 第三轮定点整改（Codex 第二轮 FAIL）

> 基线：`dsh/ui-unification@8d28c5d`。本轮仅在 `dsh/ui-unification` 分支修改，不合并 `main`；
> `main` 与 `origin/main` 仍为 `b4186b2`。既有 `stash@{0}` 未 pop/apply/drop，既有未跟踪历史
> 文件保留；不修改业务逻辑、数据结构、模型策略或历史实验；不调用真实模型，全部使用隔离
> Mock API 与临时状态。本轮不扩大范围：仅改阶段导航、移动抽屉键盘焦点和验收工具，不改
> 已通过的视觉令牌、页面布局或业务页面。

### 8.1 四项复核问题与修复摘要

| 项 | 复核发现 | 根因 | 修复 | 证据（`docs/ui/evidence/round3/`） |
| --- | --- | --- | --- | --- |
| **B6** | 中英文切换后手机/平板阶段导航当前步骤不可见 | `StageNav` 只以 `page` 为 effect 依赖，英文标签变宽只改变 rail 的 `scrollWidth`、不改变 border-box，`ResizeObserver` 不会触发；旧实现只对齐第一个 active 步骤 | effect 依赖加入 `locale`；按 active 步骤整体组居中，覆盖 Planning 双激活；保留 resize/ResizeObserver | `before/stage-language/*-en.png`；`after/stage-language/*-en.png`；before/after report |
| **B4** | 指定不存在页面或零检查时假通过 | `--only` 未校验；`only!==null` 时旧的 `complete` 公式直接为 true；`expectedGroups` 为 null | 启动前 preflight 拒绝未知页面/空选择；运行后按预期 page×viewport 清单校验缺页/多页/零检查；`complete` 必须所有预期项实际检查通过且无任何失败 | `before/b4-zero-page-before-*`；`after/b4-zero-page-after-*`；`after/audit-selftest.log` |
| **检查器** | 截图检查器假通过 | 旧检查器只读 PNG 头部宽高与 report，不解码像素、不查预期页面清单/身份、不查重复图 | 全量 PNG 结构 + CRC + IDAT inflate + 扫描线 filter 解码；强制 19 页×3 视口、预期页/数量/身份、重复内容检测、report 完整性检查 | `before/checker-before-*`；`after/screenshot-check-after.json`；`after/screenshot-check-selftest.log` |
| **焦点** | 手机导航抽屉焦点进入屏外控件 | 关闭的抽屉仍可聚焦；无焦点陷阱、无 Escape、无焦点恢复；菜单按钮无展开/控制关系 | `App` 增加窄屏状态与媒体监听；关闭时 aside `inert`、打开时 main `inert`；打开聚焦抽屉控件并限制 Tab/Shift+Tab；Escape 关闭；关闭后恢复焦点到菜单按钮 | `before/b6-focus-before-report.json`；`after/b6-focus-after-report.json`；`after/round3-final-report.json` |

### 8.2 B6 — 语言切换后的阶段导航

- 修复文件：`apps/web/src/components/StageNav.tsx`。
- 修复内容：
  - `useI18n()` 取出 `locale`，导航对齐 effect 依赖 `[page, locale]`；
  - 不再只居中第一个 active 步骤，而是按全部 active 步骤的首尾矩形整体居中；Planning 同时标记
    第 1、2 阶段时也会统一保持可见；
  - 保留 `ResizeObserver` 与窗口 resize 监听，切换语言、改变字体/标签宽度时重新对齐 rail 的
    `scrollLeft`，不触碰页面滚动或业务状态。
- 修复前复现（`before/b6-focus-before-report.json`，18 个 stage-language 检查）：
  - 5 个检查失败：平板 `Promotion`、`Publication`，手机 `DeliveryApproval`、`Promotion`、`Publication`；
  - 例：手机切英文后 `Promotion` 当前项为 `322..424`，rail 为 `28..362`（右侧 62px 不可见）；
  - 其余阶段（含 Planning 双激活、Workflows 第 4 阶段）作为正向对照由同一检查覆盖；
  - 每个视口在 zh / en / zhAfter 三个相位都覆盖全部七阶段（覆盖率在所有视口、所有相位均为
    7/7，未发现阶段缺失）。
- 修复后（`after/round3-final-report.json`）：
  - 18/18 stage-language 检查通过；三视口 × zh/en/zhAfter 的阶段覆盖均为完整七阶段；
  - 修复后位置示例：手机 Promotion `168..270 ⊂ 28..362`；平板 Publication `637..729 ⊂ 259..729`；
  - 导航节点始终 `present=true`、`allActiveVisible=true`，切换文本方向后再切回中文也保持可见；
  - 前后对照截图：`before/stage-language/phone-Promotion-en.png` 与
    `after/stage-language/phone-Promotion-en.png`（以及全部 6 个阶段页 × 手机/平板）。
- 复现：`node tests/e2e/ui-visual-audit.mjs --out <dir> --interactions`；报告字段
  `report.stageLanguage.checks[]` 与 `report.stageLanguage.coverage`。
- 说明：本轮复现中组件通常仍挂载，但当前步骤滑出可滚动 rail 可视区（在复现场景中即阶段导航
  的当前步骤“消失”）；检查同时要求 stage-nav 存在、可见且所有 active 步骤完整落在 rail 内。

### 8.3 B4 — 零页面验收与 `complete` 语义

- 修复文件：`tests/e2e/ui-visual-audit.mjs`、`tests/e2e/ui-visual-audit-selftest.mjs`。
- 修复前（`before/b4-zero-page-before-report.json`、`before/b4-zero-page-before-exit.json`、
  `before/b4-zero-page-before.log`）：
  - `--only=NoSuchPage` 退出码为 **0**；
  - `pages` 为 0、`failures` 为 0、`screenshotSummary.expectedGroups` 为 `null`、
    `capturedGroups` 为 0、`complete` 为 **true**。
- 修复后：
  - 启动浏览器/seed 之前先解析请求页面集合：未知名称记录 `unknown-page`；空/无有效选中记录
    `page-set`；直接写报告并 `exit 1`，不会再出现“0 页但 complete=true”；
  - 正常执行结束后按 `requestedPages × 3 viewports` 生成预期页面清单，逐一校验实际捕获；
    缺页/多页/零捕获均记录 `page-set`；
  - 报告新增 `expectedPages`、`requestedPages`、`unknownPages`，摘要新增
    `expectedPages`、`expectedGroups`、`capturedGroups`、`checkedGroups`、`verifiedGroups`、
    `missingGroups`、`failedGroups`；
  - `complete` 仅在以下条件同时成立时为 true：存在预期页面、全部预期 page×viewport 实际
    捕获、每个页面截图记录为 ok、页面级断言无失败；所有断言（含交互）结束后若有任何失败，
    `finally` 会把 `complete` 置为 false 并设置退出码 1。
  - 定向 `--only=Overview` 的预期集合是 3 组（该次实际检查的对象）；`--only` 为空或全是未知名称
    时为 0 组并失败。最终完整运行预期为 19 页 × 3 视口 = 57 组。
- 修复后证据：
  - `--only=NoSuchPage`：退出码 1，failure types `unknown-page,page-set`，0 页，`complete=false`；
  - `--only=`：退出码 1，failure types `page-set`，0 页，`complete=false`；
  - `after/b4-negative-selftest/report.json`：定向 Overview 注入故障后 `complete=false`；
  - `after/round3-final-report.json`：57 页组、`checkedGroups=57`、`verifiedGroups=57`、
    `complete=true`、`failures=[]`。
- 正/负向测试：`after/audit-selftest.log` 的包装脚本同时运行：
  - 正常预期集合 + 注入故障 → 主审计退出 1，捕获 `contrast` / `horizontal-overflow` /
    `overlap` / `screenshot-size` / `interaction` 等 15 个失败（其中 `screenshot-size` 包含
    3 个逐页失败和 1 个汇总失败）；
  - 未知页面 `--only=NoSuchPage` → 退出 1，`unknown-page,page-set`；
  - 空选择 `--only=` → 退出 1，`page-set`；
  - 包装脚本 9 项断言全部通过（退出 0）。

### 8.4 截图检查器加固与负向注入

- 修复文件：`tests/e2e/ui-screenshot-check.mjs`、新增
  `tests/e2e/ui-screenshot-check-selftest.mjs`。
- 修复前（`before/checker-before-mutations.json`、`before/checker-before-*.log`）：
  - 旧检查器对三类注入全部返回 0 / `ok:true`：
    1. 截断 `tablet/Events.full.png` 末尾 16 字节；
    2. 将 `desktop/Network.png` 覆盖为 `desktop/Overview.png`；
    3. 删除 `phone/Agents` 的 report 条目与图片。
- 修复后检查内容：
  - **真实 PNG 解码**：签名、分块边界、CRC32、IHDR、IEND、IDAT `inflate`、
    解压后每行长度与扫描线过滤字节；并验证解码宽高等于 report 页面指标；
  - **预期页面清单**：内置 19 个页面 × 3 个视口的 57 个唯一 page×viewport key；要求
    report 的页面 key 集合、数量、`page`/`viewportName` 身份和每页文件路径一致；
  - **截图数量与身份**：每页必须有视口图与整页图，共 114 张；禁止重复文件引用；
  - **重复内容防冒充**：对同一视口/同一类型（视口或整页）的不同页面计算 SHA-256，
    检测跨页面重复内容（同页视口图与整页图相同是允许的，如 Foundry）；
  - **report 完整性**：`screenshotSummary.complete === true`、预期/捕获组数 57、
    `failures` 为空、未列出 missing/mismatch、预期页面清单存在；
  - 输出结构化 `errors`、`duplicates`、`imagesDecoded`、`tallPagesOver12000`，有任何
    错误以非零退出。
- 修复后证据：
  - `after/screenshot-check-after.json`（在 `docs/ui/evidence/final` 上运行）：
    `groups: 57`、`imagesChecked: 114`、`imagesDecoded: 114`、`errors: []`、
    `duplicates: []`、`ok: true`；高于 12000px 的 Events 两页仍完整解码；
  - `after/screenshot-check-selftest.log`：原始证据通过（status 0）；截断 PNG、破坏 CRC、
    缺页、缺图片文件、跨页重复图片 5 个负向注入全部 status 1（错误分别命中 truncated/CRC/
    missing group/missing file/identical image content）。
- 复现：
  ```bash
  node tests/e2e/ui-screenshot-check.mjs --out docs/ui/evidence/final --require-57
  node tests/e2e/ui-screenshot-check-selftest.mjs --out docs/ui/evidence/final
  ```

### 8.5 手机抽屉键盘焦点

- 修复文件：`apps/web/src/App.tsx`（无 CSS 改动）。
- 修复前（`before/b6-focus-before-report.json` / `before/b6-focus-before.log`）：
  - 抽屉关闭时 `aside.inert=false`，`menu-toggle` 无 `aria-expanded`/`aria-controls`；
    从菜单按钮 Shift+Tab 后焦点进入屏外抽屉控件（`offscreenFocused:true`）；
  - 用 Enter 打开后焦点留在菜单按钮（`activeInsideAside:false`、`mainInert:false`）；
  - Escape 不关闭抽屉；用 Enter 点击关闭按钮或导航按钮后，焦点仍留在屏外抽屉内的按钮上；
  - 4 个键盘焦点交互全部失败，前一份 report 共 11 个失败（含 B6）。
- 修复后：
  - 用 `matchMedia('(max-width: 700px)')` + resize 同步窄屏状态；
  - 窄屏关闭：`aside.inert=true`，屏外按钮退出 Tab 顺序；菜单按钮带
    `aria-expanded` / `aria-controls="console-sidebar"`；
  - 窄屏打开：`main.inert=true`；焦点进入抽屉（关闭按钮），Tab 从最后一项回卷到第一项，
    Shift+Tab 从第一项回卷到最后一项（20 个可见抽屉控件）；
  - Escape 关闭并把焦点还给菜单按钮；关闭按钮 Enter、导航按钮 Enter 关闭后同样恢复焦点；
  - `after/b6-focus-after-report.json` 与 `after/round3-final-report.json`：
    4 个焦点交互全部通过；完整 19 项交互全部通过。
- 复现：`node tests/e2e/ui-visual-audit.mjs --out <dir> --interactions`，查看
  `report.interactions` 中 4 条 `mobile drawer …` 与 `report.pages` 的页面错误为 0。

### 8.6 第三轮完整验收

执行：

```bash
node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/final --interactions
node tests/e2e/ui-screenshot-check.mjs --out docs/ui/evidence/final --require-57
node tests/e2e/ui-visual-audit-selftest.mjs --out docs/ui/evidence/round3/after/b4-negative-selftest
node tests/e2e/ui-screenshot-check-selftest.mjs --out docs/ui/evidence/final
```

最终结果（`docs/ui/evidence/final/report.json`）：

- 19 页 × 3 视口 = **57 组**；`failures: []`，`assertions.failed: 0`；
- `screenshotSummary`：`expectedGroups: 57`、`capturedGroups: 57`、`checkedGroups: 57`、
  `verifiedGroups: 57`、`complete: true`、`missing/mismatches/failedGroups` 均为空；
- 页面级横向溢出、控制台错误、对比度、文本重叠、非预期裁剪、网络几何、主按钮对比度、
  截图高度等检查全部无失败；主按钮仍为 492 个状态测量、四态最低 4.91:1（沿用并复测通过）；
- 交互 **19/19 通过**（原 12 项 + 4 项抽屉键盘焦点 + 3 项阶段语言切换；其中原 12 项保留）；
- 阶段语言：18/18 检查通过，桌面/平板/手机 × zh/en/zhAfter 全七阶段覆盖；
- 截图：最终 `final/` 含 **132 张 PNG**：114 张页面截图（57 视口 + 57 整页）、12 张语言
  切换后的阶段页截图（`stage-language/`）、4 张主按钮状态图、2 张 contact sheet；
- 独立检查器：114 张页面截图全部真实解码（`imagesDecoded:114`），跨页重复 0，
  57 组/预期清单/身份/数量全部通过；Events 整页 1440×12221 与 768×15137 仍一致。

本轮回归：

| 检查 | 结果 |
| --- | --- |
| `pnpm test:unit` | 173 文件 / **1394** 测试通过 |
| `pnpm test:integration` | 70 文件 / 272 测试通过；预览 HTTP 另 1 文件 / 2 测试通过 |
| `pnpm test:acceptance` | 10 文件 / 30 测试通过 |
| `pnpm test:simulation` | 4 文件 / 25 测试通过 |
| `pnpm --filter @maoeh/web typecheck` | 通过 |
| `pnpm --filter @maoeh/web build` | 通过 |
| `node tests/e2e/viewport-smoke.mjs` | 通过（Edge 159；1024/390 两档各 11 页） |
| `ui-visual-audit`（含 interactions） | 通过：57 页组、0 failures、19/19 交互 |
| `ui-visual-audit-selftest` | 通过：注入故障主审计退出 1（15 次失败），未知页面/空选择均退出 1 |
| `ui-screenshot-check` + selftest | 正向 57 组/114 张解码/0 errors；5 个负向注入全部退出 1 |
| ESLint（本轮改动 TS/MJS 文件） | 通过 |

> 说明：全仓 `pnpm lint` 仍会扫描工作区原有未跟踪历史目录产生噪声（整改前即存在）；
> 本轮对全部改动文件单独执行 ESLint，均通过。未调用真实模型，全部为 Mock/隔离数据。

### 8.7 Git 提交记录（第三轮）

| 提交 | 说明 |
| --- | --- |
| `514c0b5` | fix(ui): keep stage navigation visible through language switches（B6） |
| `c26c16c` | fix(ui): trap keyboard focus in the mobile navigation drawer（键盘焦点） |
| `b33ff25` | test(ui): fail closed on zero-page audits and harden screenshot checks（B4、检查器与正负向测试） |
| 本轮文档/证据提交 | docs(ui): record round-3 review fixes and evidence（见 `git log -1`） |

> 上述提交均推送到 `origin/dsh/ui-unification`；`origin/main` 未动（仍为 `b4186b2`）。
> 第三轮证据：`docs/ui/evidence/round3/`（before/after）；最终证据：
> `docs/ui/evidence/final/`（已替换为第三轮产物；第二轮 final 保留在 Git 历史中）。
> Codex 复审入口：
> `https://github.com/cnpetershen/Multi-Agent-Organizational-Emulation-Hub/compare/main...dsh/ui-unification`。

### 7.10 第四轮定点修复：手机网络拖拽验收稳定性

Codex 第三轮复核在 `4ea3589` 发现唯一阻断：人工拖拽可用，但 `ui-visual-audit.mjs`
在手机网络页偶发记录 `dragged: false`。根因是 CDP 设备尺寸切换后脚本只等待路由和节点出现，
未等待 `.network-viewport` 的响应式矩形稳定；随后只发送一个 `mouseMoved`，React Pointer
事件可能没有经过连续移动阶段。该问题位于验收驱动层，不涉及网络画布业务逻辑。

第四轮只修改 `tests/e2e/ui-visual-audit.mjs`：

- 导航到协同网络后等待画布实际宽度达到稳定阈值且高度至少 500px；
- 拖拽改为 8 帧连续 CDP `mouseMoved`，保留真实 `mousePressed` / `mouseReleased` 和位移断言；
- 未跳过 `dragged`，仍要求拖动后中心偏差超过 5px，随后重置回中心并恢复 100%。

验证结果：相同命令连续三轮在 Mock 环境下均通过 57 组页面与全部交互；手机和平板独立鼠标
操作均观察到真实位移并在重置后恢复中心。回归测试全部通过：unit 1394、integration 272+2、
acceptance 30、simulation 25、architecture 62、viewport smoke、截图完整性 57/114，
Web typecheck、全仓 lint 和构建均通过。未调用真实模型。

### 8.8 第三轮变更文件

- `apps/web/src/components/StageNav.tsx` — B6 语言切换对齐。
- `apps/web/src/App.tsx` — 移动抽屉焦点约束、inert、Escape、焦点恢复、ARIA 关系。
- `tests/e2e/ui-visual-audit.mjs` — 预期页面契约、零页/缺页失败、阶段语言检查、
  抽屉键盘焦点断言与交互测试。
- `tests/e2e/ui-visual-audit-selftest.mjs` — 负向故障 + 未知页面/空选择用例。
- `tests/e2e/ui-screenshot-check.mjs` — 真实 PNG 解码与预期清单/身份/重复内容校验。
- `tests/e2e/ui-screenshot-check-selftest.mjs` — 新增检查器负向注入自测。
- `docs/ui/UI_REMEDIATION.md`、`docs/ui/evidence/round3/`、`docs/ui/evidence/final/`。
- 未改动：`main`、`stash@{0}`、既有未跟踪历史文件、业务逻辑/API/数据结构/模型策略/实验结果。

## 7. 第二轮定点修复（Codex 独立复核 FAIL）

> 来源：Codex 对 `dsh/ui-unification@7dc1345` 的独立复核 FAIL 报告（B1–B6）。
> 本轮不推倒重构、不合并 `main`；`main` 与 `origin/main` 仍为 `b4186b2`；
> 既有 `stash@{0}` 未 pop/apply/drop；原有 **3676** 个未跟踪文件保留；只提交本轮的
> UI、测试与证据文件。未改变业务逻辑、数据结构、模型策略或历史实验。

### 7.1 阻断项总表

| 编号 | 复核发现 | 根因与修复 | 前后证据（`docs/ui/evidence/round2/`） | 复现测试 |
| --- | --- | --- | --- | --- |
| **B1** | 协同网络 768/390 节点坐标异常，重置视图/居中不正常 | `network.css` 的窄屏规则先写 `top/left` 后写 `inset: auto`，后者把 `top/left` 重置为 `auto`，世界容器被定位到静态位置后再 `translate(-50%,-50%)`；现调整顺序 | `before/b1-tablet-network.png`、`before/b1-phone-network.png`；`after/b1b6-*.png`；两份 report JSON | 审计 `networkGeometry` + `network … reset view` 交互 |
| **B2** | 主按钮交互态文字对比度不足 | `--green-fill-hover` 为 `#12927a`，与 `--green-fill-ink` 仅 3.77:1；改为 `#0c6e5c`（6.00:1），新增按下态 `--green-fill-active: #0a5c4d`（7.70:1）及 `.primary:active:not(:disabled)` | `before/b2-primary-states/`、`after/b2-primary-states/`；两种 report | 设计令牌单测 + 审计对全部 `.primary` 的四态浏览器测量 |
| **B3** | 整页截图被 12000px 截断 | `captureScreenshot` 使用 `Math.min(size.height, 12000)`；删除上限，并对每张整页 PNG 解析实际宽高，与 `scrollWidth`/`scrollHeight` 比对，同时校验 57 组完整 | `before/b3-before-*.json`、`before/b3-*-events-full.png`；`after/b3-*`、`after/b3-screenshot-check.json` | `ui-visual-audit` 内置校验 + `ui-screenshot-check.mjs --require-57` |
| **B4** | 视觉/交互失败仍退出 0；断言不够真实 | 旧脚本只记录 flags，只有抛异常才设置退出码。现累计 `failures`，所有视觉/交互断言失败在 `finally` 统一设置非零退出；补齐筛选恢复、交付审批目标证据切换等真实断言 | `before/b4-before-script-exit-zero.log`、`before/b4-before-report.json`；`after/b4-negative-selftest/`、`after/b4-negative-selftest.log` | `ui-visual-audit-selftest.mjs` 注入故障证明非零退出 |
| **B5** | `--cyan-line`、`--violet-line`、`--shadow-tint`、`--edge` 未定义 | 在设计令牌补上四个值；移除所有无 fallback 的未定义引用 | `before/b5-before-undefined-vars.json`、`before/b5-*.png`；`after/b5-after-undefined-vars.json`、`after/b5-*.png` | 设计系统 guard 测试扫描 `var(--…)` 无 fallback 引用 |
| **B6** | 手机 4–7 阶段、平板 5–7 阶段当前步骤不可见 | 阶段横向 rail 不会自动滚动到当前步骤；`StageNav` 在页面切换、容器/窗口尺寸变化时把当前步骤居中到 rail 内 | `before/b6-*.png`；`after/b1b6-*.png` | 审计 `stageActiveVisibility`：全部阶段页 × 三视口，当前步骤必须完整位于 rail 内 |

### 7.2 B1 — 协同网络居中与重置视图

- 修复文件：`apps/web/src/network.css`。
- 修改前（`before/b1-b2-b6-before-report.json`）：
  - 768px：`worldCenterDelta = (-249.33, -250)`，`coreCenterDelta = (-249.33, -250)`；
  - 390px：`worldCenterDelta = (-178.33, -250)`，`coreCenterDelta = (-178.33, -250)`；
  - 修改前截图：`before/b1-tablet-network.png`、`before/b1-phone-network.png`（图中核心与节点偏到左上）。
- 修改后（`final/report.json` 与本轮 after target report）：
  - 1440/768/390 三视口 `worldCenterDelta` 均为 `(0, 0)`，核心中心偏差为 `(0, 0)`（桌面 y 为 `-0.01`）；
  - 节点坐标检查改为 `offsetLeft/offsetTop`（节点按 3D `translateZ` 分层，用投影矩形会假阳性），
    三个视口最大误差：桌面 `0.65px`、平板 `0px`、手机 `0px`（阈值 1.5px）；
  - 实际交互通过：768/390 下放大到 110% → 拖拽画布（`dragged: true`）→ 点击“重置视图”→ 缩放回到 100%，世界与核心均重新居中；
  - 修改后截图：`after/b1b6-tablet-Network.png`、`after/b1b6-phone-Network.png`。
- 复现：
  ```bash
  node tests/e2e/ui-visual-audit.mjs --out <dir> --interactions
  ```
  查看 `report.pages["tablet/Network"].networkGeometry`、`phone/Network` 以及
  `report.interactions` 中两条 `network … reset view restores center`。

### 7.3 B2 — 主按钮四态对比度

- 修复文件：`apps/web/src/tokens.css`、`apps/web/src/phase1.css`、`tests/unit/web/ui-design-system.test.ts`。
- 修改前：Overview 主按钮实测
  `default 4.91 / hover 3.77 / focus 4.91 / active 3.77`；before 审计在
  Overview、Tasks、Promotion、Publication 上共报 8 个 `primary-contrast` 失败。
- 修改后令牌：`--green-fill-hover: #0c6e5c`、`--green-fill-active: #0a5c4d`；
  Overview 实测 `default 4.91 / hover 6.00 / focus 4.91 / active 7.70`。
- 完整最终审计对 57 个页面×视口、**492** 个按钮-状态组合进行测量，
  default/hover/focus/active 的最低值均为 **4.91:1**，没有 `primary-contrast` 失败。
  按下、悬停、聚焦通过 CDP `CSS.forcePseudoState` 强制；聚焦同时覆盖 `:focus` 与 `:focus-visible`。
- 脚本与截图：`before/b2-primary-states/before-overview-*.png`、
  `after/b2-primary-states/after-overview-*.png`；
  `after/b1-b2-b6-after-report.json` 内有 `primaryStateEvidence`。
- 复现：
  ```bash
  pnpm exec vitest run tests/unit/web/ui-design-system.test.ts
  node tests/e2e/ui-visual-audit.mjs --out <dir> --interactions
  ```

### 7.4 B3 — 整页截图完整性

- 修复文件：`tests/e2e/ui-visual-audit.mjs`、`tests/e2e/ui-screenshot-check.mjs`。
- 修改前：整页截图使用 `Math.min(size.height, 12000)`；`desktop/Events` 实际 12221px、
  `tablet/Events` 实际 15137px，但旧 `docs/ui/evidence/final` 中两张 `.full.png` 均为 12000px。
  证据：`before/b3-before-page-heights.json`、`before/b3-before-image-heights.json`、
  `before/b3-desktop-events-full.png`、`before/b3-tablet-events-full.png`。
- 修改后：
  - 每页/视口固定同时输出视口图与整页图（不再依赖 `--full` 才完整）；
  - 移除 12000 上限，整页 clip 使用完整 `scrollHeight`；
  - 读取每张 PNG 的 IHDR 宽高，与页面的 `scrollWidth`/`scrollHeight` 精确比较；
  - 无 `--only` 时必须为 57 组，任何缺图/高度不符都会进入 failures 并使退出码非零。
- 最终结果：57 组、114 张页面截图全部通过；两张 Events 整页图实际高度分别为
  1440×12221（桌面）与 768×15137（平板），与页面高度一致。
  `after/b3-screenshot-check.json`：
  `groups: 57, imagesChecked: 114, errors: [], ok: true`。
- 复现：
  ```bash
  node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/final --interactions
  node tests/e2e/ui-screenshot-check.mjs --out docs/ui/evidence/final --require-57
  ```
- 最终证据目录另含 4 张主按钮状态图与 2 张 contact sheet；页面截图数为 114（57 对）。

### 7.5 B4 — 失败断言、真实交互断言与负向证明

- 修改前：旧版本 `docs/ui/evidence/round2/before/b4-before-script-exit-zero.log` 记录：
  通过临时把构建产物中的 `.page-intro h2` 改成同色低对比，审计报告在 3 个视口各记录
  `contrastFailures = 1`，但脚本 **退出码仍为 0**（`EXIT=0`），报告 `failure: null`。
  这是 Codex 指出的“只证明正常运行”的直接证据。
- 修改文件：`tests/e2e/ui-visual-audit.mjs`、
  `tests/e2e/ui-visual-audit-selftest.mjs`、`tests/e2e/ui-screenshot-check.mjs`、`package.json`。
- 修复后：
  - `addFailure()` 累计所有 `horizontal-overflow`、`page-error`、`contrast`、`overlap`、
    `clipped`、`stage-nav`、`network-geometry`、`primary-contrast`、`screenshot-size`、
    `screenshot-missing`、`screenshot-set` 与 `interaction` 失败；`finally` 中若存在失败则
    `process.exitCode = 1`，报告写入 `failures` / `assertions`；
  - 真正的交互断言：
    - 交付成果筛选：验证筛选后 `aria-selected` 为“待你决定”、所有可见卡片
      `data-state = needAction`；点击“全部”后恢复选中态、卡片标题列表和状态列表与初始完全一致；
    - 交付审批目标证据：找到 ≥2 个证据的任务，切换到目标 artifact 后，选中按钮、
      预览标题（“目标”）、预览内容三者同步变化；切回后三者完全恢复；
    - 另外覆盖网络拖拽/重置、导航侧栏、抽屉、结果深链、规划需求、运行时详情、语言切换、
      主按钮四态与浏览器错误。
  - 验证所有断言的负向测试：
    ```bash
    node tests/e2e/ui-visual-audit-selftest.mjs \
      --out docs/ui/evidence/round2/after/b4-negative-selftest
    ```
    包装脚本注入低对比文本、横向溢出、重叠文本、整页高度差 1px，并移除筛选按钮/证据按钮；
    主审计以退出码 **1** 结束，报告记录 **14** 个失败：
    `screenshot-size` ×3、`horizontal-overflow` ×3、`contrast` ×3、`overlap` ×3、
    `interaction` ×2（筛选与证据切换）；包装脚本 7 项检查全部通过并退出 0。
    证据：`after/b4-negative-selftest/report.json`、`after/b4-negative-selftest.log`。
  - 正常完整运行退出码为 0，12/12 交互通过（见 7.8）。

### 7.6 B5 — 四个未定义 CSS 变量

- 修复文件：`apps/web/src/tokens.css`、`tests/unit/web/ui-design-system.test.ts`。
- 修改前静态扫描（无 fallback 的引用）：`before/b5-before-undefined-vars.json` 仅列出：
  `--cyan-line`、`--violet-line`、`--shadow-tint`、`--edge`。
- 新增令牌：
  - `--cyan-line: rgba(95, 210, 234, 0.36)`
  - `--violet-line: rgba(176, 156, 255, 0.36)`
  - `--edge: rgba(148, 163, 184, 0.22)`
  - `--shadow-tint: rgba(2, 6, 14, 0.55)`
- 修复后静态扫描：`after/b5-after-undefined-vars.json` 为 `{}`。
  `ui-design-system.test.ts` 新增守卫：所有 CSS 中无 fallback 的 `var(--…)` 必须在 CSS
  或运行时 TSX 变量声明集合中有定义；本轮该测试连同原有 6 项共 **8 项**通过。
- 截图（受影响界面）：`before/b5-before-theater-desktop.png`、`before/b5-before-promotion-desktop.png`；
  `after/b5-after-theater-desktop.png`、`after/b5-after-promotion-desktop.png`。
  涉及 holo 环/轨道线、theater 阶段激活边框、网络边 `stroke`、节点文字阴影、
  推广状态徽标阴影。
- 复现：
  ```bash
  pnpm exec vitest run tests/unit/web/ui-design-system.test.ts
  ```

### 7.7 B6 — 当前阶段步骤可见性

- 修复文件：`apps/web/src/components/StageNav.tsx`。
- 修改前 `stageActiveVisibility` 失败：
  - 平板 5–7 阶段：`DeliveryApproval` 当前项 `643..735` 超出 rail `259..729`；`Promotion`
    `739..831`；`Publication` `835..927`；
  - 手机 5–7 阶段：`DeliveryApproval` 当前项 `396..484` 超出 rail `28..362`；`Promotion`
    `488..576`；`Publication` `580..668`；
  - 手机第 4 阶段：`before/b6-phone-stage4-workflows.png` 中第 4/7 步的激活卡片右侧被 rail 截断。
- 修复：`StageNav` 增加 `useRef` + `useEffect`，在页面切换、`ResizeObserver` 尺寸变化、
  窗口 resize 时把 `.stage-nav-item.active` 中心对齐到 `.stage-nav-list` 中心；不用滚动页面，
  只改 rail 的 `scrollLeft`（`ResizeObserver` 不存在时安全降级）。
- 修复后 `stageActiveVisibility` 全部为 true；示例（`after/final-audit-summary.json`）：
  - 手机：Workflows（4）`151..239 ⊂ 28..362`、DeliveryApproval（5）`151..239`、
    Promotion（6）`182..270`、Publication（7）`274..362`；
  - 平板：DeliveryApproval（5）`448..540 ⊂ 259..729`、Promotion（6）`541..633`、
    Publication（7）`637..729`。
- 前后截图：`before/b6-phone-stage4-workflows.png`、`before/b6-phone-stage5..7-*.png`、
  `before/b6-tablet-stage5..7-*.png`；`after/b1b6-phone-*.png`、`after/b1b6-tablet-*.png`。
- 复现：完整审计报告内查看所有阶段页的 `stageActiveVisibility` / `stageActiveVisible`
  （最终运行 0 个 `stage-nav` 失败）。

### 7.8 第二轮完整验收

执行：

```bash
node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/final --interactions
node tests/e2e/ui-screenshot-check.mjs --out docs/ui/evidence/final --require-57
```

最终结果（`docs/ui/evidence/final/report.json`）：

- 19 页 × 3 视口 = **57 组**；最终 `final/` 共 120 张 PNG，其中 114 张为页面截图
  （57 视口 + 57 整页），另有 4 张主按钮状态图与 2 张 contact sheet；完整检查
  `imagesChecked: 114`、`errors: []`、`ok: true`。
- 横向溢出 **0**、控制台/未捕获错误 **0**、文本对比度失败 **0**、文本重叠 **0**、
  非预期裁剪 **0**、stage-nav 失败 **0**、network-geometry 失败 **0**、
  primary-contrast 失败 **0**、截图高度失败 **0**；`failures: []`。
- `screenshotSummary`：`expectedGroups: 57, capturedGroups: 57, complete: true`,
  `heightLimit: null`, `missing: [], mismatches: []`。
- 12 项交互全部通过，包括：
  桌面侧栏、手机抽屉、网络 768/390 居中与重置、交付成果筛选恢复、
  结果深链、交付审批目标证据切换与恢复、规划需求编辑器、运行时详情、语言切换、
  主按钮四态取证、交互全程无浏览器错误。
- 主按钮：57 个页面×视口共测量 **492** 个按钮-状态；四态最低均为 **4.91:1**；
  Overview 取证具体值 `default 4.91 / hover 6.00 / focus 4.91 / active 7.70`。
- `Events` 整页图：桌面 `1440×12221`，平板 `768×15137`，与页面高度一致。

本轮回归测试（全部在最终代码上重新执行）：

| 检查 | 结果 |
| --- | --- |
| `pnpm --filter @maoeh/web typecheck` | 通过 |
| `pnpm test:unit` | 173 文件 / **1394** 测试通过（原 1392 + 新增 2 项令牌/变量守卫） |
| `pnpm test:integration` | 70 文件 / 272 测试通过；预览 HTTP 另 1 文件 / 2 测试通过 |
| `pnpm test:acceptance` | 10 文件 / 30 测试通过 |
| `pnpm test:simulation` | 4 文件 / 25 测试通过 |
| `pnpm --filter @maoeh/web build` | 通过（仅既有 chunk 提示） |
| `node tests/e2e/viewport-smoke.mjs` | 通过（Edge 159） |
| `node tests/e2e/ui-screenshot-check.mjs --out docs/ui/evidence/final --require-57` | 通过：57 组 / 114 张 / `errors: []` |
| `node tests/e2e/ui-visual-audit-selftest.mjs …` | 通过：主审计退出 1 并记录 14 个注入失败，包装脚本 7/7 检查通过 |
| `node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/final --interactions` | 通过：57 组、`failures: []`、12/12 交互 |
| ESLint（本轮改动 TS/MJS 文件） | 通过 |

说明：

- 工作区原有未跟踪文件/目录与 `stash@{0}` 未触碰；全仓 `pnpm lint` 仍因原有未跟踪历史目录
  产生噪声（整改前即存在），本轮只对改动文件执行 ESLint；未调用真实模型，全部为 mock/隔离验证。
- B4 的 `--fault` 注入只用于负向自测，不在正常审计或产品代码路径中启用。
- B1 的几何断言使用 `offsetLeft/offsetTop` 验证作者坐标，避免把 3D `translateZ` 透视造成的
  投影偏移误判为坐标错误；中心/核心居中则直接用世界与视口矩形比对。

### 7.9 Git 提交记录（本轮）

| 提交 | 说明 |
| --- | --- |
| `3841858` | fix(ui): center network canvas and reveal active stage step（B1、B6） |
| `dfac3e2` | fix(ui): restore primary-state contrast and graph tokens（B2、B5） |
| `523dd26` | test(ui): make visual audit fail closed and validate full pages（B3、B4 + B1/B2/B6 回归断言） |
| 本轮文档/证据提交 | docs(ui): record round-2 review fixes and evidence（见 `git log -1`） |

> 以上提交均推送到 `origin/dsh/ui-unification`；未合并 `main`（`origin/main` 仍为 `b4186b2`）。
> 本轮前三个代码提交独立可复现；最终文档与证据提交包含 `docs/ui/evidence/round2/` 及
> 更新后的 `docs/ui/evidence/final/`。
> Codex 复审入口：
> `https://github.com/cnpetershen/Multi-Agent-Organizational-Emulation-Hub/compare/main...dsh/ui-unification`。

## 9. 合并至 main 与合并后验收（2026-12-19）

> 触发：Codex 第四轮独立复核 PASS，批准将 `dsh/ui-unification` 合并至 `main`。
> 本节记录合并提交与合并后验证；本节为当前最终结论。

### 9.1 合并前检查

- `main` 与 `origin/main` 均为 `b4186b2520a275007a2cdccc1cbbefe91eddec65`。
- 目标分支 `dsh/ui-unification` 为 `4e38e90188eada2987b7beeb492698b5907673c1`（包含
  `4ea3589` 之后的第四轮网络拖拽验收稳定性修复）；本地功能分支先 fast-forward 到该目标，
  确认没有超出目标的新提交。
- `main` 是目标分支的祖先。合并前 `git merge-tree --write-tree main 4e38e90` 未报告冲突；
  目标树与合并树一致。
- 当前分支切换前跟踪文件工作区干净；`stash@{0}` 保持原样；历史未跟踪文件保留；未跟踪路径
  与目标树无碰撞；未执行 `git clean`、`reset`、`stash` 操作。

### 9.2 合并与推送

- 在 `main` 上执行 `git merge --no-ff dsh/ui-unification`，生成合并提交
  `9962d774b9f645d90272b148012720749abb8ae5`。
- 合并提交父节点：`b4186b2520a275007a2cdccc1cbbefe91eddec65`（合并前 main）与
  `4e38e90188eada2987b7beeb492698b5907673c1`（Codex 审阅的 `dsh/ui-unification`）。
- 合并结果树与 `4e38e90` 的树一致，未引入冲突解决或未经审阅的内容变更；未重写历史。
- 正常推送 `main`：`b4186b2..9962d77`，未使用 force push；合并后
  `local main == origin/main == 9962d77`。
- `dsh/ui-unification` 分支保留在 `4e38e90`，未被删除或改写。

### 9.3 合并后验证

在 `main@9962d77` 上重新执行：

| 检查 | 结果 |
| --- | --- |
| `pnpm --filter @maoeh/web typecheck` | 通过 |
| `pnpm --filter @maoeh/web build` | 通过（仅有既有 chunk 提示） |
| `node tests/e2e/ui-visual-audit.mjs --out .tmp/main-after-merge --interactions` | 通过：19 页 × 3 视口 = **57 组**，`failures: 0`、`assertions.failed: 0`，交互 **19/19** |
| `node tests/e2e/ui-screenshot-check.mjs --out .tmp/main-after-merge --require-57` | 通过：57 组 / **114 张真实解码** / `errors: []` / `duplicates: []` / `ok: true` |
| `node tests/e2e/viewport-smoke.mjs` | 通过：Edge 159，1024px 与 390px 各 11 个页面 clean，无横向溢出/控制台/React 错误 |

七阶段与三视口确认（合并后审计报告）：

- 桌面、平板、手机页面组均无失败；`screenshotSummary.complete: true`，
  `checkedGroups: 57`、`verifiedGroups: 57`，横向溢出、控制台错误、文本对比度/重叠、
  阶段条可见性、网络几何、主按钮对比度、截图高度全部无失败。
- 阶段语言切换检查 **18/18**：桌面/平板/手机 × zh/en/zhAfter 均覆盖全部七阶段
  `sandbox`、`orchestration`、`canvas`、`implementation`、`approval`、`promotion`、`release`，
  所有相位 `missing: []`。
- 交互 19/19，包含手机抽屉键盘焦点、网络拖拽/重置、语言切换与阶段导航；主按钮 57 页组
  共 492 个状态测量、四态最低 4.91:1。
- `viewport-smoke` 同时确认：1024/390 各 11 页 clean；PlanCanvas 可由侧栏与阶段条直达；
  七阶段阶段条 clean；Theater / Communications 与回放面保持正常。
- 本次合并后审计输出位于本地 `.tmp/main-after-merge`（未跟踪临时目录）；已提交的
  `docs/ui/evidence/final/` 保持 Codex 审阅分支的最终验收证据，不新增覆盖。

### 9.4 保护与最终状态

- 合并结果树与经 Codex 审阅的 `dsh/ui-unification@4e38e90` 一致；合并后仅追加本节
  文档更新，不修改业务逻辑、数据结构、模型策略或历史实验。
- `stash@{0}`、既有历史未跟踪文件和 `.tmp` 等本地产物未被清理或覆盖；未使用 force push、
  `reset --hard`、`git clean` 或历史改写。
- 合并提交：`9962d77`；本报告更新提交见 `git log -1`。最终 `main` 与 `origin/main`
  以推送后的同步提交为准。

