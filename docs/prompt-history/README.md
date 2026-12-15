# MAOEH 国赛开发过程证据索引

从 C 线开始可核对试跑记录，再看 B 线的失败修复与 A 线的架构取舍。原始记录摘录保留截图像素，仓库报告提供事后整理的结论，源码用于核对实现。验收记录属于历史运行，本次核验的对象是证据材料。

## 当前基线入口（2026-12-15）

本索引下方的六张截图与 M3 记录是 **2026-11-15/16 的历史过程证据**，不是当前 HEAD 的复测。当前基线（`d1b785c`，N4 后；显式 Mock）的入口如下：

- **数字与运行边界**：[NATIONAL_FINAL_METRICS](../competition/NATIONAL_FINAL_METRICS.md)（当前基线、历史口径、实验数字与待核实项的唯一索引）。
- **N1 七阶段 Mock/确定性验收**：[N1 报告](../competition/N1_SEVEN_STAGE_ACCEPTANCE.md)（7/7 PASS；不是 live）。
- **N2 阶段导航与名称统一**：[N2 报告](../competition/N2_SEVEN_STAGE_NAVIGATION.md)（阶段条、`PlanCanvas` 入口、Theater 第 5 阶段名称；Edge 浏览器 smoke 独立于 `pnpm verify`）。
- **N3 当前基线口径与证据同步**：[N3 报告](../competition/N3_CURRENT_BASELINE_EVIDENCE_SYNC.md)（当前基线为 `feda94e` 时的只读审计与文档修正；未重跑历史实验、未调用真实模型）。
- **N4 失败—返工确定性验收**：[N4 报告](../competition/N4_FAILURE_REWORK_ACCEPTANCE.md)（`assertion` 分类映射修复；真实 TaskService 返工任务、独立 verify、人工审批、越权/异常/重试上限/并发/重启；**不是真实浏览器执行器验收**）。
- **最终结项审计**：[FINAL_CLOSING_ACCEPTANCE](../competition/FINAL_CLOSING_ACCEPTANCE.md)（2026-12-15 最终交付审计、版本冻结、浏览器 smoke、干净克隆复现与明确边界）。
- **当前门禁**：`pnpm verify` 10 步通过（架构 11/62、单元 172/1386、集成 70/272 + 预览 1/2、Acceptance 10/30、Simulation 4/25）；当前 `84ca107` 干净克隆 install + verify 10/10、viewport smoke 通过（复用缓存；空缓存/跨平台/自动安装 11 步/真实模型/浏览器执行器未验证）。不包含真实模型、浏览器 E2E、G1.3 执行器或全量 `pnpm test` 重跑。

G1.3 仍为 BLOCKED、G1.1/G1.4 仍为 PARTIAL、G2.1 仍为 PAUSED；G6.1 仍为 PARTIAL（本地 mock 范围通过）；G6.3 在 N3 后为 PASS（口径同步）。历史实验、冻结真值、评分标准与默认策略 `359a7a4` 未改动。

## 六张截图

原 PNG 文件名标注的采集日期均为 2026-11-16，采集时间见表。第六张截图中，验收消息显示「11 月 15 日 13:20」，这是消息时间。按下表顺序对应原 PNG、历史 JPEG 导出与公开 PNG 裁切。六对原 PNG 与 JPEG 均能完整解码，且逐对尺寸一致。公开图只保留下表注明的内容。完整长图及旧 JPEG 留在本地。哈希可复核文件身份，截图无法确认会话在采集前是否已被截断。

| 公开原图摘录 | 采集时间 | 原图像素 | 可见内容与交叉来源 | 证据边界 |
| --- | --- | --- | --- | --- |
| [devlog-01](excerpts/devlog-01.png) | 10:23:56 | 1283 × 25624 | 工作流产品差距审计与定位。[产品审计](../competition/WORKFLOW_PRODUCT_AUDIT.md) · [M2.1 修复报告](../competition/M2_1_LIVE_REPAIR.md) | 审计请求可见。故障轨迹以报告为准。 |
| [devlog-02](excerpts/devlog-02.png) | 10:27:12 | 1187 × 29147 | M3 启动指令。[存量审计](../competition/M3_0_LEGACY_AUDIT.md) · [协作事件协议](../architecture/M3.1-collaboration-event-protocol.md) | 启动指令可见。组织协作完成情况由后续记录核对。 |
| [devlog-03](excerpts/devlog-03.png) | 10:28:14 | 1233 × 29192 | M3.4 画布调整与人工确认。[画布验收](../competition/M3_4_PLAN_CANVAS_REPORT.md) | 阶段目标可见。保存版本与确认状态由报告核对。 |
| [devlog-04](excerpts/devlog-04.png) | 10:29:06 | 1170 × 29146 | M3.6 人工审批与交付物审核。[审批验收](../competition/M3_6_APPROVAL_REPORT.md) | 阶段目标可见。批准、驳回和要求修改的状态由报告核对。 |
| [devlog-05](excerpts/devlog-05.png) | 10:30:06 | 1176 × 18191 | M3.8 发布与七阶段顺序。[发布验收](../competition/M3_8_PUBLICATION_REPORT.md) | 发布要求可见。本地发布结果由验收报告核对。 |
| [devlog-06](excerpts/devlog-06.png) | 10:30:39 | 1166 × 15317 | M3 总验收指令、初次有条件通过与阶段结果。[总验收](../competition/M3_END_TO_END_ACCEPTANCE.md) · [可观测性补验](../competition/M3_OBSERVABILITY_CLOSEOUT.md) | 首轮结果可见。后续补验和外部发布边界见报告。 |

公开裁切均从原图左上角起取全宽。01–05 的高度为 200 像素，06 的高度为 1800 像素。完整性核验覆盖全图解码与哈希，内容核对覆盖六张图的阶段标题、关键段落及公开裁切边界。[公开版视频](https://github.com/cnpetershen/Multi-Agent-Organizational-Emulation-Hub/releases/tag/v1.0-national-evidence.1) `05:40–06:00` 展示 AGENTS.md 与开发约束，`06:09–06:49` 展示通信事件的影响面分析。这是另一个协作例子，不能代替上述截图或 M3 运行记录。

## C 线 · M3 七阶段总验收

[devlog-06](excerpts/devlog-06.png) 为当时指令和首轮结果的原始记录。以下状态及来源以[总验收报告第 2–4 节](../competition/M3_END_TO_END_ACCEPTANCE.md#2-七阶段实测结果)交叉核对，报告是事后整理。

| 步骤 | 原始记录可见的结果 | 仓库复盘定位 |
| --- | --- | --- |
| 1. 需求沙盘 | `req-1` v3 `confirmed` | [需求记录](../competition/M3_END_TO_END_ACCEPTANCE.md#阶段-1需求沙盘) |
| 2. 智能体编排 | `orch-1` v1 `ready`，4 个节点 | [编排来源和节点](../competition/M3_END_TO_END_ACCEPTANCE.md#阶段-2智能体编排) |
| 3. 调整画布 | `plan-1` v2 `confirmed` | [确认方案](../competition/M3_END_TO_END_ACCEPTANCE.md#阶段-3调整画布) |
| 4. 任务实施 | `exec-1` 的 3 个任务全部完成 | [Agent 任务与交付物](../competition/M3_END_TO_END_ACCEPTANCE.md#阶段-4任务实施真实-agent) |
| 5. 审批 | `approval-1` 经人工批准 | [审批和事件](../competition/M3_END_TO_END_ACCEPTANCE.md#阶段-5审批) |
| 6. 推广 | `promotion-1` v3 `confirmed`，7 份材料 | [确认的推广材料](../competition/M3_END_TO_END_ACCEPTANCE.md#阶段-6推广) |
| 7. 发布 | `publication-1` v2 `published`，本地页面 HTTP 200 | [发布结果](../competition/M3_END_TO_END_ACCEPTANCE.md#阶段-7发布) · [反向追溯](../competition/M3_END_TO_END_ACCEPTANCE.md#3-publication-反向追溯) |

首轮结论为有条件通过，Theater 缺少需求沙盘和推广事件。后续 M3.9 的仓库报告记录七阶段可观测性补验通过。发布范围为本地页面和清单，外部平台发布未验证。[补验记录](../competition/M3_OBSERVABILITY_CLOSEOUT.md) · [重启恢复](../competition/M3_END_TO_END_ACCEPTANCE.md#4-持久化事件日志与重启恢复)

### 总验收指令转录

转录自 devlog-06，按 Markdown 排版。

> 刚才提供的是 M3.8 阶段完成报告，不是本次要求的 M3 全链路总验收结果。
>
> 现在继续执行已经确定的「M3 七阶段全链路总验收」，不要重复开发或重新审计 M3.8。
>
> 具体要求：
>
> 1. 从全新需求开始，使用独立隔离环境和独立持久化事件日志。
> 2. 真实跑通需求沙盘→智能体编排→调整画布→任务实施→审批→推广→发布。
> 3. 核验真实 Agent 执行、真实任务交付、人工审批和最终本地发布。
> 4. 从 publication 反向追溯七阶段所有 ID、版本、状态和来源。
> 5. 重点验证此前 eventLogPath:null 导致的 workflow instance 重启恢复问题。
> 6. 验证 Theater 是否完整呈现真实业务事件。
> 7. 区分真实业务演示与自动化边界测试。
> 8. 发现问题只记录，不擅自修复；保护现有 Git 修改和正式 3001 服务。
> 9. 最终生成 docs/competition/M3_END_TO_END_ACCEPTANCE.md。
>
> 最终只报告真实验收结论：通过、有条件通过或不通过。
>
> 完成后停止，不进入 M4，不擅自提交、清理或重启正式环境。

## B 线 · `invalid_transition` 修复

devlog-01 原长图后段的追查指令要求从 Agent 决策沿工具调用、状态迁移追到交付物，并明确 watchdog 拒绝不能记为任务完成。这段保留在本地。以下七步用[M2.1 修复报告](../competition/M2_1_LIVE_REPAIR.md)的事后复盘串联，原始运行日志未随公开索引提供。

1. **触发**。任务被接收后仍处于 `accepted`，实际动作触发 `invalid_transition`。见报告 §1.1 的 cycle-68。
2. **定位**。把非法迁移、参数错误及零动作停滞区分开。见报告 §1.1、§5.2。
3. **约束**。在动作提示与任务上下文中给出合法的下一步状态。见报告 §2–3。
4. **执行**。为循环内的可恢复错误设重试上限，由 watchdog 结束长期无活动的任务。见报告 §4。
5. **防回归**。校验状态迁移、可恢复错误和失败分支，记录自动化测试与真实模型运行。见报告 §2、§6。
6. **复验**。隔离公司运行形成两份真实交付物。第三个任务无活动，进入 watchdog 失败分支。见报告 §7.1b。
7. **验收决策**。历史 live 运行完成 2/3 步骤，尚未达到无人干预的冻结条件。见报告 §9。

## A 线 · 认知循环设计取舍

devlog-01 与 devlog-02 的公开裁切提供产品定位和 M3 启动背景。六张图中尚未定位到足以逐句还原认知循环选型的原始对话。以下七步为事后架构复盘，设计目标和当前实现分别可在[运行时设计](../architecture/05-runtime.md)、[认知执行器](../../packages/agent-cognition/src/cognition-executor.ts)和[运行循环](../../packages/agent-runtime/src/cycle.ts)交叉核对。

1. **约束**。组织里的员工经事件唤醒，运行时统一负责调度和状态。见运行时设计 §5.1–5.2。
2. **输入**。从岗位、任务与事件构建上下文。见[上下文构造](../../packages/agent-cognition/src/context/build-context.ts)。
3. **推理**。模型负责提出结构化动作，运行循环以认知适配器连接模型。见[认知适配器](../../packages/agent-runtime/src/cognition-adapter.ts)。
4. **限权**。以封闭动作空间和确定性授权约束计划。见运行时设计 §5.2 与[意图控制证据](../competition/INTENT_CONTROL_EVIDENCE.md)。
5. **执行**。运行循环处理动作结果和有限重试。见运行循环源码。
6. **观察**。用事件追溯审批、交付与发布结果。见 [Theater 补验](../competition/M3_OBSERVABILITY_CLOSEOUT.md)。
7. **记忆边界**。现有 Reflect 记录与检索按任务记忆文档的范围核对。十阶段设计图中的长期愿景需逐项核验。见[任务记忆](../architecture/10-task-memory.md)。

可按编号核对三种文件的 [SHA-256 清单](SHA256.csv)。
