# MAOEH · Multi-Agent Organizational Emulation Hub

[国赛公开证据包](https://github.com/cnpetershen/Multi-Agent-Organizational-Emulation-Hub/releases/tag/v1.0-national-evidence.1) · [数字与版本说明](docs/competition/NATIONAL_FINAL_METRICS.md) · [开发过程索引](docs/prompt-history/README.md)

> **不是 Chatbot，不是单 Agent 助手，不是 Multi-Agent Task Pipeline，不是 Prompt Chain，不是自动化工作流工具。**
>
> 这是一个 **AI 组织仿真平台**，探索 **HAI（Human-Artificial Intelligence）的组织级应用**：
> 让具有组织身份的 AI 员工（NPC Agent）在虚拟公司中工作、沟通、协作和参与决策，
> 并把整个过程暴露为**可回放的事件流**，供人类观察者观看、干预、甚至与 AI 同事并肩工作。

> **当前能力边界：**默认配置使用模拟模型；真实模型须单独配置。QA 的 `passed` 是 Agent 自述，不代表独立自动化测试。交付程序运行预览已停用；旧版本的宿主机预览不是安全沙箱，升级后须重启服务。独立隔离验收仍在设计中，见[隔离验收执行方案](docs/architecture/09-isolated-acceptance-execution.md)。下文的组织演化、数字孪生和长期学习包含项目愿景与路线图，不能视作已完成的实测结果。

---

## 核心理念

判定一个设计是否"退化成普通 Agent Workflow"的试金石只有一条：

> **把所有任务删掉，这个系统还剩下什么？**
>
> MAOEH 的设计目标是一家有组织架构、上下级和权限的虚拟公司，而任务只是组织工作的一部分。长期记忆、关系演化和日报等能力仍有待实现或完善。

### MAOEH 在 HAI 大图景中的位置

HAI（Human-Artificial Intelligence）关注的是"人智 × 机智"的双向反哺——知识数据化 / 数据知识化形成智能闭环。MAOEH 把这个命题从单 Agent 层面**上升到组织层面**：

| 维度 | 普通 Multi-Agent System | **MAOEH** |
|------|------------------------|-----------|
| 群智形态 | 无结构的自组织涌现 | **组织内嵌的群智主动协同**——有明确的汇报线、权限域、目标树、SoD 约束 |
| 知识形态 | 单一范式（规则 / 数据 / 生成式） | **知识工程 1.0 + 2.0 + 3.0 三层共存**——YAML 显式规则 → 事件流数据驱动 → LLM 生成式推理 |
| 人智 × 机智 | 人类在外面调参 | **双向反哺是目标**——当前可记录部分审批与干预；从事件学习并塑造经验仍待实现 |
| 人机关系 | HAI 1.0 工具型 或 HAI 2.0 辅助型 | **向 HAI 3.0 主动协作演进**——路线图 v0.5 起，人类可以作为 `kind: human` 的组织成员占据岗位，与 AI 同事同级协作 |

### 五条不可妥协的设计公理

| # | 公理 | 工程含义 |
|---|------|---------|
| **A1** | **组织先于任务** | 任何副作用操作必须携带 `ActorContext`（工号 + 岗位 + 权限域）。内核拒绝无主体的操作 |
| **A2** | **Agent 是长期实体，不是函数** | 独立于任务的生命周期与持久状态。没有任务时，系统仍能描述"每个员工此刻在做什么" |
| **A3** | **一切组织状态变更都是事件** | 唯一入口是 `append(event)`。状态变更不可绕过事件总线 → 可回放即可解释 |
| **A4** | **LLM 只能提议，内核才能执行** | LLM 输出被限制为结构化 `Intent`。权限校验、状态机跳转、审批判定 **100% 由确定性代码完成**。LLM 永不直接产生副作用 |
| **A5** | **员工之间不直接调用** | 没有 RPC，只有消息事件与订阅唤醒。耦合只发生在事件契约上 |

> **A4 与 A5 是本项目区别于"玩具 Demo"的工程底线。**
> 它们同时解决了多 Agent 系统最普遍的三种失败：越权操作、错误在调用链上复利放大、以及不可观测的隐式耦合。

---

## 它能做什么

一家典型的 MAOEH 公司有 **6–10 名 AI 员工**，每个员工拥有完整的"岗位人格"：

```
CEO Agent      —— 战略 · 资源分配 · 重大决策（L5 终裁）
CTO Agent      —— 技术方向 · 工程管理（L3 eng）
CPO Agent      —— 产品规划 · 用户需求（L3 product）

Engineering:  Backend · Frontend · QA（SoD 不能自测）
Product:       AI Research · Designer
Business:      Marketing · Growth · COO
```

每个 Agent 不是一个匿名 LLM 调用，而是一个有**独立身份**的实体：

| 维度 | 含义 |
|------|------|
| **Identity** | 工号、姓名、背景故事、价值观、说话风格 |
| **Role** | 岗位、部门、汇报线、职责范围、权限等级 |
| **Skill** | 能力清单；熟练度成长与生疏是规划能力 |
| **Memory** | 工作经历与历史决策的长期记忆模型尚待实现 |
| **Relationship** | 汇报线已建模；协作强度和信任度的动态演化仍在规划 |
| **Decision Authority** | L0–L5 决策等级与决策域 |

系统可根据事件唤醒员工，构建当前上下文并生成计划，再经校验执行已绑定动作、记录事件。人类可以观察运行、参与审批并注入组织输入；自动写入长期记忆和关系演化仍是目标。

---

## 架构速览

```mermaid
flowchart TB
    subgraph OBS["⑥ 观测与交互层"]
        WEB["Web 控制台<br/>组织架构图 · 收件箱 · 决策档案<br/>事件时间线 · 成本账本"]
        HUMAN["人类观察者 / 董事会"]
    end

    subgraph ORC["⑤ 编排层 · 确定性"]
        CLK["SimClock + Scheduler"]
        WF["Workflow Engine"]
        DEC["Decision Engine"]
        MTG["Meeting Engine"]
        ESC["Escalation Engine"]
    end

    subgraph AGT["④ Agent 层 · 概率性"]
        RT["Agent Runtime · 认知循环"]
        AG["AI 员工<br/>Identity · Role · Cognition<br/>Memory · Skill · Comm"]
        TG["Tool Gateway · 授权闸门"]
    end

    subgraph ORG["③ 组织层 · 确定性领域内核"]
        O1["Company · Department<br/>Position · Employee"]
        O2["Permission & Authority<br/>RBAC + ABAC + L0–L5"]
        O3["Relationship Graph"]
    end

    subgraph INF["② 基础设施层"]
        BUS["Event Bus · Outbox + Stream"]
        DB[("事件 / 组织 / 记忆")]
        LLM["LLM Gateway<br/>路由 / 预算 / 结构化输出"]
        OBSV["Observability<br/>llm_calls · Trace · 成本"]
    end

    WEB --> ORC
    HUMAN --> WEB
    ORC --> RT
    RT --> AG --> TG
    TG --> O2
    RT --> O1
    RT --> DB
    RT --> LLM
    RT --> BUS
    O1 --> O2 --> O3
    BUS --> DB
    BUS --> ORC
    BUS --> WEB
    BUS --> OBSV

    classDef det fill:#e8f4ff,stroke:#1f6feb,color:#0b2545
    classDef prob fill:#fff4e5,stroke:#d97706,color:#4a2600
    classDef infra fill:#eef2f6,stroke:#64748b,color:#1e293b
    classDef obs fill:#eafaf1,stroke:#15803d,color:#052e16
    class ORC,ORG det
    class AGT prob
    class INF infra
    class OBS obs
```

**分层要点：**

- 🔵 **蓝色 = 确定性**：组织层与编排层**不含任何 LLM 调用**，可被单元测试 100% 覆盖
- 🟠 **橙色 = 概率性**：只有 Agent 层会调用 LLM，且输出必须穿过授权闸门
- ⚪ **灰色 = 基础设施**：只提供机制，不承载业务判断
- 🟢 **绿色 = 观测**：人类看到的永远是**事件流的投影**

### 命令下行 · 事件上行（CQRS + Event Sourcing）

```
写入路径：Intent → Command → 内核裁决（权限 / 状态机 / 审批）→ append(OrgEvent)
读取路径：org_events → Projector（投影成读模型）+ Reactor（唤醒 / 推进流程）+ Streamer（推给人类）
```

**事件是唯一真相源。** 所有读模型都可以从 `org_events` 完整重建，每条事件携带 `causation_id`（直接原因）与 `correlation_id`（同一条业务链），任何 Agent 行为都能被追溯到最初触发它的那一条事件。

### CDK 三角 + 第 4 元素「孪生」

如果换一个视角看 MAOEH 的架构，它正好踩在 HAI 领域两个关键框架的交点上：

```mermaid
flowchart LR
    subgraph CDK["CDK 三角 · 业务闭环"]
        direction LR
        C["Cognition<br/>Agent Runtime 认知循环<br/>Perceive → Recall → Deliberate → Plan"]
        D["Decision<br/>AuthzService.can() 授权闸门<br/>Decision Engine 决策档案<br/>审批门 SLA"]
        K["Knowledge<br/>事件流 Event Store<br/>Agent Memory 长期记忆<br/>关系图谱 Skill 熟练度"]
    end
    subgraph TWIN["第 4 元素：孪生"]
        T["Digital Twin<br/>Event Sourcing = 组织的时序孪生<br/>Replay = 在镜像中先模拟<br/>反事实实验 = 孪生分叉"]
    end

    C -->|"产出 Intent"| D
    D -->|"追加事件"| K
    K -->|"检索 / 影响判断"| C
    K -->|"完整重建"| T
    T -->|"回放到任意时刻"| K
    D -->|"每个决策都是孪生的新节点"| T

    classDef c fill:#fff4e5,stroke:#d97706,color:#4a2600
    classDef d fill:#e8f4ff,stroke:#1f6feb,color:#0b2545
    classDef k fill:#f3e8ff,stroke:#7e22ce,color:#2e1065
    classDef t fill:#eafaf1,stroke:#15803d,color:#052e16
    class C c
    class D d
    class K k
    class T t
```

**CDK 三角**（Cognition–Decision–Knowledge）描述认知、决策和知识协同的设计目标。当前实现可产生认知计划、执行授权并记录事件；从事件形成长期记忆并在后续认知中检索，仍是待实现的目标。

**第 4 元素「孪生」** 在 CDK 之外引入"数字孪生"，形成四角架构，强调"在镜像中先模拟"。MAOEH 的 Event Sourcing + Replay 天然是组织的时序孪生——它不是事后归档，而是运行时就维护着一条可回溯的完整镜像。路线图 v1.0 的"时间旅行 + 反事实实验"就是孪生的高级形态：在镜像上分叉出一条新的世界线，对比不同决策下组织的长期演化。这也正是 MAOEH 区别于"一次性执行"的多 Agent 系统的根本不同——**MAOEH 不只是运行组织，MAOEH 让组织成为可被研究的对象。**

> 数字工程视角：MAOEH 当前处于 **数字工程 3.0（数智空间）**——知识与 AI 已融合，但还没有完全的数实融合。路线图 v1.x 的"数字孪生组织 + 多公司竞争"会把它推到 **4.0（数智生态）**。

---

## Agent 核心：一次认知循环

以下 10 阶段是目标架构的概念模型，不代表当前每个阶段都已实现或分别调用模型：

```
① Wake 唤醒        事件 / 日程 / 发言权 → WakeRequest
② Load 载入        AgentState + 工作记忆 + 收件箱增量
③ Perceive 感知    原始输入 → 结构化 Perception          ← LLM
④ Recall 回忆      四因子检索 → RecallBundle             ← 记忆系统
⑤ Deliberate 推理  这件事对我意味着什么？我该做吗？        ← LLM
⑥ Plan 规划        产出 Plan（动作取自封闭 Action Space）  ← LLM
⑦ Authorize 授权   ★ 确定性代码，零 LLM —— 权限闸门
⑧ Act 行动         逐 Step 执行，每步前落检查点
⑨ Observe 观察     成功 / 失败 / 返工 / 拒绝
⑩ Reflect 更新     写记忆 · 更新关系 · 更新技能 · 自调度（规划中）
```

当前实现将上下文交给一次结构化认知调用，再由运行时校验计划并执行已绑定动作。`agent-memory` 仍为占位；`Reflect` 绑定为无操作，不会写入记忆或更新技能。不同动作经过各自的领域和权限校验，以下是授权设计示意：

```
LLM：「我要发布 v1.0」
        ↓
   AuthzService.can(cto, 'workflow.approve', 'wf:product_dev#step:release')
        ├── allow ────────→ 执行
        ├── NEEDS_APPROVAL → 改写为 RequestApproval(escalateTo: 'ceo')
        └── NO_PERMISSION ─ → 改写为 Escalate(reason)
```

**LLM 的文本永远不会直接成为一个副作用。**

### 知识工程 1.0 / 2.0 / 3.0 — 三层共存

MAOEH 不押注单一知识范式，而是把三代知识工程融合进同一个架构：

| 代际 | 范式 | MAOEH 中的体现 | 例子 |
|------|------|---------------|------|
| **1.0** 经验 / 规则驱动 | 显式知识 | YAML 档案 + Zod Schema + Permissions | 岗位定义、权限规则、Action Space 枚举——不会因为 LLM 输出而改变 |
| **2.0** 仿真 / 数据驱动 | 从事件中沉淀的知识 | 当前有事件记录；长期记忆、关系与技能演化仍属规划 | 从失败事件形成经验并影响后续行为，是待验证目标 |
| **3.0** 生成式 AI 驱动 | LLM 推理 | Agent Cognition 生成结构化解释和计划 | 根据当前上下文形成计划；长期记忆检索尚未实现 |

规则、事件和模型推理已有对应实现；由事件自动形成经验并影响后续推理的闭环尚需实现和验证。

### 人智 × 机智 · 双向反哺

以下是 HAI「知识数据化 / 数据知识化」的目标场景，不是已验证的学习闭环。当前人类操作可被记录；`Reflect` 尚不会从事件中学习：

```
机智 → 人智（数据知识化）：
  Agent 从事件流中学习 → Skill 熟练度增长 → 下次做出更好的判断 → 产出更好的事件

人智 → 机智（知识数据化）：
  人类审批 / 拒绝 / 注入事件 → 这些被记录为新事件 → Agent 从中学到边界与偏好
```

如果未来实现并验证记忆和学习机制，30 天仿真后可能观察到如下假设性现象：
- CTO Agent 的"技术保守"是第 8 天一次被人类驳回激进方案后形成的
- 后端工程师的"发布前加埋点"Skill 来自第 12 天被 QA 打回的那次经历
- 整个组织"做新手引导容易翻车"这个隐性规范，是三次失败复盘在记忆中留下的模式

---

## 技术栈

| 层 | 选择 | 核心理由 |
|----|------|---------|
| 语言 | **TypeScript (Node ≥ 22)** | 全栈同语言，Schema 跨层复用；领域模型复杂度决定强类型是必需品 |
| 仓库 | **pnpm workspaces + Turborepo** | 模块边界即目录边界，依赖方向可用工具强制 |
| 前端 | **React 19 + Vite 6** | 控制台是核心交付物（组织图 / 时间线 / 收件箱） |
| LLM 接入 | **自研 `llm-gateway`** | 必须能记录每次请求响应（重放）、预算记账、结构化输出强制、模型分级路由 |
| 结构化输出 | **Zod Schema → JSON Schema → provider tool/JSON mode** | 与权限、Action Space 枚举天然对齐 |
| 测试 | **Vitest + fast-check** | 属性测试是组织不变量的最佳工具 |

> MVP 规划的 PostgreSQL 16 + pgvector / Redis 7 尚未引入——当前实现采用 **文件事件存储 + 进程内状态**，确保确定性仿真可离线运行。

---

## 仓库结构

```
Multi-Agent-Organizational-Emulation-Hub/
│
├─ packages/                        # 29 包（权威清单见 docs/architecture/package-registry.md）
│  ├─ 组织内核
│  │   ├─ organization-model/       # 组织实体（Company/Department/Position/Employee）+ 图谱
│  │   ├─ organization-control/     # 控制平面：状态机 / 授权 / Agent 生命周期
│  │   ├─ permission-system/        # RBAC + ABAC + L0–L5 决策等级 + 审批门
│  │   └─ identity-system/          # User / Owner / Founder
│  ├─ 事件基础设施
│  │   ├─ event-system/             # 事件分类法 + 注册 + 创建
│  │   ├─ event-store/              # FileEventStore + InMemoryEventStore（可回放）
│  │   └─ persistence/              # 持久化层接口
│  ├─ Agent 层
│  │   ├─ agent-definition/         # YAML 档案加载 + Zod Schema 校验
│  │   ├─ agent-cognition/          # 认知档案 + 推理 + 规划 + 上下文构建
│  │   ├─ agent-runtime/            # 认知调用编排 + 运行时决策 + Turn 校验
│  │   ├─ agent-memory/             # 记忆系统（占位）
│  │   └─ agent-tools/              # Tool Gateway（占位）
│  ├─ 编排层
│  │   ├─ workflow-engine/          # 流程模板 + 审批门 + 状态机 + 验证 + 能力工作流生成（M1.6）
│  │   ├─ task-system/              # Task 实体 + 派发 + 验收分离 + 交接链（M3.1）
│  │   ├─ runtime-scheduler/        # SimClock + Scheduler + 三路唤醒
│  │   ├─ decision-engine/          # 提案 / 评议 / 表决（占位）
│  │   ├─ meeting-engine/           # 议程 / 发言权轮转（占位）
│  │   ├─ escalation-engine/        # 卡死检测 / 升级阶梯（占位）
│  │   └─ agent-communication/      # 频道 / 消息 / @提及 / 协作请求 / 统一协作事件协议（M3.1）
│  ├─ 支撑
│  │   ├─ llm-gateway/              # OpenAI 兼容 + Mock provider + 预算 + 结构化输出
│  │   ├─ runtime-state/            # AgentState + StateStore
│  │   ├─ observability/            # llm_calls 账本
│  │   ├─ audit-system/             # 审计记录 + 审计服务
│  │   ├─ artifact-system/          # 产物存储
│  │   ├─ knowledge-system/         # 文档存储
│  │   ├─ authority-engine/         # 权威边界（部分实现）
│  │   ├─ policy-engine/            # 组织政策（占位）
│  │   ├─ config/                   # 配置加载
│  │   └─ shared-types/             # 跨包共享类型
│
├─ apps/
│  ├─ api/                           # HTTP API 服务（组织查询 / Agent 管理 / 运行时控制 / 需求沙盘 / 计划 / 审批 / 推广 / 发布 / 沙盘会话 / 内容工作室）
│  ├─ kernel/                        # 运行时内核（仿真 / 调度 / 快照 / Plan Executor / 崩溃恢复）
│  ├─ projector/                     # 读模型投影
│  └─ web/                           # React 控制台（分组导航 + 中英双语 + Foundry 建司 + Results 交付深链）
│
├─ agents/
│  └─ future-ai-lab/                 # ★ AI 员工档案（YAML，数据非代码）
│       ├─ company.yaml              # 公司配置
│       ├─ departments/              # 部门定义
│       ├─ positions/                # 岗位模板（CEO / CTO / 工程师 / QA …）
│       ├─ agent-definitions/        # Agent 定义（CEO-Alex / CTO-John / …）
│       ├─ employees/                # 具体员工实例（6 名：CEO / CTO / PM / Engineer / QA / Marketing）
│       └─ cognition/                # 认知档案（exec-strategic / tech-task / …）
│
├─ workflows/                        # ★ YAML 流程定义（product-development / hiring / product-analysis / decision-making）
│
├─ tests/
│  ├─ architecture/                  # 架构守卫测试（强制依赖方向 / 结构边界）
│  ├─ unit/                          # 单元测试
│  ├─ integration/                   # 集成测试（Agent 生命周期 / 流程派发 / 协作请求 …）
│  ├─ simulation/                    # 仿真测试（确定性 / 恢复 / 控制回路）
│  ├─ acceptance/                    # 验收测试（运行时健康度 / 预览 / 协作 / 交付物）
│  ├─ e2e/                           # E2E（console-loop / work-brief / create-company-smoke）
│  └─ helpers/                       # Test fixtures
│
├─ database/migrations/              # SQL DDL（001–005，当前实现未用 PG）
├─ docs/                             # 架构文档（权威入口：docs/architecture/README.md）
├─ .github/workflows/ci.yml          # CI：typecheck → lint → architecture → unit → integration
└─ AGENTS.md                         # 开发规则（所有贡献者必读）
```

> **新增一个 AI 员工 = 新增一组 YAML 文件，不需要改任何 TypeScript。**
> 这是"Agent 独立性"落到工程上的具体形态，也是社区最容易贡献的入口。

---

## 当前实现状态

| 模块 | 状态 | 说明 |
|------|------|------|
| **Monorepo 骨架** | ✅ 完成 | 29 包 · 4 应用（33 个 TS 项目）· TypeScript 严格模式 · pnpm workspaces · Turborepo |
| **架构守卫** | ✅ 完成 | dependency-cruiser（F1–F13 禁令 + 环禁令）+ ESLint + Vitest 结构守卫（11 文件 / 62 条用例）|
| **LLM Gateway** | ✅ 可用 | Mock provider（确定性，供 CI 和仿真）+ OpenAI 兼容 provider + 预算 + Schema 校验 |
| **Organization Model** | ✅ 可用 | 公司 / 部门 / 岗位 / 员工 / 图谱 / 能力匹配 / YAML 加载 |
| **Permission System** | ✅ 可用 | ActorContext / AuthzService / Policy / ResourceRef / 拒绝原因分类 |
| **Event Store** | ✅ 可用 | FileEventStore（可持久化）+ InMemoryEventStore（测试友好）|
| **Agent Runtime** | ✅ 可用 | 认知调用编排、Turn 校验、运行时决策与事件产出；10 阶段为目标模型 |
| **Agent Cognition** | ✅ 可用 | 认知档案加载 + 推理 + 规划 + 上下文构建 + Zod Schema 约束输出 |
| **Workflow Engine** | ✅ 可用 | 流程模板 + 审批门 + 状态机 + 验证 + 能力工作流生成（M1.6，含 Hiring 流程）|
| **Task System** | ✅ 可用 | Task 实体 + 派发 + 验收分离 + Store + 校验 + 交接链（M3.1）|
| **Runtime Scheduler** | ✅ 可用 | SimClock + Scheduler + 唤醒策略 + 预算 |
| **Agent Communication** | ✅ 可用 | 频道 / 消息 / @提及 / 协作请求 / 投递 / 权限校验 + M3.1 统一协作事件协议（消息 sent→delivered→processed/failed · 任务交接双向链）|
| **Organization Control** | ✅ 可用 | 状态机 + 授权 + Agent 生命周期 + 事件定义 |
| **Ownership Store** | ✅ 可用 | Founder → Company → 激活切换，持久化到仓库外状态目录 |
| **Kernel（仿真）** | ✅ 可用 | Run-Tick / Plan-Executor（M3.5 确认方案忠实翻译）/ Snapshot / Work-Catalog |
| **API 服务** | ✅ 可用 | HTTP 入口（组织查询 / Agent 管理 / 流程 / 运行时控制 / 需求沙盘 / 计划 / 交付审批 / 推广 / 发布 / 赛博沙盘 / 内容工作室）|
| **Web 控制台** | ✅ 可用 | 中英双语 · 分组导航（公司 / 工作 / 决策 / 活动 / 系统）+ Foundry 建司 + Results 交付深链；**Network（协同网络画布）** / **Planning（需求沙盘）** / **PlanCanvas（调整画布）** / **Canvas（暗色改派工作室）** / **Theater（协作剧场）** / Deliverables / Tasks / Workflows / Approvals / **DeliveryApproval（交付审批）** / **Promotion（推广）** / **Publication（发布）** / Communications / Events / Runtime / Agents / Overview |
| **协作剧场（M3.2）** | ✅ 可用 | 以 seq 为游标的真实 SSE 尾部 · 断线续传 · 七阶段证据透镜 · 只读回放 |
| **业务闭环（M3.1–M3.9）** | ✅ 可用 | 需求 → 编排 → 人工确认 → Agent 任务 → 交付审批 → 推广 → 本地发布；2026-11-15 的真实模型验收及测试数字属于[历史记录](docs/competition/M3_END_TO_END_ACCEPTANCE.md)，不代表本次运行已经复测。|
| **交付物预览** | ⚠️ 运行已停用 | 可查看和下载交付文件；运行预览在隔离方案实现并验收前保持关闭。旧版本须重启服务才能应用本限制。|
| **Authority / Policy Engine** | 📋 部分 | Authority：`levelFor` / `domainsFor` / `meets` 决策域等级查询；Policy 占位 |
| **Decision / Meeting / Escalation** | 📋 占位 | 有 index.ts 导出，领域逻辑待实现 |
| **Agent Memory / Tools / Knowledge** | 📋 占位 | MVP 规划的 Postgres + pgvector 方案暂未引入 |
| **数据库** | 📋 占位 | migrations 001–005 已写，当前实现用文件事件存储 |

---

## 协同网络画布（M2.0）

控制台的 **协同网络** 页把三个读模型放进同一张实时画布：

```
左侧：Agent（按部门）  ——  中央：3D 全息公司核心  ——  右侧：工作流分支
                              │
                        底部：最近交付物
```

- **不是新领域**：图上每个节点、每条边都来自 `snapshot` / `/api/workflows` / `/api/tasks`，
  不新增事件或持久化状态；被折叠的分支会明确显示数量。
- **3D 是视觉锚点，也是 Agent 的指针快捷方式**：CSS 3D 线框球（经线 + 纬线）、三条轨道环、
  投影底座与光锥，canvas 里是深度投影粒子和 6 个 Agent 信标；Agent / 工作流 / 交付节点分处
  不同 `translateZ` 深度，指针移动时是真实视差。鼠标移入全息体即暂停（球体、轨道、粒子一起
  冻结），点击环绕的信标，右侧检查器显示该员工的实时状态，与点左侧 Agent 卡片走同一条选择
  路径；信标只提供指针快捷方式，键盘/读屏用户仍走卡片。零依赖；关闭动效或
  `prefers-reduced-motion` 时全部静止，页面文字仍然完整可读。
- **交付剧场**：游戏运行预览暂时停用，交付文件仍可查看和下载；
  文档卡按 Markdown / HTML 纸面渲染，HTML 运行在禁用脚本的 sandbox 帧。
- **全链路**：控制台 → 任务书 → 工作流 → 任务 → 交付物，沿用既有事件/权限/审计
  路径。设计细节见 [`docs/architecture/M2.0-network-canvas-delivery-preview.md`](docs/architecture/M2.0-network-canvas-delivery-preview.md)。

## 改派工作室与交付包（M2.1）

**改派画布**升级为暗色编排工作室，功能仍是 M1.8/M1.9 的那一条命令路径：

```
左侧团队（可拖 / 可点）  ——  中央纵向节点图 + 阶段轨道  ——  右侧节点检查
                              │
                    底部：改派理由 + 确认 / 放弃
```

- CEO 排好的流程直接以节点图呈现；草稿带“等待确认”横幅，确认后才开始执行。
- 把团队成员拖到待处理的 task 节点，或先点人再点节点；节点检查里也能直接选人。
- 节点显示能力、角色、权限、当前执行席位、已钉住 / 草稿 / SoD 标记；已进入的步骤锁定并说明原因。
- 内核仍在写入前复核雇佣状态、角色和权限；LLM 不参与这次改派。

**交付成果**现在是“一个交付包”，不再按任务各看各的：

- Deliverables 顶部按工作流归组，点开进入该包的交付页。
- 交付页的包视图把**游戏槽、文档纸面、3D 资产、全部文件**放在同一块暗色剧场里：
  - 游戏运行预览暂不可用，文件仍可查看和下载；
  - 文档沿用安全 Markdown AST / sandbox HTML；
  - `.obj` / `.stl` 用零依赖线框 3D 预览，`.glb` / `.gltf` 如实标为“3D 资产可下载”；
  - 文件按步骤归组，支持逐个下载和**下载全部 `.zip`**（浏览器内 store-only ZIP）。
- 设计细节见 [`docs/architecture/M2.1-assignment-studio-delivery-package.md`](docs/architecture/M2.1-assignment-studio-delivery-package.md)。

## M2.2–M2.4 · 空缺席位 · 画布平移 · 韧性与双语

- **M2.2**：空缺席位进入可拖拽调色板（拖到待处理节点 → 走招聘流程）；人员 / 空缺 / 工作流三级检查器 + 审批门；画布拖拽平移 + 滚轮缩放；可折叠导航；公司结构条；交付物按**项目**分块并展示成员分工。
- **M2.3**：预览类型判定以交付物**实际内容**为准，不再按文件名猜测游戏 / 文档 / 3D。
- **M2.4**：多阶段任务书必须拆成 `CreateProposal` 而非多个独立任务；计划执行器容忍真实 LLM 的多种参数形状；文档类交付物中英文互看；一次失败 / 一次重试不再让任务卡死。
- 设计细节见 [M2.2](docs/architecture/M2.2-project-workspace-navigation.md) · [M2.3](docs/architecture/M2.3-preview-type-truth.md) · [M2.4](docs/architecture/M2.4-multi-agent-resilience-bilingual.md)。

---

## 需求到发布 · 七阶段业务闭环（M3.1–M3.9）

控制台的 **Planning → Publication** 把一条业务目标完整跑成真实交付，每一步都走既有事件 / 权限 / 审计路径：

```
① 需求沙盘   ② 智能体编排   ③ 调整画布    ④ 任务实施   ⑤ 交付审批   ⑥ 推广     ⑦ 发布
（结构化需求 →（真实席位编排 →（人工确认    →（真实 Agent  →（执行证据   →（策略/渠道 →（本地页面 +
 vN + provenance）草案 + 依赖）  DAG + 版本）   调度 + 交付）   门禁推进）   /材料 + provenance）真实 URL）
```

- **① 需求沙盘**（Planning 页，M3.3）：用户目标被结构化为带 provenance 的需求方案 vN——用户原话逐字保留，其余字段全部标注「AI 推断」，阻塞问题未回答不可确认。三个来源：**live**（真实模型调用 + 严格 Zod Schema）、**sandbox**（赛博沙盘会话转写，不重新开场）、**deterministic**（mock / 无模型，只保留用户原话 + 从既有能力词表识别能力）。
- **② 智能体编排**（M3.3）：基于**真实在编员工**与能力词表生成编排草案（依赖 / 输入输出 / 验收）；能力无席位会被**显式报告，绝不静默分配**；只产出 `Workflow.*` 草稿实例（`awaitingConfirmation`），不产生任何 Task。
- **③ 调整画布**（PlanCanvas 页，M3.4）：节点 / 员工 / 依赖编辑、DAG 拓扑校验、不可变方案版本 + 乐观锁；人工确认前**不创建任何任务**。
- **④ 任务实施**（M3.5）：确认的方案忠实翻译为工作流实例——真实 Task + Agent 调度、幂等启动、检查点恢复、真实交付物、审批门交接。
- **⑤ 交付审批**（M3.6，DeliveryApproval 页 / Results 验收面板）：以真实执行证据为依据**批准 / 驳回 / 要求修改**；推进 workflow gate；幂等 + 并发安全；完整审批历史。
- **⑥ 推广**（M3.7，Promotion 页）：从已批准的执行派生策略 / 渠道 / 材料，provenance 全程携带；支持人工编辑 + 版本化；确认后才交接 M3.8。
- **⑦ 发布**（M3.8，Publication 页）：从已确认的推广派生本地页面 / manifest；人工确认、幂等与部分成功追踪；产出**真实 URL** + `Document.PromotionConfirmed` 等事件 + 七阶段追溯。

配套的基础设施级补齐：

- **统一协作事件协议**（M3.1）：十一种协作类型归入同一 append-only 日志（**7 类复用既有事件（已实现），4 类保留为未来引擎契约（未实现、不发假事件）**；新增事件仅交接链与「消息已处理」）；消息 `sent → delivered → processed/failed`；任务交接 `HandoffRequested → Accepted/Declined → Assigned → … → HandoffCompleted`；`trace / lifecycle / audit` 都是纯读投影，断链显式报告而不是被猜平。
- **协作剧场**（M3.2，Theater 页）：以 `seq` 为游标的真实 SSE 尾部——断线续传 + 重复保护；七阶段证据透镜（不强行归类）；员工舞台 / 协作现场 / 历史回放；只读，不产生任何事件。
- **可观测性收尾**（M3.9）：`Document.RequirementAnalyzed/Confirmed`、`Document.PromotionGenerated/Confirmed` 的真实触发与幂等；Theater 归类正确；持久化回放验证。

**历史验收（2026-11-15，DeepSeek `deepseek-flash` · live）**：七阶段 7/7 PASS；全量 **220 个测试文件 / 1481 条用例**通过；架构守卫 11 文件 / 62 条；dependency-cruiser 0 违规；typecheck / lint / build 全绿。详见 [`docs/competition/M3_END_TO_END_ACCEPTANCE.md`](docs/competition/M3_END_TO_END_ACCEPTANCE.md)。这是历史 live 记录，不是当前 HEAD 复测。

**当前基线（2026-12-15，`d1b785c`，N4 后；显式 Mock）**：`pnpm verify` 10 步全部通过；分项为架构守卫 11 文件 / 62 测试、单元 172 文件 / 1386 测试、集成 70 文件 / 272 测试（预览 HTTP 另 1 文件 / 2 测试）、Acceptance 10 文件 / 30 测试、Simulation 4 文件 / 25 测试。七阶段主线的当前 Mock/确定性验收见 [`N1`](docs/competition/N1_SEVEN_STAGE_ACCEPTANCE.md)；阶段导航与浏览器 smoke 见 [`N2`](docs/competition/N2_SEVEN_STAGE_NAVIGATION.md)（`feda94e`，Edge 159，1024/390，11 个核心页 + 七阶段阶段条，独立于 `pnpm verify`）；口径与历史边界见 [`N3`](docs/competition/N3_CURRENT_BASELINE_EVIDENCE_SYNC.md)；失败—返工确定性验收（含 `assertion` 分类修复、真实 TaskService 返工任务、审批/越权/重复/重启）见 [`N4`](docs/competition/N4_FAILURE_REWORK_ACCEPTANCE.md)。**当前干净克隆（2026-12-15）**：从 GitHub `main` 克隆 `84ca107`（代码/测试同 `d1b785c`），`pnpm install --frozen-lockfile`（复用本机缓存）后 `pnpm verify` 10/10、`viewport-smoke` 通过、`git status` 干净；空缓存/跨平台/自动安装 11 步/真实模型/浏览器执行器仍未验证，G6.1 仍 PARTIAL。这些数字不包含真实模型、浏览器 E2E、G1.3 执行器或全量 `pnpm test` 重跑；**G1.3 保持 BLOCKED、G1.4/G1.1 仍 PARTIAL、G2.1 保持 PAUSED、G6.1 仍 PARTIAL；G6.3 为 PASS（口径同步）**。N4 不把确定性验收写成真实浏览器执行器验收。历史 1254/1481/1733 等数字继续按各自日期引用。完整口径、实验数字边界和待核实项见[国赛材料数字口径](docs/competition/NATIONAL_FINAL_METRICS.md)；最终结项结论见 [FINAL_CLOSING_ACCEPTANCE](docs/competition/FINAL_CLOSING_ACCEPTANCE.md)。

> 控制台还包含 **赛博沙盘**（Results 页内嵌：CTO 提案 / QA 质询 / Engineer 答辩 / CEO 评审的多角色对抗质询，评分带逐条消息引用）与**内容工作室**（一鱼多吃：一次素材 → 小红书 / 抖音 / B站 / 公众号四个平台的真实 LLM 生成，可编辑 / 审核 / 导出 JSON，provenance 标注 `mock` 或真实模型）。

---

国赛答辩引用不同版本的测试计数和演示实例数字时，参见[国赛材料数字口径](docs/competition/NATIONAL_FINAL_METRICS.md)。

## 快速开始

### 前置要求

- **Node.js ≥ 22**
- **pnpm 9.15.9**（项目锁定版本）

### 安装与启动

```bash
# 安装依赖（首次）
pnpm install

# 检查 Node、pnpm、依赖与默认端口（不读取或输出 API 密钥）
pnpm run check:environment

# 一键完整验收：preflight → typecheck → lint → architecture → unit → integration → acceptance → simulation → build → 隔离启动冒烟
# 报告和每步日志写入 .maoeh/acceptance/<run>/；缺少依赖时默认先执行 pnpm install --frozen-lockfile
pnpm verify

# 开发模式（watch build + dev server 并发）
pnpm dev

# 隔离启动：优先 3001/5173，端口被占用时自动改用空闲端口；强制 Mock，状态写入临时目录
pnpm start:isolated

# 分别启动
pnpm build              # 先构建所有包
pnpm --filter @maoeh/api dev    # API 服务
pnpm --filter @maoeh/web dev   # Web 控制台

# 默认地址
# Web: http://127.0.0.1:5173
# API: http://127.0.0.1:3001
```

> API 和 Web 开发服务默认仅监听本机 IPv4 回环地址；接口尚无登录认证。本机其他程序、浏览器页面或端口转发仍可能访问服务，禁止将其直接暴露到公网或不可信网络。

### 运行测试

```bash
pnpm typecheck          # 全部 33 个项目的 tsc --noEmit
pnpm lint               # ESLint 全仓
pnpm architecture:check # 架构守卫 + dependency-cruiser 全仓巡航
pnpm verify             # 一键完整验收（见上；强制 Mock，不调用真实模型）
pnpm test               # 全部测试（预览 HTTP 测试仍单独运行）
pnpm test:unit          # 仅单元测试
pnpm test:integration   # 集成测试，最后单独运行预览 HTTP 测试
pnpm test:integration:preview # 单独复查预览 HTTP 测试
pnpm test:acceptance    # 验收端运行时测试
pnpm test:simulation    # 仿真确定性 / 控制 / 恢复测试
pnpm test:e2e           # E2E：控制台完整回路（console-loop）
pnpm test:e2e:brief     # E2E：任务书 → 工作流链路（work-brief）
pnpm test:e2e:create    # E2E：建司冒烟（create-company-smoke）
```

### LLM 配置

项目默认运行在 **Mock 模式**（确定性 in-process provider，无需 API key）。

没有配置模型时，直接运行 `pnpm dev` 并打开控制台。顶栏显示「确定性演示」。如果已有 `.env`，可将 `MAOEH_LLM_MODE` 设为 `mock` 后重启。

使用 `pnpm exec vitest run tests/integration/workflow-closed-loop-http.test.ts` 可复查无密钥闭环。测试从默认模型配置启动本机 API，在临时目录完成沙盘、任务书、工作流草稿、人工确认、任务执行、人工审批和交付，并核对交付关联。

如需启用真实 LLM 调用：

```bash
cp .env.example .env
# 编辑 .env，设置：
#   MAOEH_LLM_MODE=live
#   MAOEH_LLM_API_KEY=sk-xxx
#   MAOEH_LLM_BASE_URL=https://api.deepseek.com
#   MAOEH_LLM_MODEL=deepseek-flash
```

> `.env` 已在 `.gitignore` 中，不会被提交。Mock 模式是 CI 和仿真的默认配置。`pnpm verify` 和 `pnpm start:isolated` 会强制使用 Mock，不读取或发起真实模型调用；它们也不验证浏览器 E2E、公网部署或仍处于禁用状态的 G1.3 隔离验收执行器。

### 创建公司

首次启动时系统自带一个种子公司 **Future AI Lab**（Guest Founder 所有）。
你也可以在 Web 控制台的 **Foundry** 页面创建自己的 AI 公司：输入创始人姓名 + 公司名，系统自动生成完整的 Starter Organization（CEO / CTO / CPO / Backend / Frontend / QA 六位员工）。

---

## 架构强制执行

架构约束由三层独立机制机器强制：

| 层 | 工具 | 强制内容 |
|----|------|----------|
| 依赖方向 | **dependency-cruiser**（[`.dependency-cruiser.mjs`](.dependency-cruiser.mjs)）| F1–F13 禁令 + 环禁令 |
| 导入边界 | **ESLint**（[`eslint.config.mjs`](eslint.config.mjs)）| provider SDK 单出口、`@maoeh/persistence` 白名单、`apps/web` 禁后端包 |
| 结构守卫 | **Vitest**（[`tests/architecture/`](tests/architecture/)）| Registry↔目录双向一致、迁移冻结、A4 源码扫描、A5 结构启发式 |

CI 顺序固定为 **typecheck → lint → architecture → unit → integration → acceptance → simulation**，见 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)。本地 `pnpm verify` 在此之外还执行构建、隔离启动冒烟与报告落盘。

---

## 反退化检查清单

每个里程碑结束时逐条核对。任一条不通过即为**架构回退**：

- [ ] **无任务存活测试** —— 清空所有 Task 后，系统仍能输出组织架构、员工状态、日报与关系网
- [ ] **无匿名 LLM** —— 不存在可绕过 `ActorContext` 调用 LLM 的公开 API
- [ ] **无越权副作用** —— 所有副作用经过 `AuthzService.can()`，单测覆盖拒绝路径
- [ ] **无 Agent 间 RPC** —— `Agent` 类型上不存在指向另一个 `Agent` 的方法
- [ ] **可回放** —— `replay(0, now)` 能重建出与当前一致的读模型
- [ ] **工作流可偏离** —— Agent 能提出改步 / 退回 / 升级请求，且被内核记录而非静默忽略
- [ ] **记忆可追溯** —— 每条长期记忆都能回答"我在哪条事件上学到的"
- [ ] **人类可解释** —— 界面上任意组织状态都能一键跳到导致它的事件链

---

## 可复现的演示路径

1. 按「快速开始」安装依赖并运行环境自检；启动后确认顶部显示**模拟推理**。已有 `.env` 或环境变量可能覆盖默认模式，应以实际配置和控制台状态为准。
2. 在「需求规划」输入需求，补充受众、交付物、可检查的验收标准和所需能力，回答阻塞问题并确认需求。
3. 生成编排草案，在画布检查负责人、依赖和验收标准，再由人类确认执行。
4. 在任务和协作剧场查看 Agent 的提交、工作流事件及状态；在交付审批中查看报告和文件内容，由人类作出决策。
5. 在运行时页面查看本次进程中的模型用量。Mock 模式不计为真实 Token；真实模式的统计仅包含服务商报告的部分，不是账单。

模拟模式的 Agent 输出用于演示工作流，不能证明交付功能正确。QA 报告的通过结论是自述；失败、无效或缺失的 QA 结论会阻止新生成业务工作流进入审批，但独立浏览器测试和自动返工尚未实现。**不要为复现而在宿主机启动 AI 生成的交付程序。**

历史真实模型验收只证明[对应日期、环境和测试范围](docs/competition/M3_END_TO_END_ACCEPTANCE.md)；记忆改变决策、反事实分叉、真实用户成效等需要各自的独立证据，不由该记录自动证明。

---

## 路线图 · 向 HAI 3.0 主动协作演进

```
HAI 1.0 被动响应 · 工具型智能体
─────────────────────────────────
v0.1 · 活着的公司   ← 当前
  6 员工 · 组织内核 + Agent 运行时 + 记忆 + 权限 + 流程 + 决策 + 观测
  需求 → 发布七阶段闭环落地（M1.x / M2.x / M3.1–M3.9，2026-11 全链路验收通过）
  人类作为"董事会"——看见、审批、注入事件
        ↓

HAI 2.0 辅助决策 · 辅助型智能体
─────────────────────────────────
v0.2 · 会长大的公司
  招聘 / 晋升 / 转岗 · 组织变革决策 · 完整会议引擎 · 组织健康度仪表盘
v0.3 · 有压力的公司
  预算硬约束 · 内部计价 · 文化偏置 · 成本-绩效闭环
v0.4 · 会干活的公司
  代码沙箱 · CI 集成 · 文档产出 · sideEffect/idempotent 契约
        ↓

HAI 3.0 主动协作 · 协同型智能体
─────────────────────────────────
v0.5 · 有人的公司
  冲突 · 联盟 · 谈判 · 调解（全透明观察）
  ★ 人类可作为 kind: human 的组织成员占据岗位，与 AI 同事同级协作
v1.0 · 可实验的平台
  时间旅行 + 反事实实验 · 插件生态 · SDK
  ★ 数字孪生成熟：在镜像上分叉世界线，对比不同决策下组织演化
        ↓

v1.x · 有市场的生态
  多公司竞争 · 数字孪生组织 · 开放数据集
  ★ 组织间群智主动协同（不是一个大公司，是多个公司在市场中互动）
```

### 项目红线（永远不做）

| 不做 | 理由 |
|------|------|
| 变成通用工作流编排引擎（对标 n8n / Zapier） | 那会把"组织"降格成"流程图"，正是本项目要反对的 |
| 让 LLM 直接产生副作用（不加授权闸门） | 摧毁 A4 公理与全部审计价值 |
| 用隐藏状态驱动行为 | 违反 Human Observation 原则 |
| 自动扩编 / 自动优化组织结构 | 组织变革必须是"被决策的"，否则退化为调度器 |
| 语音 / 多模态 | 与"组织仿真"核心命题无关 |

> 一个会自己优化自己的组织结构、不需要任何人拍板的系统，就不再是"公司仿真"，而是一个优化器——它可能很高效，但**不再能回答"组织是如何运作的"**。本项目的价值在于**理解**，不在于**最优**。

---

## 架构文档

完整设计见 [`docs/architecture/`](docs/architecture/)（文档索引与权威级别：[`docs/architecture/README.md`](docs/architecture/README.md)）。文档本身即**开发契约**。

| 文档 | 内容 |
|------|------|
| [ARCHITECTURE-BASELINE](docs/architecture/ARCHITECTURE-BASELINE.md) | **冻结基线（最高权威）**：17 节架构契约 + Architecture Change Process |
| [Package Registry](docs/architecture/package-registry.md) | 29 包 + 4 应用命名裁定、职责、公共 API、允许/禁止依赖、层归属 |
| [Dependency Graph](docs/architecture/dependency-graph.md) | 六层依赖方向、F1–F13 禁令、机器强制配置设计 |
| [01-overview](docs/architecture/01-overview.md) | 五条公理、分层架构、命令/事件双通路、部署拓扑 |
| [02-modules](docs/architecture/02-modules.md) | 核心模块职责边界、依赖方向硬规则、TypeScript 接口契约 |
| [03-data-model](docs/architecture/03-data-model.md) | 组织实体、关系模型、权限模型、记忆模型、事件模型 |
| [04-agent-lifecycle](docs/architecture/04-agent-lifecycle.md) | 两层状态模型、六阶段装配流水线、封闭 Action Space |
| [05-runtime](docs/architecture/05-runtime.md) | 10 阶段认知循环、授权闸门、检查点与幂等恢复 |
| [06-mvp-scope](docs/architecture/06-mvp-scope.md) | 范围/不做清单、技术选型、8 周里程碑、12 条验收标准 |
| [07-roadmap](docs/architecture/07-roadmap.md) | 组织演化、文化、多公司市场、工具生态、项目红线 |
| [08-adr](docs/architecture/08-adr.md) | 关键架构决策 + 理由 + 备选方案 + 复审触发条件 |
| [M1.0](docs/architecture/M1.0-organization-control-plane.md) · [M1.4](docs/architecture/M1.4-collaborative-work-orchestration.md) · [M1.5](docs/architecture/M1.5-identity-company-ownership.md) · [M1.6](docs/architecture/M1.6-position-authoring-capability-workflows.md) · [M1.7](docs/architecture/M1.7-llm-provider-config.md) · [M1.8](docs/architecture/M1.8-assignment-override-canvas.md) | M1.x 实现契约：控制平面 / 任务书编排 / 身份与公司所有权 / 岗位作者化与能力工作流生成 / LLM 接入与配置 / 改派画布 |
| [M2.0-network-canvas-delivery-preview](docs/architecture/M2.0-network-canvas-delivery-preview.md) | 协同网络画布、3D 点缀、游戏/文档交付物预览的实现契约与验收 |
| [M2.1-assignment-studio-delivery-package](docs/architecture/M2.1-assignment-studio-delivery-package.md) | 暗色改派工作室、交付包（游戏 / 文档 / 3D / 文件 / ZIP）的实现契约与验收 |
| [M2.2](docs/architecture/M2.2-project-workspace-navigation.md) · [M2.3](docs/architecture/M2.3-preview-type-truth.md) · [M2.4](docs/architecture/M2.4-multi-agent-resilience-bilingual.md) | M2.x：项目与审批门 / 预览类型真相 / 多 Agent 韧性 + 双语文档交付 |
| [M3.1](docs/architecture/M3.1-collaboration-event-protocol.md) · [M3.2](docs/architecture/M3.2-collaboration-theater.md) · [M3.3](docs/architecture/M3.3-requirements-orchestration.md) · [M3.4](docs/architecture/M3.4-plan-canvas-confirmation.md) · [M3.5](docs/architecture/M3.5-plan-execution.md) · [M3.6](docs/architecture/M3.6-delivery-approval.md) · [M3.7](docs/architecture/M3.7-promotion.md) · [M3.8](docs/architecture/M3.8-publication.md) · [M3.9](docs/architecture/M3.9-observability-events.md) | M3.x 实现契约：统一协作事件协议 / 协作剧场（SSE）/ 需求沙盘与编排 / 调整画布与人工确认 / 任务实施 / 交付审批 / 推广 / 发布 / 可观测性收尾 |

> 验收报告与里程碑证据见 [`docs/competition/`](docs/competition/)（M2/M3 最终验收、七阶段全链路验收等，仅作历史证据，不是产品文档）。

---

## 许可证

[MIT](LICENSE) · Copyright (c) 2025–2026 MAOEH Contributors
