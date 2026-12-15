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
