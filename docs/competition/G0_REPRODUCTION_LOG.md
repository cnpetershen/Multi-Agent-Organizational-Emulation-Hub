# 干净克隆复现记录

## 本次范围

- 日期：2026-12-13（Asia/Shanghai）。
- 来源：GitHub 的 `codex/national-final`，提交 `a7e09ca1ecc98c0b07be7c5b2cf426251ff8bf64`。
- 环境：Windows，Node.js `v22.22.0`，pnpm `9.15.9`；在本机新目录克隆，非全新操作系统或容器。
- 安装复用了本机 pnpm 缓存；没有测试空缓存安装。克隆及检查后 Git 跟踪文件状态干净。

| 操作 | 结果 | 范围 |
| --- | --- | --- |
| `git clone --single-branch --branch codex/national-final …` | 通过 | 从 GitHub 克隆，HEAD 为上述提交 |
| `pnpm install --frozen-lockfile` | 通过 | 34 个工作区项目；219 个包从本机缓存复用 |
| `pnpm typecheck` | 通过 | 53/53 项任务成功，其中包含依赖构建；缓存命中 0 |
| `pnpm test:unit` | 通过 | 142 个测试文件、1194 项测试 |
| `pnpm exec vitest run tests/integration/loopback-security.test.ts` | 通过 | 实际启动 API 与 Vite，验证本机绑定及 Web 到 API 的代理；1 项测试 |
| `pnpm run check:environment` | 通过并有提示 | Node、pnpm、依赖和默认端口检查通过；未检测到 `.env` 或模型模式环境变量，提示默认模拟模式 |

启动测试显式使用模拟模型、内存事件和临时规划/沙盘目录，结束后关闭服务。它验证的是最小启动及代理，不等同于运行 `pnpm dev` 的完整人工演示，也不证明真实模型、自动验收或浏览器业务闭环已通过。没有执行交付物中的程序。

## 复现方法

在新目录克隆本仓库的 `codex/national-final`，切换到上述提交，然后依次运行表中的安装、类型检查、单元测试和本机启动测试。若要复查后续提交，应重新记录提交哈希与结果；本记录不自动适用于之后的版本。

本次未验证其他操作系统、空缓存安装、全量集成测试、真实模型调用、外网部署或用户试点。端口和网络状态会变化；服务没有登录认证，不应暴露到公网或不可信网络。
