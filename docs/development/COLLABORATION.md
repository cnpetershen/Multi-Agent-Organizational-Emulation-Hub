# DSH / Codex 协同开发规则

> 生效范围：本仓库内的所有人工作业（DSH、Codex 及人类协作者）。
> 本文件与根目录 [`AGENTS.md`](../../AGENTS.md) 中的强制规则配合使用。

## 1. 唯一正式基线

- GitHub 仓库 `cnpetershen/Multi-Agent-Organizational-Emulation-Hub` 的 `main` 分支是唯一正式基线。
- 判断最新基线的唯一依据是 `git fetch origin main` 后的 `origin/main`；本地任何分支或工作区都只是工作副本，不能替代 `origin/main`。
- 所有成果通过 Git 提交、分支、合并和推送同步，禁止用文件复制、压缩包解压或手工覆盖的方式在 DSH 与 Codex 之间传递代码和文档。
- 不得改写已经推送到 `origin/main` 的历史；不得用本地旧基线覆盖远端更新。

## 2. 工作区职责

| 角色 | 工作区 | 分支 | 职责 |
| --- | --- | --- | --- |
| DSH | 原项目工作区 | `main` | 持续开发、串行集成与推送 |
| Codex | 独立 Git Worktree | `codex/<topic>` | 审计、专项修复、验证 |

- DSH 在原项目工作区工作，不得进入或修改 Codex 的 Worktree。
- Codex 必须使用独立 Worktree（位于仓库之外，例如用户目录下的 `.codex/worktrees/<task>/maoeh`），不得修改 DSH 原项目工作区或其他协作者的 Worktree。
- 同一个 Worktree 同一时间只允许一个写入方。开始工作前先确认没有其他协作者正在同一工作区修改文件。
- 工作区、分支和 Worktree 在操作前先用 `git worktree list`、`git branch -vv`、`git status --short` 检查；不得删除、移动或强制切换其他协作者使用的 Worktree、分支或未提交成果。
- 不要用 `git switch`、`git checkout`、`git reset` 等方式去改变其他 Worktree 的分支状态。

## 3. 每次开发前同步最新 main

### DSH（原项目工作区）

```bash
git status --short
git fetch origin main
git rev-parse HEAD origin/main
git merge --ff-only origin/main
```

- 工作区仍有未提交修改时，先确认归属并保存：在获得协调后提交到临时分支，或使用带说明的 `git stash push -m "..."`。不得直接丢弃、覆盖或清理未提交成果。
- 只有 `git merge --ff-only origin/main` 成功，才能开始新工作；无法快进时暂停并协调，不要用强推、重置或覆盖解决。
- 同步完成后重新确认 `HEAD` 与 `origin/main` 的关系，再从最新的 `main` 开始本项工作。

### Codex（独立 Worktree）

```bash
git status --short
git fetch origin main
git rev-parse HEAD origin/main
# 仅对本任务自己的、尚未推送的分支执行
git rebase origin/main
```

- 新建审计/修复 Worktree 时，从最新 `origin/main` 创建：`git worktree add <独立路径> -b codex/<topic> origin/main`。
- 只允许 rebase 本任务自己的、尚未推送的提交。已经推送或被其他协作者使用的分支不得自行改写历史。
- rebase 冲突或基线不一致时立即暂停，不自行解决“谁覆盖谁”的问题。

## 4. 每项工作的完成标准

每一项独立工作完成后，必须按顺序完成：

1. **测试**：至少运行与改动直接相关的测试；涉及代码或共享核心时，运行 `pnpm typecheck`、`pnpm lint`、相关单元/集成测试。准备进入 `main` 的变更应按 CI 标准验证，至少覆盖现有 CI 的主要检查（`pnpm typecheck`、`pnpm lint`、`pnpm architecture:check`、`pnpm test:unit`、`pnpm test:integration`，或项目当前 CI 等价命令）。纯文档变更至少运行 `git diff --check` 并核对文档中的路径与命令；如改动涉及脚本或配置，必须运行对应验证。测试失败时不得提交为完成状态。
2. **Commit**：只提交本项预期文件，提交信息清晰说明改动与测试结果；不得夹带其他 Worktree 的未提交文件、未跟踪产物、密钥或临时文件。
3. **Push**：推送前再次 `git fetch origin main`，确认远端没有新的 `main` 提交且当前提交可以正常快进；只使用普通 Git 推送，不得使用 `--force`、`--force-with-lease`、`+refspec`、`--mirror` 或删除远端引用的参数。

### 推送分工与串行化

- DSH 在原工作区完成、测试并提交后，在持有 `main` 推送窗口的前提下推送 `origin main`。
- Codex 完成、测试并提交后，先推送自己的 `codex/<topic>` 分支并通知 DSH；需要进入 `main` 时，由双方协调一个单一集成窗口，验证后以快进或经审查的合并方式集成，再推送 `main`。
- **任何时刻只允许一方推送 `main`。** 推送前必须确认另一方没有同时向 `main` 推送，且 `origin/main` 没有在本项工作期间被推进。
- 如果远端 `main` 已经前进导致本地无法快进或推送被拒绝：立刻停止，不要强推或覆盖；重新 `fetch`，记录 `HEAD`、`origin/main` 和相关提交号，协调后再把本项未推送的提交重放到最新基线上并重新测试。

## 5. 冲突与异常处理

出现以下任一情况，立即暂停并协调：

- 工作区出现非自己造成的未提交修改、未跟踪文件或脏状态；
- `merge --ff-only`、`rebase` 或 `push` 因非快进、冲突或权限失败；
- `origin/main` 在本项工作期间发生变化；
- 双方修改了同一文件、同一 Worktree、同一分支，或无法判断某项成果的归属；
- 需要覆盖、删除或强制更新任何人的文件、提交、分支、stash、标签或 Worktree。

处理要求：

- 保留现场：记录 `git status --short`、`git log --oneline --decorate -5`、`git rev-parse HEAD origin/main`，并保存未提交成果。
- 禁止使用 `git push --force`、`git push --force-with-lease`、`git reset --hard`、`git clean -fd`、`git checkout -- .`、`git restore` 清空他人改动、`git worktree remove --force` 等会丢弃成果的操作。
- 未经协调不得自行删除分支、stash、Worktree，也不得在冲突时擅自选择“保留我方”或“覆盖对方”。
- 只有在双方确认基线、冲突文件和解决方式后，才继续同步、测试和推送。

## 6. 协作检查清单

开始前：

- [ ] 已运行 `git fetch origin main` 并确认基线为最新 `origin/main`
- [ ] 当前工作区状态干净，且未占用他人的工作区/分支/Worktree
- [ ] 已明确本项工作范围、测试方式和提交归属

完成后：

- [ ] 相关测试已通过，失败项已处理并记录
- [ ] 只提交了本项预期文件，提交信息完整
- [ ] 推送前已再次确认 `origin/main` 未前进
- [ ] 已按分工推送（DSH 推送 `main`，Codex 推送 `codex/<topic>` 分支；`main` 集成遵守串行窗口）
- [ ] 已向另一方同步基线提交号、改动提交号和测试结果

遇到异常时，不继续开发，不覆盖，先协调。
