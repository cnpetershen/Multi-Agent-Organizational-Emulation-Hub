# MAOEH · UI 一致性诊断与收敛方案

> 背景：指导老师反馈「系统 UI 不太统一」。本文用可复现的度量定位不统一的具体位置，给出三层收敛方案与一周排期。
> 对应评分表：**用户体验与产品精细度 15%**（界面美观优雅、交互流畅）。

---

## 1. 症状：先看数字

度量脚本：扫描 `apps/web/src/**/*.css`（25 个文件 / 8,741 行）。

| 指标 | 现状 | 健康阈值 | 说明 |
| --- | --- | --- | --- |
| CSS 文件数 | **25** | ≤ 11 | 23 个由 `App.tsx` 一次性全局引入，无作用域 |
| 字面量颜色出现次数 | **956** | ≤ 60 | 只允许 `tokens.css` 内出现 |
| 不同色值 | **423** | ≤ 40 | 同一功能出现 8 种"灰" |
| 字号声明 / 去重 | 619 / **33** | 7 | 含 7 / 7.5 / 8 / 8.5 / 9 / 9.5 / 10.5 / 11.5 / 12.5 / 13.5 / 14.5 px |
| 字重去重 | **10 种** | 3 | 400/500/**550**/600/**650**/**680**/700/**750**/800/**850** |
| 圆角去重 | **22** | 3 | 5/6/8/10/12/14/999px… |
| 阴影去重 | **59** | 3 | |
| 响应式断点去重 | **13**（47 处） | 3 | 出现 `max-width:700px` ×23 与 **`701px`** ×1，701px 处会漏样式 |
| 语义 token | 24 个 | 40–60 | 现有 token 只覆盖颜色，无字号/间距/圆角/阴影 |
| token 采用率 | 982 次 `var()` | — | 但分布极不均（见下表） |

### token 采用率：两极分化

| 文件 | 裸 hex | `var()` | 判定 |
| --- | --- | --- | --- |
| `canvas.css` | 43 | **155** | ✅ 已 token 化 |
| `network.css` | 69 | 120 | ✅ 基本 token 化 |
| `promotion.css` | 38 | 71 | ✅ |
| `results.css` | 11 | 80 | ✅ |
| `plan-canvas.css` | **153** | **1** | ❌ 自建一套 |
| `console.css` | **102** | **1** | ❌ 自建一套（仅 64 行） |
| `delivery-approval.css` | **86** | **0** | ❌ 自建一套 |
| `planning.css` | 80 | 22 | ⚠️ 半 token 化 |
| `roles.css` | 58 | 12 | ⚠️ |

### 明暗：三块深色"孤岛"

按背景色亮度中位数（0=黑，1=白）：

- **深色**：`canvas.css` 0.06 · `plan-canvas.css` 0.11 · `network.css` 部分 0.04–0.45
- **浅色**：`delivery-approval.css` 0.98 · `document.css` 0.98 · `phase2/4/6` 0.97–0.98 · `planning.css` 0.98
- `console.css` 混合（0.08–1.00）

→ 用户从"交付审批（白底）"点进"调整画布（黑底）"再点"协同网络（深底+3D）"，是三次视觉断层。

### 页面结构：共用组件只覆盖 14/19 页

统计每个页面使用共用原语 vs 自建结构的次数：

| 页面 | `PageIntro` | `<Panel` | 裸 `<h1-3>` | 自建 `*-head/hero/title` 类 | 判定 |
| --- | --- | --- | --- | --- | --- |
| Results | 2 | 10 | 0 | 8 | ⚠️ 混用 |
| Overview / Agents / Approvals / Workflows / Tasks / Promotion / Publication / DeliveryApprovals / Deliverables | 2 | 1–8 | 0–2 | 0–2 | ✅ |
| Planning / Runtime / Communications / Events | 0–2 | 1–6 | 0–1 | 0–3 | ⚠️ 部分 |
| **Theater** | 2 | **0** | 4 | **13** | ❌ 自建 |
| **WorkflowCanvas** | 2 | **0** | 3 | **11** | ❌ 自建 |
| **PlanCanvas** | **0** | **0** | **7** | **6** | ❌ 自建 |
| **Network** | 2 | **0** | **7** | **5** | ❌ 自建 |
| **Foundry** | **0** | **0** | **5** | **3** | ❌ 自建 |

裸 `<h1-3>` 全仓 33 处，`PageIntro` 26 处 —— 标题层级有两套写法并存。

### 文案层：反而是统一的（保留）

- `zh-CN.json` / `en-US.json` 各 **1,700 条**，键完全对齐
- tsx 内硬编码中文仅 **6 处**（`Network` 2、`PlanCanvas`/`Planning`/`Theater`/`LanguageSwitch` 各 1）
- 这块不用动，是加分项。

---

## 2. 根因：三条，都不是"审美问题"

1. **深色是"另起一套"，不是"一个主题"**
   三个深色页各自写死颜色（`plan-canvas.css` 153 个 hex / 1 个 var），没有 `[data-theme]` 概念。所以任何跨页的一致性约定都无法生效。
2. **token 只做了颜色，且没被强制执行**
   24 个语义色 token 覆盖不了 423 个实际色值；字号、间距、圆角、阴影、断点全凭当页手写。没有 lint 拦，退化是必然的。
3. **共用原语存在但没被要求使用**
   `components.tsx` 已有 `PageIntro / Panel / Table / StatusPill / Empty / Field / FeedbackBanner` 12 个原语，14 页在用；但 5 个"炫技页"（评委最可能点开的协同网络、协作剧场、调整画布、改派画布、建司）全部自建，且各自发明了标题与卡片。

---

## 3. 方案：三层收敛 + 一条守卫

**原则：只做"收敛"，不重做视觉。** 国赛前改版风险 > 收益；目标是让 5 个孤岛看起来和另外 14 页是同一个产品。

### L1 · Token 契约（`tokens.css`，唯一允许写字面量的文件）

```css
:root {
  /* ① 原始色板：6 族 × 5 阶 */
  --gray-50:#f7f9fb;  --gray-100:#eef2f6; --gray-300:#cbd5e1; --gray-500:#74808c; --gray-700:#334155;
  --brand-50:#eaf7ef; --brand-100:#d7efe2; --brand-300:#8fd0ae; --brand-500:#2c8b5b; --brand-700:#1d6440;
  /* ② 语义层：页面只许用这一层 */
  --color-bg:var(--gray-50);        --color-surface:#fff;
  --color-border:var(--gray-100);   --color-border-strong:var(--gray-300);
  --color-text:var(--gray-700);     --color-text-muted:var(--gray-500);
  --color-success:var(--brand-500); --color-warning:#b9821f;
  --color-danger:#a43b3b;           --color-info:#2563a8;
  /* ③ 字号 7 级 / 字重 3 级 */
  --text-xs:11px; --text-sm:12px; --text-base:13px; --text-md:14px;
  --text-lg:16px; --text-xl:20px; --text-2xl:26px;
  --weight-regular:400; --weight-medium:550; --weight-strong:700;
  /* ④ 间距 4 的倍数 / 圆角 3 级 / 阴影 3 级 */
  --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px; --space-6:24px; --space-8:32px;
  --radius-sm:6px; --radius-md:10px; --radius-full:999px;
  --shadow-1:0 1px 2px rgba(16,24,40,.06);
  --shadow-2:0 8px 24px rgba(16,24,40,.10);
  --shadow-3:0 24px 64px rgba(8,13,18,.28);
}

/* 深色不是新选择器，只是重绑同一批键名 */
[data-theme='dark'] {
  --color-bg:#0a1118;        --color-surface:#111a22;
  --color-border:#1f2a35;    --color-border-strong:#2b3a47;
  --color-text:#e6edf3;      --color-text-muted:#8b98a5;
  --color-success:#3fae74;   --color-danger:#e07b7b;
}
```

- 断点归一为**现有三档**（改动最小、视觉回归风险最低）：`700px / 900px / 1180px`，删掉 520/640/680/701/760/800/820/980/1080/1100。
- 迁移映射可用脚本生成：先统计 top 20 高频色 → 语义色（覆盖 956 处里的约 250 处），长尾 173 个色值人工判定"是变体还是错误"。

### L2 · 原语补齐（`components/`）

现有 12 个原语够用，缺 4 个：

| 新原语 | 替代掉什么 |
| --- | --- |
| `PageShell`（标题 + 说明 + 操作区 + 面包屑） | 33 处裸 `<h1-3>` + 26 处 `PageIntro` 各写各的 |
| `Button`（primary / secondary / ghost / danger × sm / md） | 现在只有 `.primary` + 元素选择器，危险操作无统一观感 |
| `Toolbar`（筛选/搜索/视图切换的固定排布） | 每页各自拼 `*-filters` |
| `Toast`（统一反馈） | 现在 `FeedbackBanner` / 内联报错 / `LoadError` 三套并存 |

同时把 `theme.css` 拆成两半：`:root` token 部分 → `tokens.css`；`.shell` 布局部分 → `layout.css`。**token 与布局混在一个文件里，是现在无法统一的技术原因之一。**

### L3 · 迁移批次（按评委点击热度排序）

| 批次 | 范围 | 具体动作 | 工时 |
| --- | --- | --- | --- |
| **B0** | `tokens.css` + 拆 `theme.css` + 断点归一 + stylelint | 只改数值不改结构 | 0.5 d |
| **B1** | `PageShell` / `Button` / `Toolbar` / `Toast` | 替换 33 处裸标题 + 26 处 `PageIntro` | 1 d |
| **B2** | **5 个孤岛**：PlanCanvas（153 hex）→ Theater（13 自建类）→ Network（69 hex + 3D）→ WorkflowCanvas（11 自建类）→ Foundry（5 裸标题） | 每页：换 PageShell + 卡片/按钮/状态色走 token + 深色改 `data-theme` | 2–3 d |
| **B3** | 收编 `console.css`（102 hex）、`delivery-approval.css`（86 hex）、`planning.css`、`roles.css` | 同上 | 1 d |
| **B4** | 视觉基线：用 `scripts/capture-network.mjs` 扩成 6 页截图基线 + `docs/ui/DESIGN-SYSTEM.md` | 防止再退化 | 0.5 d |

合计 **5–6 人日**。

### 守卫（这是"不再退化"的关键）

```js
// .stylelintrc.cjs
module.exports = {
  rules: {
    'color-no-hex': true,                  // 裸 hex 一律报错
    'declaration-property-value-disallowed-list': {
      'font-size': ['/^\\d+(\\.\\d+)?px$/'], // 必须用 var(--text-*)
    },
  },
  ignoreFiles: ['src/styles/tokens.css'],
};
```

`pnpm lint` 已在 CI 里跑（`typecheck → lint → architecture → unit → integration`），加一条 CSS 规则即可零成本拦住回归。

---

## 4. 验收：可截图对比的 6 条

| 指标 | 现在 | 目标 |
| --- | --- | --- |
| 字面量颜色 | 956 | **≤ 60**（仅 tokens.css） |
| 不同色值 | 423 | **≤ 40** |
| 字号 / 字重 | 33 / 10 | **7 / 3** |
| 圆角 / 阴影 | 22 / 59 | **3 / 3** |
| 断点 | 13 | **3**（700 / 900 / 1180） |
| 走 `PageShell` 的页面 | 13/19 | **19/19** |
| 深色实现方式 | 3 个 CSS 文件写死 | **`[data-theme='dark']` 一处重绑** |

配套人工验收：把 20 页各截一张 1280×800，拼成 contact sheet；同一行的页面如果出现两种底色、两种标题字号、两种按钮高度，即为未通过。

---

## 5. 如果只有 2 天（退路方案）

按性价比取前 60% 的收益：

1. `tokens.css` + 断点归一 + stylelint（0.5 d）
2. `PageShell` 一个原语，把 5 个孤岛的标题/面包屑/操作区统一（0.5 d）
3. 5 个孤岛**只改三件套**：标题层级、按钮、卡片圆角与阴影（1 d）
   —— 深色页保留深色，但把颜色换成 `var(--color-*)`，接受"深色模块"的产品解释（如"画布/剧场为沉浸模式"）
4. 截图基线（0.5 d）

这样 423 色 → 约 60 色、13 断点 → 3、5 个孤岛与其余 14 页同一套标题与控件，"看起来不是一个产品"的问题基本消除。

---

## 6. 不建议做的事

- **不要重做视觉风格**：国赛 2 周内换设计语言，回归测试成本远高于得分收益。
- **不要引入 UI 框架**（Ant Design / MUI）：会与现有 8,700 行手写 CSS 激烈冲突，且破坏"零依赖"的既有卖点（`package.json` 里 web 端只有 react/react-dom）。
- **不要为了统一而把深色页刷成白色**：协同网络 / 协作剧场 / 画布本来就是"沉浸模式"，代价是功能感。正确做法是**让深色有规矩**（同一套 token、同一个入口开关），而不是取消深色。
