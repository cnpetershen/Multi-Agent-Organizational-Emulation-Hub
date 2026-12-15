# N3 当前基线数字口径与证据同步

- 日期：2026-12-15（Asia/Shanghai）
- 基线：`main` @ `feda94e`（N2 后；N3 仅修改文档与证据索引）
- 性质：只读审计 + 文档修正；**不修改业务代码、测试代码、历史实验、冻结真值、评分标准、默认策略 `359a7a4`、运行数据或历史 PDF/PPT/视频**
- 运行边界：**无真实模型调用、无 API 费用、无历史实验重跑、无浏览器 E2E 重跑**
- 结论：**N3 文档同步完成（PASS）**。当前基线口径、测试数量、G1–G6 状态、实验数字和历史材料边界已对齐；无法从仓库原始证据核实的两项（2026-12-14 集成 232×3、ASS 238 个认知周期）保留为**待核实**，不用于答辩或当前结论
- 当前数字唯一索引：[NATIONAL_FINAL_METRICS](NATIONAL_FINAL_METRICS.md) 的“当前基线”与“历史验收”两节；本报告记录审计依据、修正内容和未决问题

## 1. 审计范围与结论摘要

### 1.1 审计对象

只读核对当前 `main` @ `feda94e` 上的跟踪文档与证据：

- 项目入口：[README](../../README.md)；
- 数字口径：[NATIONAL_FINAL_METRICS](NATIONAL_FINAL_METRICS.md)；
- 阶段状态：[G1–G6 计划](G1_G6_NEXT_PHASE_PLAN.md)、[FINAL_STATUS](FINAL_STATUS.md)、[G6.1 记录](G6.1_ACCEPTANCE_REPORT.md)、[G1.3a 契约](G1.3a_ACCEPTANCE_CONTRACT.md)、[G2.2 验收](G2.2_DYNAMIC_REPLANNING_ACCEPTANCE.md)、[G3.1 评估](G3.1_CAMPUS_CASE_ASSESSMENT.md)、[G2.1 机制审计](G2.1_MECHANISM_AUDIT_RUNS_01_03.md)；
- 当前主线证据：[N1](N1_SEVEN_STAGE_ACCEPTANCE.md)、[N2](N2_SEVEN_STAGE_NAVIGATION.md)；
- 实验报告：[G2.1 各轮报告](G2.1_V3_BLIND_TEST_REPORT.md)、[candidate-audit](candidate-audit/README.md)、[decision-efficiency](decision-efficiency/README.md)、[review-cost](review-cost/README.md)、[generalization](generalization/README.md)、[decision-boundaries](decision-boundaries/README.md)、[decision-study](decision-study/README.md)；
- 证据索引：[prompt-history/README](../prompt-history/README.md)；
- 历史材料：`MAOEH-技术文档.html`、`MAOEH-项目汇报.pptx`、`MAOEH-核心演示.html`（只核对其中的数字，不改写）。

辅助核对（只读，不提交）：`apps/web/src/control.ts`、`App.tsx`、`pages/` 目录、`package.json`、`scripts/score-*.mjs` 等；PPT 文本用 python-pptx 只读抽取。

### 1.2 结论摘要

| 审计项 | 结论 |
| --- | --- |
| 当前测试数量 | `feda94e` 的 `pnpm verify` 10/10；architecture 11/62、unit 172/1384、integration 70/272 + preview 1/2、acceptance 9/25、simulation 4/25；**无当前全量 `pnpm test` 总数** |
| 阶段状态 | N1/N2/N3 完成；G6.3 → PASS（口径同步）；G6.1 仍 PARTIAL；G1.3 BLOCKED；G2.1 PAUSED；G3 暂缓；N4 未启动 |
| 实验指标 | G2.1 三轮 0/6/18 次调用/6304+1015 Token/$0.0031092 已由跟踪 JSON 重算；G4.2 关键分数与 Token 由跟踪 `runs.json`/评分脚本重算一致；原始正文不在 `main` |
| 历史数字 | 2026-11-14 的 1254、2026-11-15 的 1481、2026-12-14 的 262 文件 / 1733 测试等均为历史快照，保留原值并加时点/范围；不当作当前数字 |
| 无依据/冲突数据 | **232×3 集成**、**238 个认知周期**保留待核实；`FINAL_STATUS` 等历史状态文档加历史提示；`G1–G6` 计划加执行状态更新 |
| 未跟踪本地材料 | `.workbuddy/`、`.tmp/`、`deliverables/`、`docs/competition/G0_*`、`UI_AUDIT.md`、`MAOEH-汇报视频脚本-v4.md` 等不在 `main`，不作为公开证据；旧“16 导航页”等口径已过期，未修改、未提交 |

## 2. 证据分级：先分清运行性质

N3 对所有数字按以下层级区分，禁止混写：

| 层级 | 含义 | 典型证据 | N3 是否重跑 |
| --- | --- | --- | --- |
| 真实模型（live） | 调用付费/外部模型；历史记录 | M3 七阶段 2026-11-15 live；G2.1 三轮、G4.2 对照实验（2026-12-14） | **否**（不调用、不付费、不重跑） |
| Mock/确定性 | 显式 Mock 或确定性模型；当前可复现 | `pnpm verify`、N1 七阶段 Mock 验收、`observability-events.test.ts` | `pnpm verify` 正常执行本地测试；未重跑历史实验 |
| 浏览器 smoke | 真实浏览器/CDP 检查 UI；非业务 live | N2 的 `viewport-smoke.mjs`（Edge，Mock API） | **否**（引用 N2 在 `feda94e` 的既有结果；N3 未改 UI） |
| 文档/证据核对 | 只读核对 + 离线评分脚本 | N3；`score-transfer`、`review-usage`、`score-generalization`、`score-review-cost`、`screen-candidate` | 只离线复算现有 JSON，不生成新模型数据 |

关键边界：

- `pnpm verify` 强制 Mock、不运行浏览器 E2E、不运行真实模型或 G1.3 执行器；它也不等于一次 live 七阶段业务验收。
- N1 是当前基线七阶段 **Mock/确定性** 验收，不是 live；M3 的 7/7 是 2026-11-15 历史 live。
- 浏览器 smoke 是 N2 的独立运行，不是 `pnpm verify` 的步骤；N3 只同步文档，不改 UI，因此没有重跑。
- 历史实验（G2.1、G4.2 等）只读跟踪的脱敏记录并离线复算；没有新的模型调用，没有重跑历史实验。

## 3. 当前基线（唯一口径）

唯一当前基线表在 [NATIONAL_FINAL_METRICS](NATIONAL_FINAL_METRICS.md) 的“当前基线”一节；本报告不另建第二张“当前数字”表。此处只记录 N3 的核对过程：

- 基线：`feda94e`；N3 只改文档，业务/测试代码不变。
- 当前运行：`pnpm verify`（`node scripts/acceptance.mjs`），显式 Mock；Windows x64、Node `22.22.0`、pnpm `9.15.9`。
- 干净基线运行：`2026-12-15T04:02:30.861Z`–`04:06:42.452Z`；报告 `.maoeh/acceptance/2026-12-15T04-02-30-855Z-42728/report.json`（本机未跟踪）；`gitHead=feda94e`、`trackedChanges=0`、`status=passed`、`modelPolicy.mode=mock`、`liveCalls=not_run`。
- 文档修改后的最终复跑：`2026-12-15T04:11:49.892Z`–`04:14:48.279Z`；报告 `.maoeh/acceptance/2026-12-15T04-11-49-889Z-24752/report.json`（本机未跟踪）；`gitHead=feda94e`、`trackedChanges=7`（仅 N3 文档）、`status=passed`、`modelPolicy.mode=mock`、`liveCalls=not_run`。
- 当前基线结果：architecture 11/62、unit 172/1384、integration 70/272 + preview 1/2、acceptance 9/25、simulation 4/25；typecheck、lint、build、startup 通过。
- 未覆盖：真实模型、浏览器 E2E、G1.3 执行器、跨平台/空缓存/干净克隆、全量 `pnpm test`、历史实验重跑。

## 4. 测试数量核对与待核实项

### 4.1 当前可引用分项（2026-12-15，`feda94e`，Mock）

| 命令/步骤 | 当前结果 |
| --- | --- |
| `pnpm verify` | 10 步全部通过 |
| architecture | 11 文件 / 62 测试 |
| unit | 172 文件 / 1384 测试 |
| integration | 70 文件 / 272 测试；preview 1 文件 / 2 测试 |
| acceptance | 9 文件 / 25 测试 |
| simulation | 4 文件 / 25 测试 |

**不要把这些分项相加得出“全量测试总数”**：`pnpm test` 是另一个聚合命令，其包含范围/调度与 `pnpm verify` 的分步执行不同；N3 没有在 `feda94e` 重跑全量 `pnpm test`，因此**没有新的全量总数**，也不推算。

### 4.2 历史测试数字（保留原值；均不是当前基线）

| 日期/提交 | 数字 | 证据 | 引用方式 |
| --- | --- | --- | --- |
| 2026-11-14 | `pnpm test` 173 文件 / 1254 测试（首轮 1253/1254，1 项 preview 超时；第二轮全绿） | [FINAL_STATUS](FINAL_STATUS.md) | 历史 live/开发快照 |
| 2026-11-15 | M3.9 `pnpm test` 220 文件 / 1481 测试；架构 11/62 | [M3 总验收](M3_END_TO_END_ACCEPTANCE.md) · [README](../../README.md) | 历史 live 补验 |
| 2026-12-14 | 干净克隆 `2b1d2c6`：typecheck 53、unit 149 文件 / 1263、启动 1 项 | [G0_REPRODUCTION_LOG](G0_REPRODUCTION_LOG.md) | 历史干净克隆；未含全量集成 |
| 2026-12-14 | G6.1 `83a67fe`：`pnpm test` 262 文件 / 1733 测试 + preview 1/2 | [G6.1 记录](G6.1_ACCEPTANCE_REPORT.md) | 历史一键验收配套全量 |
| 2026-12-14 | G2.1 各报告：169/1369、170/1376、170/1378、171/1379 等 `pnpm verify` 分项 | G2.1 各报告（如 [独立审计](G2.1_INDEPENDENT_REVIEW_AUDIT.md)、[V2 契约审计](G2.1_V2_CONTRACT_AUDIT.md)、[P1 自检](G2.1_P1_V3_SELF_CHECK_REPORT.md)） | 各自日期/提交的历史快照 |
| 2026-12-14/15 | N1 171/1379；N2 172/1384（当前基线） | [N1](N1_SEVEN_STAGE_ACCEPTANCE.md) · [N2](N2_SEVEN_STAGE_NAVIGATION.md) · 本报告 §3 | N2/当前基线 |

### 4.3 待核实：2026-12-14 集成 232×3

`NATIONAL_FINAL_METRICS` 原有行称“`2b1d2c6` 源码上应用 `d9f5ac0` 的测试调度后，集成连续三次各通过 232 项，架构守卫通过 62 项”。核对结果：

- `d9f5ac0` 与 `2b1d2c6` 是真实历史提交，但仓库内没有对应的运行日志、报告或可复算记录；
- [G0_REPRODUCTION_LOG](G0_REPRODUCTION_LOG.md) 明确写“全量集成测试尚未复验”，与该行的范围不一致；
- 因此标为**待核实**，不再放在“可引用数字”位置；未删除、未改写成其他数字。

### 4.4 页面/导航数量

- `apps/web/src/pages/` 当前有 **19 个页面组件**；
- `control.ts` 的 `Page` 键 **17 个**，`NAV_GROUPS` 导航 **17 项**（N2 后加入 `PlanCanvas`）；
- 另有 `Foundry` 建司门禁与 `Results` 交付深链，不计入 17 个 Page 键；
- 旧 `UI_AUDIT`/G0 本地文档中的“16 个导航页”是 N2 前口径，且这些文件不在 `main`；不作为当前证据。

## 5. G1–G6 当前状态

状态按“截至 2026-12-15、N3 后”记；详细历史边界保留在原报告。

| ID | 当前状态 | 当前证据 | 边界/下一步 |
| --- | --- | --- | --- |
| G1.1 | PARTIAL | failed/rejected 分支与审批阻断已有测试；见 G1–G6 计划 | 无当前版本稳定无人工介入的真实失败闭环证据；不宣称 live 可靠性；N4 条件性补确定性证据 |
| G1.2 | PASS | 结构化验收字段/检查/失败语义已有测试 | 保持；不重构 |
| G1.3 | **BLOCKED** | G1.3a 声明式契约与结果状态已实现；无隔离执行器/容器/网络隔离 | 不启用；G1.3b/c 暂缓；N4 不借机启用 |
| G1.4 | PARTIAL | 失败分析、人工审批、重试上限、G1.3a→FailureEvidence 桥接 | 真实浏览器失败→返工→复验仍依赖 G1.3；N4 只补确定性部分 |
| G1.5 | PASS | 交付审批、证据、发布版本/幂等/重试/本地发布闭环 | 保持；不宣称外部平台发布 |
| G2.1 | **PAUSED（正式）** | 三轮 0/6、18 次调用、0/6 联合有效；机制审计结论 | 不迭代提示词、不启用候选、不跑真实盲测；历史运行/真值/评分保留 |
| G2.2 | PASS | 草案重排、需求驱动重排、执行版本替换；引擎/控制面/HTTP/重启测试 | 版本化替换，不是运行中热改；保持 |
| G2.3 | PARTIAL | `Runtime.MemoryRecorded`、本人已完成任务记忆、公司隔离、重启/检索 | 无长期经验抽象/Reflect 质量/真实收益证据；可选研究，不扩写 |
| G3.1 | PARTIAL / 暂缓 | [G3.1 评估](G3.1_CAMPUS_CASE_ASSESSMENT.md)；无校园专用数据模型 | 无官方要求/使用方/隐私授权；暂缓 |
| G3.2 | TODO / 暂缓 | 当前是公司选择/ownership session，不是认证系统 | 暂缓 |
| G3.3 | TODO / 暂缓 | 无独立反馈实体/API/事件；`FeedbackBanner` 是操作反馈 | 暂缓 |
| G4.1 | PASS | 预算账本、usage、估算费用、超限停止 | 费用为估算；不新增真实调用 |
| G4.2 | PASS（能力） | 历史真实对照、独立评分与成本记录；结论不支持候选 | 不据历史实验重开 G2.1；N3 不新增真实调用 |
| G4.3 | PASS | 可复现报告、统计与排除项 | 保持 |
| G5.1 | PASS | Overview/驾驶舱接真实快照 | 保持；N2 未改 |
| G5.2 | PASS | Theater/Communications、五阶段复核、事件回放 | 保持；N2 保留；浏览器 smoke 通过 |
| G5.3 | PASS | mock/live、provider、model、provenance 显式标识 | 保持；N1/N2 显式 Mock |
| G6.1 | **PARTIAL**（本地范围通过） | 当前 `pnpm verify` 10 步通过；历史干净克隆 11 步（复用缓存） | 跨平台、空缓存、真实模型、浏览器、G1.3 未覆盖；N3 未重跑干净克隆 |
| G6.2 | PASS | 截图/索引/失败记录/公开发布证据保留 | 保持；N3 不改历史材料 |
| G6.3 | **PASS（N3 后，2026-12-15）** | 当前基线表、历史口径、证据索引、实验边界与待核实项已同步 | 只证明文档口径同步；不等于 live/跨平台/干净克隆完成；历史材料保留原数字 |
| N1 | PASS（Mock/确定性） | [N1 报告](N1_SEVEN_STAGE_ACCEPTANCE.md)：7/7；当前 verify 包含其测试 | 非 live；未重跑历史实验 |
| N2 | PASS | [N2 报告](N2_SEVEN_STAGE_NAVIGATION.md)：阶段条/名称/PlanCanvas；浏览器 smoke | 非 live；N3 不改 UI |
| N3 | PASS（文档同步） | 本报告；`pnpm verify` 10/10 | 只读审计 + 文档；不重跑历史实验 |
| N4 | 未启动 | 条件性质量加固 | 仅在老师要求时另行启动；本轮不做 |

**状态变化与口径：**

- G6.3 从 PARTIAL → PASS，仅指“当前基线口径与证据索引同步完成”；G6.1 的干净克隆/跨平台/浏览器/真实模型边界仍为 PARTIAL。
- G2.1 的 PAUSED、G1.3 的 BLOCKED、G3 的暂缓、G4/G5 的既有 PASS 均未改变；N2 未修改五阶段复核、Communications、Theater 逻辑与事件回放。
- 历史报告中与当前测试数不同的数字是不同日期/提交的快照，不构成“改测试凑数”的证据；N3 未改任何测试断言。

## 6. 实验指标核对

### 6.1 G2.1 三轮冻结盲测

从跟踪的 `candidate-audit/correction/blind-next/run-0{1,2,3}/` 重新读取 `runs.json`、`budget.json`、`verification.json`、`independent.json`，离线汇总：

| 指标 | 核对结果 | 与 [G2.1 机制审计](G2.1_MECHANISM_AUDIT_RUNS_01_03.md) |
| --- | --- | --- |
| 通过 | 0/6（三轮均 `rejected`、`experimentPassed=false`） | 一致 |
| 有效质询 / 有效答辩 / 联合有效 | 1/6 / 1/6 / 0/6 | 一致 |
| 调用 | 18（每轮 6） | 一致 |
| Token 输入 / 输出 / 合计 | 6304 / 1015 / 7319 | 一致 |
| 估算费用 | `$0.0031092`（`budget.estimatedNanoUsd` 合计 `3,109,200`） | 一致 |
| 分轮 Token | run-01 1849/324、run-02 2158/347、run-03 2297/344 | 一致 |
| v1/v2/v3 逐轮通过 | 0/2、0/2、0/2 | 一致 |

边界：`G2.1_MECHANISM_AUDIT` 中“12 条响应字段/终位细分”“95 个零成本回归”等为报告内统计；完整模型回复正文只在本地加密归档（`.maoeh/blind-next/...`），不在 `main`，无法仅凭跟踪 JSON 逐条重算，标为**报告级证据**。G2.1 已 PAUSED，N3 不重跑、不补样、不改评分/真值。

### 6.2 G4.2 与其他对照实验

N3 使用仓库现有离线脚本对跟踪的脱敏 `runs.json` 复算；脚本不调用模型、不写业务数据：

| 实验 | 关键数字 | 复核结果 | 证据边界 |
| --- | --- | --- | --- |
| 决策与协作效率（decision-efficiency） | 旧 MAOEH 23/36 → 新 36/36；旧/新总 Token 38,508 → 30,757；新 MAOEH 比新普通多员工多约 114.5% Token；MAOEH 平均耗时 −39.5% | `score-transfer.mjs` 对 `before/`、`after/` 复算一致 | 两版本顺序运行，不能控制服务商负载/随机性；“13 分中 12 分来自格式”是报告分解，不是本次独立因果复算；原始正文在本机 |
| 独立评审成本（review-cost） | 24 场 MAOEH 评审 22,393 / 全流程 64,375 Token；全新对照 30,475 → 30,454 Token；评审 −7.00%、全流程 −0.07% | `review-usage.mjs`、`score-review-cost.mjs`、`score-generalization.mjs` 复算一致 | 原始正文在本机加密归档；不宣称加速或普遍等价 |
| 新业务泛化（generalization） | 单员工 35/36、普通多员工 36/36、MAOEH 33/36；MAOEH 40,724 Token；约 2.16× 耗时 / 2.75× Token | `score-generalization.mjs` 复算一致 | 四合成场景、36 次运行；小样本，不能外推；非当前 live |
| 决策边界 / 候选筛选 | 选定候选：前轮 36/36、永久题 36/36；候选两轮均未达盲测准入 | `screen-candidate.mjs`、`score-boundary-study.mjs`、`score-review-cost.mjs`、`score-generalization.mjs` 复算一致 | 默认策略 `359a7a4` 未改；候选未启用；“比旧版两组合计少 7958（12.49%）”比较的是协议上限 31,381 + 32,357 = 63,738，不是与当轮其他组直接相减 |
| 三组组织决策（decision-study） | 单员工 9/9、普通多员工 9/9、MAOEH 7/9；MAOEH 14 次调用 | `decision-study/report.json` 与 README 一致 | 每题每组一次，三个判断共享上下文，不能当 9 次独立试验；原始正文在本机 |

结论：上述实验的核心分数/Token 可追溯到跟踪的脱敏记录与离线评分；**不能**把报告文字中的每一句因果解释都当作已独立证实，也不能把历史实验结论升级为当前 `feda94e` 的 live 质量证明。G4.2 的“候选无质量/成本优势”结论与 G2.1 PAUSED 一致；N3 未新增真实调用、未重开实验。

## 7. 文档与证据索引修正

| 文件 | 修正内容 |
| --- | --- |
| [README](../../README.md) | 修正 `pnpm verify` 步骤注释（补 acceptance/simulation）；在历史 live 段后加“当前基线（`feda94e`）”段、Mock/浏览器边界、G1.3/G2.1 状态与 N1/N2/N3/口径链接 |
| [NATIONAL_FINAL_METRICS](NATIONAL_FINAL_METRICS.md) | 增“当前基线”唯一表；保留历史数字；232×3 改标待核实；页面/导航数量改为可核对口径；增实验数字表、历史材料边界、待核实清单；保留成片/字幕核对 |
| [G1_G6_NEXT_PHASE_PLAN](G1_G6_NEXT_PHASE_PLAN.md) | 加 N1/N2/N3 执行状态更新；§1.1/§1.3 标为历史快照；G6.3 → PASS；状态变更记录补 N1/N2/N3、N4 未启动；当前数字指向 NATIONAL_FINAL_METRICS |
| [prompt-history/README](../prompt-history/README.md) | 加“当前基线入口（2026-12-15）”；明确六张截图与 M3 记录为历史过程证据；链接 N1/N2/N3、口径表与门禁 |
| [FINAL_STATUS](FINAL_STATUS.md) | 顶部加历史快照提示（2026-11-14；173/1254 等不是当前）；不重写正文数据 |
| [TEACHER_BRIEFING](TEACHER_BRIEFING.md) | 顶部加历史汇报提示（7 名员工/1254 等为 2026-11-14/15 快照）；不重写正文 |
| [G6.1 验收记录](G6.1_ACCEPTANCE_REPORT.md) | 顶部加历史验收提示（`83a67fe`，262/1733；G6.1 仍 PARTIAL）；不重写正文 |
| 本报告 | 记录审计方法、证据分级、实验复算、状态与未决问题 |

未修改：业务/测试源码、`apps/web/src/theme.css` 等未跟踪产物、历史实验 `runs.json`/评分器、冻结真值、`359a7a4` 默认策略、历史 PDF/PPT/HTML/视频、M3/G2.1/G2.2/G1.3a/G3.1 数据记录。`scripts/` 中评分脚本只读使用，未修改。

## 8. 保留问题与待核实（不得擅自补造）

1. **2026-12-14 集成 232×3**：无跟踪原始日志/报告，且与干净克隆记录的“全量集成尚未复验”范围不一致 → **待核实**，不作为答辩/当前数字。
2. **ASS 238 个认知周期**：无对应原始账本，仅历史解说 → **待核实**；视频/PPT 的 159,471 vs 182,121 是不同画面快照，不能推算增长量（原口径表保留）。
3. **历史 live 原始证据**：M3 浏览器/模型日志与 `.maoeh` 证据不在 `main`；仓库内报告可核结论，但不能重放；M3 7/7 只作 2026-11-15 历史记录。
4. **G2.1 细分统计**：12 条响应的字段/终位细分、95 个零成本回归为报告级；完整正文不在 `main`；G2.1 已 PAUSED，不重跑。
5. **当前未验证项**：全量 `pnpm test`、干净克隆、跨平台/空缓存、真实模型 live、浏览器 E2E（N3 未重跑）、G1.3 执行器；G6.1 仍 PARTIAL。
6. **G1.1/G1.4/G2.3**：仍 PARTIAL；G1.3 BLOCKED；G3.1–G3.3 暂缓；**N4 未启动**。
7. **未跟踪的本地旧材料**：G0 审计/路线图、`UI_AUDIT.md`、视频脚本等不在 `main`，其中“16 导航页”等已过期；不作为公开证据；N3 未修改、未提交。
8. **历史材料不可改写**：PDF/PPT/HTML/视频中的 1254/1481/1733 等原数字保留；引用必须带时点/范围；`NATIONAL_FINAL_METRICS` 的“成片和字幕核对”保留原有边界。

## 9. 验证

- `pnpm verify`（显式 Mock，`feda94e` + N3 文档）：**10 步全部通过**；architecture 11/62、unit 172/1384、integration 70/272 + preview 1/2、acceptance 9/25、simulation 4/25；最终报告 `.maoeh/acceptance/2026-12-15T04-11-49-889Z-24752/report.json`（本机 `.maoeh`，未跟踪；`gitHead=feda94e`、`trackedChanges=7`、`status=passed`、`mode=mock`、`liveCalls=not_run`）。
- 干净基线运行报告：`.maoeh/acceptance/2026-12-15T04-02-30-855Z-42728/report.json`；`gitHead=feda94e`、`trackedChanges=0`、`status=passed`、`modelPolicy.mode=mock`、`liveCalls=not_run`。
- 浏览器 smoke：引用 [N2](N2_SEVEN_STAGE_NAVIGATION.md) 在 `feda94e` 的既有运行（Edge 159、Mock、11 页 × 1024/390 + 七阶段条 + Theater/Communications，无 console/React 错误、无页面级溢出）；N3 未重跑。
- 文档：`git diff --check` 通过；新增/修改链接逐项核对存在；仅提交 N3 文档与证据索引，不暂存 `.maoeh`、`.tmp`、`.workbuddy`、`deliverables`、`G0_*`、`UI_AUDIT`、主题/视频等未跟踪产物。
- 模型/费用：N3 全程无真实模型调用、无 API 费用、无历史实验重跑；`pnpm verify` 强制 Mock。

## 10. 下一步

- N3 已完成；进入答辩前材料冻结/抽查即可，**不进入 N4**（除非老师明确要求）。
- 任何真实模型、新盲测、G1.3 执行器或历史实验补跑须另行授权并单独记录；不得用历史数字替代当前基线。
- 答辩引用顺序建议：先看 [NATIONAL_FINAL_METRICS](NATIONAL_FINAL_METRICS.md) 当前基线 → 历史材料按日期/范围引用 → 实验数字按“历史实验、非当前 live”表述 → 待核实项不引用。
