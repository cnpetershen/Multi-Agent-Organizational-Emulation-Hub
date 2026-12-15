# 国赛材料数字口径

本文件是当前与历史数字的**唯一口径索引**。答辩引用数字时，请同时说明提交、日期、命令或材料范围；当前基线在最前，历史数字保留原值，不覆盖、不改写历史 PDF/PPT/视频或实验记录。口径审计见 [N3 当前基线数字口径与证据同步](N3_CURRENT_BASELINE_EVIDENCE_SYNC.md)；失败—返工确定性验收见 [N4 失败—返工确定性验收](N4_FAILURE_REWORK_ACCEPTANCE.md)；最终结项审计见 [FINAL_CLOSING_ACCEPTANCE](FINAL_CLOSING_ACCEPTANCE.md)。

## 当前基线（2026-12-15，`d1b785c`，N4 后；显式 Mock）

- 基线提交：`d1b785c`（N4 后；N4 只修 `rework` 的 `assertion` 分类映射并新增确定性验收测试；未改生产 API/UI、历史实验、冻结真值、评分标准或默认策略）；N3 文档提交为 `8b5e049`；N2 为 `feda94e`
- 运行环境：Windows x64，Node `22.22.0`（`pnpm verify` 报告环境字段），pnpm `9.15.9`（本机 `pnpm --version`）
- 命令：`pnpm verify`（`node scripts/acceptance.mjs`），强制 Mock；本机日志与报告在 `.maoeh/acceptance/2026-12-15T04-52-50-965Z-44256/`（**未跟踪，仅本机证据**；`gitHead=d1b785c`、`trackedChanges=0`）
- 运行范围：本地一键验收 10 步；**当前干净克隆（`84ca107`）已用 `pnpm install --frozen-lockfile` + `pnpm verify` 复核 10/10、`viewport-smoke` 通过**；仍**不包含**真实模型调用、浏览器执行器、G1.3 隔离执行器、空缓存/跨平台/自动安装 11 步复验或历史实验重跑

| 当前基线检查 | 可引用结果 | 原始证据 |
| --- | --- | --- |
| 一键验收 | **10 步全部通过**（0 failed / 0 skipped；`status=passed`） | `.maoeh/acceptance/2026-12-15T04-52-50-965Z-44256/report.json`（本机，未跟踪） |
| 环境预检 / typecheck / 已跟踪源码 lint / build / 隔离启动冒烟 | 通过 | 同上报告及 `01`、`02`、`03`、`09`、`10-*.log` |
| 架构守卫 / dependency-cruiser | **11 文件 / 62 测试**通过 | `04-architecture.log` |
| 单元测试 | **172 文件 / 1386 测试**通过（N4 新增 2 项：断言分类映射、审批后创建失败） | `05-unit.log` |
| 集成测试 | **70 文件 / 272 测试**通过；预览 HTTP 单列 **1 文件 / 2 测试**通过 | `06-integration.log` |
| Acceptance runtime | **10 文件 / 30 测试**通过（N4 新增 `failure-rework` 5 项） | `07-acceptance.log` |
| Simulation | **4 文件 / 25 测试**通过 | `08-simulation.log` |
| N4 失败—返工确定性验收 | **PASS（确定性/Mock 范围）**；新增 `assertion` 分类修复 + 真实 TaskService 返工任务/审批/越权/重复/重启测试；**不是真实浏览器执行器验收** | [N4 报告](N4_FAILURE_REWORK_ACCEPTANCE.md) |
| 当前干净克隆（2026-12-15） | 从 GitHub `main` 克隆 `84ca107`（代码/测试同 `d1b785c`）；`pnpm install --frozen-lockfile` 复用本机缓存 219 包；`pnpm verify` **10/10**；`viewport-smoke` 通过；`git status` 干净 | 干净克隆内 `.maoeh/acceptance/2026-12-15T05-04-10-234Z-39444/report.json`（本机临时克隆；未跟踪） |
| 全量 `pnpm test` | **未在 `d1b785c` 重跑，无当前全量总数**；历史 `262/1733`（2026-12-14，`83a67fe`）等不得当作当前数字，也不要把分项数简单相加 | 见下方历史表；当前基线只报告各命令分项 |

当前基线边界：

- **七阶段主线（Mock/确定性）**：[N1 验收](N1_SEVEN_STAGE_ACCEPTANCE.md) 在基线 `6813083`（结果提交 `765c864`）记录 **7/7 PASS**；当前 `pnpm verify` 的集成测试包含其扩展后的 `tests/integration/observability-events.test.ts`。这不是 live 模型验收。
- **浏览器 smoke（独立于 `pnpm verify`）**：[N2 验收](N2_SEVEN_STAGE_NAVIGATION.md) 在 `feda94e` 使用 Edge `Edg/159.0.4402.55`、显式 Mock，检查 11 个核心页面 × 1024/390、PlanCanvas 侧栏直达、七阶段阶段条跳转、Theater 第 5 阶段名称和 Communications，未发现 console/React 错误或页面级横向溢出。N3/N4 未重跑浏览器 smoke；**最终结项审计（2026-12-15）已在 workspace 与 `84ca107` 干净克隆重跑 `viewport-smoke`，并在 workspace 运行 `console-loop`**（Chrome 134）；均无 console/React 错误。详见 [最终结项报告](FINAL_CLOSING_ACCEPTANCE.md)。N2/N4 均不验证真实浏览器执行器。
- **真实模型 / 历史实验**：N3/N4 不调用真实模型、不产生 API 费用、不重跑历史实验；[M3 七阶段 live 验收](M3_END_TO_END_ACCEPTANCE.md) 仍是 **2026-11-15 的历史记录**，不是当前 HEAD 复测。
- **失败—返工（G1.1/G1.4）**：N4 确定性验收通过（QA 失败判定、审批阻断、G1.3a→G1.4 桥接、真实 TaskService 返工任务、人工审批、独立 verify、重试上限、越权/异常/重复/重启）；但 **G1.4 未接入生产 HTTP/UI，G1.1/G1.4 仍为 PARTIAL**，真实浏览器失败→返工→复验依赖 G1.3。详见 [N4 报告](N4_FAILURE_REWORK_ACCEPTANCE.md)。
- **G1.3 / G2.1**：G1.3 隔离验收执行器保持 **BLOCKED**；G2.1 保持 **PAUSED**，不启用候选、不重跑盲测。详见 [N3 报告](N3_CURRENT_BASELINE_EVIDENCE_SYNC.md)、[N4 报告](N4_FAILURE_REWORK_ACCEPTANCE.md) 和 [G1–G6 计划](G1_G6_NEXT_PHASE_PLAN.md)。

## 历史验收（保留原数字）

| 指标 | 可引用的数字和范围 | 仓库依据 |
| --- | --- | --- |
| 2026-11-14 全量测试 | 173 个文件、1254 项，第二轮全部通过。首轮 1253 项通过、1 项预览启动超时 | [历史验收 §2.2](FINAL_STATUS.md) |
| 2026-11-15 M3.9 补验 | 220 个文件、1481 项全量测试通过。架构守卫 11 个文件、62 项 | [M3 验收 §6](M3_END_TO_END_ACCEPTANCE.md#6-真实业务与自动化边界) |
| 2026-12-14 干净克隆 | `2b1d2c6` 的类型检查及依赖构建 53 项、单元测试 149 文件 / 1263 项、最小启动检查 1 项 | [干净克隆记录](G0_REPRODUCTION_LOG.md) |
| 2026-12-14 集成及架构测试 | **待核实**：原记录称“`2b1d2c6` 源码上应用 `d9f5ac0` 的测试调度后，集成连续三次各通过 232 项，架构守卫通过 62 项”。仓库内未找到对应的原始运行日志或报告；[干净克隆记录](G0_REPRODUCTION_LOG.md) 明确写明“全量集成测试尚未复验”。**在补齐原始日志前，不作为答辩或当前数字。** | 无原始日志；与干净克隆记录的范围不一致 |
| 2026-12-14 G6.1 全量测试 | `83a67fe` 的 `pnpm test`：262 文件 / 1733 测试通过，预览测试另 1 文件 / 2 测试通过 | [G6.1 记录](G6.1_ACCEPTANCE_REPORT.md) |
| 2026-12-15 N2/N3 基线 | `feda94e`（N3 文档 `8b5e049`）：`pnpm verify` 10 步；architecture 11/62、unit 172/1384、integration 70/272 + preview 1/2、acceptance 9/25、simulation 4/25；N3 只改文档 | [N3 报告](N3_CURRENT_BASELINE_EVIDENCE_SYNC.md) |
| 2026-12-14 测试快照 | G2.1 相关报告中的 `pnpm verify` / `pnpm test` 分项（如 169/1369、170/1376、170/1378、171/1379）均为各自日期、各自提交的历史快照，不是当前基线 | [G2.1 报告](G2.1_INDEPENDENT_REVIEW_AUDIT.md) · [N1](N1_SEVEN_STAGE_ACCEPTANCE.md) · [N2](N2_SEVEN_STAGE_NAVIGATION.md) |
| 工作区规模 | 历史材料写为 30 个领域包、4 个应用。当前 `packages/` 有 29 个含清单的目录，`apps/` 有 4 个，加根项目共 34 个工作区项目 | [工作区配置](../../pnpm-workspace.yaml) · [干净克隆记录](G0_REPRODUCTION_LOG.md) |
| 员工与事件 | PPT 记录演示公司的 9 名员工和事件账本序号 159,471；现场运行时以当前公司页面为准 | [项目汇报，第 2 页](MAOEH-项目汇报.pptx) |
| 页面/导航数量 | 当前 `apps/web/src/pages/` 有 **19 个页面组件**；`control.ts` 的 `Page` 键 **17 个**，`NAV_GROUPS` 导航 **17 项**（N2 后包含 `PlanCanvas`）；另有 Foundry 建司门禁与 Results 交付深链。历史“16 导航页 / 19 页面”是 N2 前口径，引用时须注明 | [control.ts](../../apps/web/src/control.ts) · [App.tsx](../../apps/web/src/App.tsx) · [pages/](../../apps/web/src/pages/) |
| M3 七阶段（历史 live） | 最初有条件通过；M3.9 补齐两阶段的 Theater 事件后通过。发布渠道是本地页面与清单。**2026-11-15 历史 live 记录；当前基线 Mock/确定性验收见 N1** | [公开证据索引](../prompt-history/README.md) · [总验收](M3_END_TO_END_ACCEPTANCE.md) |
| 视频/PPT 事件与周期 | PPT 序号 159,471，视频标示 182,121 条，图内另有变化的事件编号；不同画面快照，不可据此推算增长量。两份材料均展示 9 名员工。ASS 的“238 个认知周期”未取得对应原始账本，仅作历史解说，**不能用作复验结论（待核实）** | 见下节“成片和字幕核对” |

仓库的技术文档 HTML/PDF 采用 2026-11-14 的测试数据，封面均列出 173 个文件与 1254 项。项目汇报第 1、2、17 页也采用 1254 项。README 的 1481 项是次日 M3.9 补验。**当前基线（`d1b785c`）只报告 §当前基线 中的 `pnpm verify` 分项，不报告全量 `pnpm test` 总数。** 历史文档、PDF/PPT/视频保留原有数字，引用时随附本表。

## 实验数字与证据边界（G2.1 / G4.2）

关键实验结论可追溯到仓库内脱敏 `runs.json`、评分脚本输出或 `report.json`；完整模型回复正文按原协议只在本机加密归档，**不在 `main`**，因此“判分/用量可复算”不等于“原始正文已入库”。N3 只做离线复算，未重跑实验、未调用模型。

| 实验 | 可引用结论（历史实验） | 原始证据与复核 | 边界 |
| --- | --- | --- | --- |
| G2.1 三轮冻结盲测 | 0/6 通过；有效质询 1/6、有效答辩 1/6、联合有效 0/6；18 次调用，输入 6304 / 输出 1015 Token，估算 `$0.0031092` | `candidate-audit/correction/blind-next/run-0{1,2,3}/` 的 `runs.json`、`budget.json`、`verification.json`、`independent.json`；N3 从这些文件重算一致 | 三轮均 `rejected`；G2.1 **PAUSED**；不重跑、不启用候选。`G2.1_MECHANISM_AUDIT` 中 12 条响应的字段/终位细分依赖本机原始正文，仓库只有摘要；该细分为报告级统计 |
| 决策与协作效率 | 旧 MAOEH 23/36 → 新 36/36；旧/新 MAOEH 总 Token 38,508 → 30,757；与普通多员工相比仍多约 114.5% Token | [decision-efficiency/README](decision-efficiency/README.md) · `before/`、`after/`；`node scripts/score-transfer.mjs …` 重算一致 | 两版本先后运行，受服务商负载/随机性影响；是本历史实验结论，不是当前产品能力的 live 证明 |
| 独立评审成本 | 历史永久题 + 上轮新题 24 场 MAOEH：评审 22,393 / 全流程 64,375 Token；全新业务对照 30,475 → 30,454 Token | [review-cost/README](review-cost/README.md) · `review-usage.mjs`、`score-review-cost.mjs`、`score-generalization.mjs` 重算一致 | 原始正文在本机加密归档，不在 `main`；不据此宣称加速或普遍质量等价 |
| 新业务场景泛化 | 单员工 35/36、普通多员工 36/36、MAOEH 33/36；MAOEH 总 Token 40,724 | [generalization/README](generalization/README.md) · `runs.json`；`score-generalization.mjs` 重算一致 | 四个合成场景、36 次运行；小样本，不能外推；不是当前基线 live 验证 |
| 决策边界 / 候选筛选 | 选定候选前轮 36/36、永久题 36/36；候选筛选两轮均未达到盲测准入 | [decision-boundaries/README](decision-boundaries/README.md) · [candidate-audit/README](candidate-audit/README.md) · `screen-candidate.mjs` 重算一致 | 默认策略 `359a7a4` 未改；候选未启用、不重跑。`candidate-audit` 的“比旧版两组合计少 7958（12.49%）”按协议上限 31,381 + 32,357 = 63,738 比较，不是与当轮另一组实验直接相减 |
| 三组组织决策 | 单员工 9/9、普通多员工 9/9、MAOEH 7/9；MAOEH 14 次调用 | [decision-study/README](decision-study/README.md) · `report.json`、`runs.json` | 每题每组一次，3 个判断共享上下文，不能当作 9 次独立试验；原始正文在本机 |

G4.2 的结论是“候选没有可辩护的整体质量/成本优势”，不因上述历史数字重开 G2.1；G4.1 的费用为估算，不是供应商账单。N3/N4 不新增真实调用。

## 历史材料与文档边界

- **历史材料保留原数字**：`FINAL_STATUS`（2026-11-14，173/1254）、`TEACHER_BRIEFING`（2026-11-15，材料基准 2026-11-14，7 名员工/1254）、`PROVINCIAL_FIRST_PLAN`（2026-11-14 基线）、`G6.1`（2026-12-14，`83a67fe`，262/1733）、`G1.3a`（164/1346）、`G2.2`（163/1340）、`G2.1` 各轮（如 170/1376、170/1378、171/1379）等，均是各自日期和提交的快照；不得用它们描述当前 `d1b785c`。
- **当前口径以本文件“当前基线”、[N3 报告](N3_CURRENT_BASELINE_EVIDENCE_SYNC.md) 与 [N4 报告](N4_FAILURE_REWORK_ACCEPTANCE.md) 为准**；N3 的 `feda94e` 基线保留在历史表。
- **未跟踪本地材料**：`.workbuddy/`、`.tmp/`、`deliverables/`、`docs/competition/G0_*`、`docs/competition/UI_AUDIT.md`、`docs/competition/MAOEH-汇报视频脚本-v4.md` 等不在 `main`，不作为公开证据引用；其中旧口径（如“16 个导航页”）已过期，N3/N4 不修改、不提交。公开的截图证据见 [证据索引](../prompt-history/README.md)。
- **待核实清单**：① 2026-12-14 集成“232 项 × 三次”无原始日志；② ASS 的 238 个认知周期无原始账本；③ 历史 live 运行的浏览器/模型原始日志、`.maoeh` 证据未入库（仅本机），仓库内报告可核对结论但不能重放；④ 当前 `d1b785c`/`84ca107` 未重跑全量 `pnpm test`、真实模型、空缓存/跨平台安装或浏览器执行器；当前干净克隆（`84ca107`）已验证 `pnpm install --frozen-lockfile` + `pnpm verify` + `viewport-smoke`，`G6.1` 仍 PARTIAL。

## 成片和字幕核对（2026-12-14）

公开附件取自本地 1080p v4 的 477 秒版本。该版本与 ASS 的结束时间 07:56.80 和章节切换吻合。原片 SHA-256 为 `41f51df665ace50498cd75d8d7b734d477cb440bf538cd89d520a1911dab8476`。公开副本遮挡 05:38–07:14 左侧栏，重新编码画面，保留音轨与时长。核验范围为音视频全程解码、每五秒画面抽样、关键帧和全部 44 条外部字幕时间范围。独立 ASS 在 00:32.59–04:47 没有对白条目，演示中段已有画内字幕。未逐字核对全部音轨。

| 位置 | 材料中的数字 | 引用限制 |
| --- | --- | --- |
| PDF 第 1、7、15、21 页与 PPT 第 1、2、17 页 | 1254 项测试 | 11 月 14 日历史全量结果 |
| 视频 05:30 | 1481 项测试、29 个领域包和 4 个应用 | 测试数与 M3.9 报告一致。历史文档和 PPT 的 30 个领域包与当前清单计数不符，答辩按当前 29 个引用 |
| PPT 第 2、15 页与视频 05:30 | PPT 序号 159,471，视频标示 182,121 条，图内另有变化的事件编号 | 不同画面快照，不可据此推算增长量。两份材料均展示 9 名员工 |
| ASS 00:26.50、05:31.91 | 9 名员工、约 18 万条事件、238 个认知周期 | 前两项与视频量级一致。238 未取得对应原始账本，仅作历史解说，不能用作复验结论（待核实） |
| ASS 07:14 与成片结尾 | 两次独立运行、6/6 | 历史协作判定，与三组对照实验无关 |

历史 PDF、PPT 和录屏保留原有数字。引用附件时请随附本表。视频里的模型操作与交付展示不构成本版本的安全隔离验收。
