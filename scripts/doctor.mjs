import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requiredPnpm = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).packageManager.replace(/^pnpm@/, '');

/** The doctor binds localhost only; it does not connect to or stop existing services. */
export async function probePort(port) {
  return new Promise((done) => {
    const server = createServer();
    server.once('error', (error) => done(error.code === 'EADDRINUSE' ? 'occupied' : 'unknown'));
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => server.close(() => done('available')));
  });
}

export function reportFromFacts(facts) {
  const checks = [];
  const add = (id, status, message, action = null) => checks.push({ id, status, message, action });
  const major = Number(String(facts.nodeVersion).split('.')[0]);
  add('node', Number.isInteger(major) && major >= 22 ? 'pass' : 'fail',
    `Node.js ${facts.nodeVersion}（需要 22 或更高版本）`, '安装 Node.js 22 或更高版本。');
  if (facts.pnpmVersion === null) add('pnpm', 'warn', '无法确认 pnpm 版本。', '使用 pnpm run check:environment 运行本检查。');
  else add('pnpm', facts.pnpmVersion === facts.requiredPnpm ? 'pass' : 'fail',
    `pnpm ${facts.pnpmVersion}（项目要求 ${facts.requiredPnpm}）`, `使用 pnpm ${facts.requiredPnpm}。`);
  add('workspace', facts.workspacePresent ? 'pass' : 'fail', facts.workspacePresent ? '工作区文件完整。' : '缺少工作区文件。', '检查项目是否完整克隆。');
  add('dependencies', facts.dependenciesPresent ? 'pass' : 'fail', facts.dependenciesPresent ? '检测到本地依赖。' : '本地依赖不完整。', '在项目根目录执行 pnpm install --frozen-lockfile。');
  for (const [name, port] of Object.entries(facts.ports)) {
    add(`port-${name}`, port.state === 'available' ? 'pass' : 'warn',
      `${name} 端口 ${port.number}：${port.state === 'available' ? '可用' : port.state === 'occupied' ? '已占用' : '无法检查'}`,
      '确认是否已有服务运行；不要直接终止未知进程。');
  }
  add('model', 'warn', facts.envFilePresent
    ? '检测到 .env；未读取内容。实际模型模式请查看启动后的控制台。'
    : facts.inheritedModelMode === 'mock' || facts.inheritedModelMode === 'live'
      ? `当前进程设置了 ${facts.inheritedModelMode === 'mock' ? '模拟' : '真实模型'}模式；启动后请在控制台确认。`
      : facts.inheritedModelMode === null
        ? '未检测到 .env 或模式环境变量；默认使用模拟模式。'
        : '模型模式环境变量未识别；启动前请检查配置。',
    '本检查不读取或输出密钥，不验证真实模型连接。');
  return { ok: checks.every((check) => check.status !== 'fail'), checks };
}

export async function collectFacts() {
  const agent = process.env.npm_config_user_agent ?? '';
  const pnpmVersion = /(?:^|\s)pnpm\/(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/u.exec(agent)?.[1] ?? null;
  const apiPort = Number(process.env.PORT ?? 3001);
  const ports = {};
  for (const [name, number] of [['API', apiPort], ['Web', 5173]]) {
    ports[name] = { number, state: Number.isInteger(number) && number > 0 && number <= 65535 ? await probePort(number) : 'unknown' };
  }
  return {
    nodeVersion: process.versions.node, pnpmVersion, requiredPnpm,
    workspacePresent: ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'apps/api/package.json', 'apps/web/package.json'].every((path) => existsSync(join(root, path))),
    dependenciesPresent: ['node_modules/.modules.yaml', 'node_modules/typescript', 'apps/web/node_modules/vite'].every((path) => existsSync(join(root, path))),
    envFilePresent: existsSync(join(root, '.env')),
    inheritedModelMode: process.env.MAOEH_LLM_MODE ?? null,
    ports,
  };
}

async function main() {
  const report = reportFromFacts(await collectFacts());
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('MAOEH 环境自检');
    for (const check of report.checks) {
      console.log(`[${check.status.toUpperCase()}] ${check.message}`);
      if (check.status !== 'pass' && check.action !== null) console.log(`       ${check.action}`);
    }
    console.log(report.ok ? '检查完成。' : '请先解决失败项。');
  }
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
