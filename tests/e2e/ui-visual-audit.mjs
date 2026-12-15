/**
 * UI visual audit: seed an isolated API with realistic product data, drive the built console
 * through all 19 pages at desktop / tablet / phone widths, and record screenshots plus
 * machine-readable checks (overflow, clipped text, overlapping text, contrast, console errors).
 *
 * Usage:
 *   node tests/e2e/ui-visual-audit.mjs --out docs/ui/evidence/after
 *
 * The API uses mock inference, an in-memory ownership file, a throw-away event log and a
 * throw-away local state directory. Nothing in the operator's real company or state is read or
 * written. The browser uses a fresh profile, so the company gate is exercised as well.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { enterConsole } from './gate.mjs';

const root = path.resolve(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
if (outIndex === -1 || args[outIndex + 1] === undefined) {
  console.error('Usage: node tests/e2e/ui-visual-audit.mjs --out <dir>');
  process.exit(2);
}
const outDir = path.resolve(process.cwd(), args[outIndex + 1]);
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone', width: 390, height: 844 },
];
const PAGES = [
  ['Overview', '总览'],
  ['Network', '协同网络'],
  ['Agents', 'Agent'],
  ['Deliverables', '交付成果'],
  ['Planning', '规划台'],
  ['PlanCanvas', '调整画布'],
  ['Tasks', '任务'],
  ['Workflows', '工作流'],
  ['Canvas', '改派画布'],
  ['Approvals', '审批'],
  ['DeliveryApproval', '交付审批'],
  ['Promotion', '推广'],
  ['Publication', '发布'],
  ['Communications', '沟通'],
  ['Theater', '协作剧场'],
  ['Runtime', '运行时'],
  ['Events', '事件'],
];
const RESULTS_TITLE = '成果交付中心';
const FIND_EDGE = () =>
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].find((candidate) => existsSync(candidate));
const browserPath = FIND_EDGE();
if (browserPath === undefined) throw new Error('Chrome or Edge executable not found');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pickBindablePort(preferred) {
  for (let port = preferred; port < preferred + 800; port += 1) {
    const bindable = await new Promise((resolve) => {
      const probe = net.createServer();
      probe.once('error', () => resolve(false));
      probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
    });
    if (bindable) return port;
  }
  throw new Error(`no bindable port near ${String(preferred)}`);
}

const apiPort = await pickBindablePort(3321);
const webPort = await pickBindablePort(4321);
let cdpPort = await pickBindablePort(9466);
while (cdpPort === apiPort || cdpPort === webPort) cdpPort = await pickBindablePort(cdpPort + 1);
const stateDir = mkdtempSync(path.join(tmpdir(), 'maoeh-ui-audit-'));
const profileDir = mkdtempSync(path.join(tmpdir(), 'maoeh-ui-profile-'));
const base = `http://127.0.0.1:${String(apiPort)}`;
const url = `http://127.0.0.1:${String(webPort)}/`;

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      const pending = this.pending.get(message.id);
      if (pending === undefined) return;
      this.pending.delete(message.id);
      if (message.error !== undefined) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
  }
  static async connect(wsUrl) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        const socket = new WebSocket(wsUrl);
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('connect timeout')), 1000);
          socket.addEventListener('open', () => {
            clearTimeout(timer);
            resolve();
          });
          socket.addEventListener('error', () => {
            clearTimeout(timer);
            reject(new Error('connect failed'));
          });
        });
        return new Cdp(socket);
      } catch {
        await sleep(100);
      }
    }
    throw new Error('timed out connecting to browser CDP');
  }
  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails !== undefined) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async waitFor(expression, label, attempts = 160) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if ((await this.evaluate(expression)) === true) return;
      await sleep(200);
    }
    throw new Error(`timed out waiting for ${label}`);
  }
  close() {
    this.socket.close();
  }
}

async function waitHttp(target, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(3000) });
      await response.arrayBuffer();
      if (response.ok) return;
    } catch {
      /* not ready */
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${target}`);
    await sleep(200);
  }
}

const stopTree = (child) => {
  if (child === undefined || child === null || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
};

function httpJson(pathname, init) {
  return fetch(`${base}${pathname}`, {
    ...init,
    headers: { 'content-type': 'application/json', connection: 'close', ...(init?.headers ?? {}) },
  }).then(async (response) => {
    const text = await response.text();
    let body;
    try {
      body = text === '' ? {} : JSON.parse(text);
    } catch {
      body = { raw: text };
    }
    return { status: response.status, body };
  });
}
const getJson = (pathname) => httpJson(pathname);
const postJson = (pathname, body) =>
  httpJson(pathname, { method: 'POST', body: JSON.stringify(body ?? {}) });
const putJson = (pathname, body) =>
  httpJson(pathname, { method: 'PUT', body: JSON.stringify(body ?? {}) });

async function tickOnce() {
  const response = await fetch(`${base}/api/tick`, { method: 'POST', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`tick failed: ${String(response.status)}`);
  await response.arrayBuffer();
}

async function waitForTicks(label, read, maxTicks = 240) {
  for (let index = 0; index < maxTicks; index += 1) {
    const value = await read();
    if (value !== null && value !== undefined) return value;
    await tickOnce();
    await sleep(5);
  }
  throw new Error(`timed out waiting for ${label}`);
}

/**
 * One confirmed plan executed through the real kernel / workflow engine / task system until
 * the M3.6 delivery approval gate opens. The same HTTP chain the M3.5 integration test uses.
 */
async function seedPlanExecution(goal, title, label) {
  const analyzed = await postJson('/api/requirements/analyze', { goal });
  if (analyzed.status >= 400) throw new Error(`analyze failed: ${JSON.stringify(analyzed.body)}`);
  const requirementId = String(analyzed.body.requirementId);
  const answers = {};
  for (const question of analyzed.body.clarifications ?? []) {
    if (question.blocking === true) {
      answers[String(question.id)] = '按 20 人设计咨询公司周报场景执行，使用真实组织成员，保留历史记录。';
    }
  }
  const updated = await putJson(`/api/requirements/${encodeURIComponent(requirementId)}`, {
    baseVersion: 1,
    patch: {
      title,
      background: '20 人设计咨询公司；管理层每周需要汇总项目进展。',
      audience: ['管理层'],
      constraints: ['保留历史记录'],
      inScope: ['周报填写', '自动汇总', '历史查询'],
      outOfScope: ['绩效考核'],
      deliverables: ['可运行的周报生成器（前后端）', '验收报告'],
      acceptanceCriteria: ['员工可提交项目进展', '系统生成管理层周报'],
      requiredCapabilities: ['technical_design', 'implementation', 'testing'],
      answers,
    },
  });
  if (updated.status >= 400) throw new Error(`requirement update failed: ${JSON.stringify(updated.body)}`);
  const confirmedReq = await postJson(`/api/requirements/${encodeURIComponent(requirementId)}/confirm`, {
    version: updated.body.version,
    answers,
    acknowledgeInferred: true,
  });
  if (confirmedReq.status >= 400) throw new Error(`requirement confirm failed: ${JSON.stringify(confirmedReq.body)}`);
  const orchestration = await postJson('/api/orchestrations', {
    requirementId,
    version: confirmedReq.body.version,
  });
  if (orchestration.status >= 400) throw new Error(`orchestration failed: ${JSON.stringify(orchestration.body)}`);
  const plan = await postJson('/api/plans', { orchestrationId: orchestration.body.orchestrationId });
  if (plan.status >= 400) throw new Error(`plan failed: ${JSON.stringify(plan.body)}`);
  const planId = String(plan.body.planId);
  const confirmed = await postJson(`/api/plans/${encodeURIComponent(planId)}/confirm`, {
    baseVersion: plan.body.version,
    note: `UI visual audit — ${label}`,
  });
  if (confirmed.status >= 400) throw new Error(`plan confirm failed: ${JSON.stringify(confirmed.body)}`);
  const started = await postJson(`/api/plans/${encodeURIComponent(planId)}/start`, {
    baseVersion: confirmed.body.version,
  });
  if (started.status >= 400) throw new Error(`plan start failed: ${JSON.stringify(started.body)}`);
  const executionId = String(started.body.executionId);
  const execution = await waitForTicks(`${label} awaiting approval`, async () => {
    const current = await getJson(`/api/executions/${encodeURIComponent(executionId)}`);
    return current.body.status === 'awaiting_approval' ? current.body : null;
  }, 240);
  return { planId, requirementId, executionId, execution };
}

async function seed() {
  // A sandbox brief gives the Delivery workspace a real project (and the Planning/nav pages a
  // record to read) without starting execution.
  const started = await postJson('/api/sandbox/session', {
    topic: '开发一个面向高校的课程实验平台，需要产品需求、技术设计、实现和测试。',
    rounds: 1,
  });
  if (started.status >= 400) throw new Error(`sandbox session failed: ${JSON.stringify(started.body)}`);
  const sessionId = String(started.body.sessionId);
  const submitted = await postJson(`/api/sandbox/sessions/${encodeURIComponent(sessionId)}/brief`, {
    confirm: true,
  });
  if (submitted.status >= 400) throw new Error(`sandbox brief failed: ${JSON.stringify(submitted.body)}`);
  await waitForTicks('sandbox draft workflow', async () => {
    const workflows = await getJson('/api/workflows');
    const list = Array.isArray(workflows.body) ? workflows.body : [];
    return list.find((entry) => entry.draft === true) ?? null;
  }, 240);

  // Execution A stays at the open delivery-approval gate: it is the evidence the M3.6 page shows.
  const pending = await seedPlanExecution(
    '为一家 20 人的设计咨询公司做团队周报生成器：员工每周填写项目进展，系统汇总成管理层周报，并保留历史记录。',
    '设计咨询公司周报生成器',
    'pending evidence',
  );

  const firstTask = (pending.execution.tasks ?? []).find((task) => task.taskId !== undefined);
  const snapshot = await getJson('/api/snapshot');
  return {
    sessionId,
    taskId: firstTask === undefined ? null : String(firstTask.taskId),
    executionId: pending.executionId,
    requirementId: pending.requirementId,
    planId: pending.planId,
    companyId: String(snapshot.body.company?.id ?? ''),
    simTime: snapshot.body.simulation?.simTime ?? 0,
  };
}

async function pauseRuntime(companyId, simTime) {
  const commandId = `ui-audit-pause-${String(Date.now())}`;
  const response = await postJson('/api/command', {
    commandId,
    commandType: 'Simulation.Pause',
    actor: { operatorId: 'ceo-alex', displayName: 'Alex', positionId: 'ceo', kind: 'human' },
    target: { targetType: 'simulation', targetId: companyId },
    reason: 'freeze runtime for deterministic UI visual audit',
    correlationId: commandId,
    causationId: null,
    createdAtSim: simTime,
  });
  if (response.status >= 400) console.warn(`pause command returned ${String(response.status)}`);
}

const COLLECT_METRICS = `(() => {
  const visible = (el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    let n = el;
    while (n !== null && n !== document.documentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
      n = n.parentElement;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0.5 && rect.height > 0.5;
  };
  const parseColor = (value) => {
    const match = String(value).match(/rgba?\\(([^)]+)\\)/);
    if (match === null) return null;
    const parts = match[1].split(',').map((part) => Number.parseFloat(part));
    if (parts.length < 3 || parts.some((part) => Number.isNaN(part))) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const blend = (front, back) => ({
    r: front.r * front.a + back.r * (1 - front.a),
    g: front.g * front.a + back.g * (1 - front.a),
    b: front.b * front.a + back.b * (1 - front.a),
    a: 1,
  });
  const channel = (value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance = (color) => 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  const contrast = (a, b) => {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const selectorOf = (el) => {
    if (el === null) return '(none)';
    const tag = el.tagName.toLowerCase();
    const id = el.id === '' ? '' : '#' + el.id;
    const classes = [...el.classList].slice(0, 3).map((name) => '.' + name).join('');
    return tag + id + classes;
  };
  const backgroundOf = (el) => {
    const layers = [];
    let node = el;
    let gradient = false;
    while (node !== null) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== undefined && style.backgroundImage !== 'none') gradient = true;
      const color = parseColor(style.backgroundColor);
      if (color !== null && color.a > 0) layers.push(color);
      node = node.parentElement;
    }
    const rootStyle = getComputedStyle(document.body);
    const rootColor = parseColor(rootStyle.backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
    let result = rootColor.a > 0 ? { r: rootColor.r, g: rootColor.g, b: rootColor.b, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    for (let index = layers.length - 1; index >= 0; index -= 1) result = blend(layers[index], result);
    return { color: result, gradient };
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  const seen = new Set();
  let node = walker.nextNode();
  while (node !== null) {
    const text = (node.textContent ?? '').trim();
    const parent = node.parentElement;
    if (text !== '' && parent !== null && !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TITLE', 'OPTION'].includes(parent.tagName) && visible(parent)) {
      nodes.push({ node, parent, text });
    }
    node = walker.nextNode();
  }
  const failures = [];
  const lowRatio = [];
  const skipTree = new Set(['HTML', 'BODY', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TITLE', 'OPTION']);
  for (const entry of nodes) {
    if (entry.parent.closest('svg') !== null) continue;
    const key = entry.parent;
    if (seen.has(key)) continue;
    seen.add(key);
    const style = getComputedStyle(entry.parent);
    const fg = parseColor(style.color);
    if (fg === null) continue;
    const bg = backgroundOf(entry.parent);
    const composedFg = blend(fg, bg.color);
    const ratio = contrast(composedFg, bg.color);
    const fontSize = Number.parseFloat(style.fontSize);
    const weight = Number.parseInt(style.fontWeight, 10) || 400;
    const large = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
    const required = large ? 3 : 4.5;
    const item = {
      selector: selectorOf(entry.parent),
      text: entry.text.replace(/\\s+/g, ' ').slice(0, 80),
      ratio: Number(ratio.toFixed(2)),
      required,
      fontSize,
      weight,
      fg: style.color,
      bg: 'rgb(' + Math.round(bg.color.r) + ',' + Math.round(bg.color.g) + ',' + Math.round(bg.color.b) + ')',
      gradient: bg.gradient,
    };
    if (ratio < required - 0.05) {
      failures.push(item);
      lowRatio.push(item);
    }
  }
  lowRatio.sort((a, b) => a.ratio - b.ratio);

  // The visible part of a text line: every scrolling/clipping ancestor trims it, so text in a
  // closed drawer, a scrollable evidence preview or a clipped sidebar cannot count as an overlap.
  const clipOf = (start) => {
    let clip = {
      left: 0,
      top: 0,
      right: document.documentElement.scrollWidth,
      bottom: document.documentElement.scrollHeight,
    };
    let node = start;
    while (node !== null && node !== document.documentElement) {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (style.overflowX !== 'visible') {
        clip = { ...clip, left: Math.max(clip.left, box.left), right: Math.min(clip.right, box.right) };
      }
      if (style.overflowY !== 'visible') {
        clip = { ...clip, top: Math.max(clip.top, box.top), bottom: Math.min(clip.bottom, box.bottom) };
      }
      node = node.parentElement;
    }
    return clip;
  };
  const clippedRect = (rect, clip) => {
    const left = Math.max(rect.left, clip.left);
    const top = Math.max(rect.top, clip.top);
    const right = Math.min(rect.right, clip.right);
    const bottom = Math.min(rect.bottom, clip.bottom);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };

  // Text-node line boxes that overlap across unrelated elements.
  const textRects = [];
  for (const entry of nodes) {
    if (entry.parent.closest('svg') !== null) continue;
    const range = document.createRange();
    range.selectNodeContents(entry.node);
    const clip = clipOf(entry.parent);
    const rects = [...range.getClientRects()]
      .map((rect) => clippedRect(rect, clip))
      .filter((rect) => rect.width > 1 && rect.height > 1);
    for (const rect of rects) {
      textRects.push({
        parent: entry.parent,
        text: entry.text.replace(/\\s+/g, ' ').slice(0, 60),
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      });
    }
  }
  const overlaps = [];
  const related = (a, b) => a === b || a.contains(b) || b.contains(a);
  for (let i = 0; i < textRects.length; i += 1) {
    for (let j = i + 1; j < textRects.length; j += 1) {
      const a = textRects[i];
      const b = textRects[j];
      if (related(a.parent, b.parent)) continue;
      const left = Math.max(a.rect.left, b.rect.left);
      const right = Math.min(a.rect.right, b.rect.right);
      const top = Math.max(a.rect.top, b.rect.top);
      const bottom = Math.min(a.rect.bottom, b.rect.bottom);
      if (right - left <= 2 || bottom - top <= 2) continue;
      const area = (right - left) * (bottom - top);
      const minArea = Math.min(
        (a.rect.right - a.rect.left) * (a.rect.bottom - a.rect.top),
        (b.rect.right - b.rect.left) * (b.rect.bottom - b.rect.top),
      );
      if (area / Math.max(minArea, 1) < 0.3) continue;
      overlaps.push({
        a: { selector: selectorOf(a.parent), text: a.text, rect: a.rect },
        b: { selector: selectorOf(b.parent), text: b.text, rect: b.rect },
        ratioOfSmaller: Number((area / Math.max(minArea, 1)).toFixed(2)),
      });
      if (overlaps.length >= 25) break;
    }
    if (overlaps.length >= 25) break;
  }

  const clipping = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue;
    if (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) {
      const style = getComputedStyle(el);
      const clipsX = style.overflowX === 'hidden' || style.overflowX === 'clip';
      const clipsY = style.overflowY === 'hidden' || style.overflowY === 'clip';
      if ((clipsX && el.scrollWidth > el.clientWidth + 2) || (clipsY && el.scrollHeight > el.clientHeight + 2)) {
        const intentional =
          style.textOverflow === 'ellipsis' ||
          style.webkitLineClamp !== 'none' ||
          ['loading-bar', 'doc-sheet-body', 'network-viewport', 'assignment-viewport', 'assignment-caps', 'foundry-hero'].some(
            (name) => el.classList.contains(name),
          );
        clipping.push({
          selector: selectorOf(el),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          overflowX: style.overflowX,
          overflowY: style.overflowY,
          intentional,
        });
      }
    }
  }

  const overflowing = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.right > window.innerWidth + 1 || rect.left < -1) {
      const style = getComputedStyle(el);
      if (style.position === 'fixed') continue;
      overflowing.push({
        selector: selectorOf(el),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width),
      });
      if (overflowing.length >= 20) break;
    }
  }

  const loading = document.querySelectorAll('.loading-state, .loading-bar, [aria-busy="true"]').length;
  const empty = document.querySelectorAll('.empty-block, .empty, .theater-empty, .assignment-empty, .network-preview-empty').length;
  const errors = [...document.querySelectorAll('[role="alert"], .failure, .boundary, .form-error')].filter(visible).map((el) => el.textContent.trim().slice(0, 120));
  const stageNav = document.querySelector('[data-testid="stage-nav"]');
  const h1 = document.querySelector('h1');
  const body = document.body;
  return JSON.stringify({
    title: document.title,
    lang: document.documentElement.lang,
    h1: h1 === null ? null : h1.textContent.trim(),
    viewport: { width: window.innerWidth, height: window.innerHeight },
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    loading,
    empty,
    errors,
    stage: stageNav === null ? null : stageNav.dataset.currentStage,
    bodyBackground: getComputedStyle(body).backgroundColor,
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
    contrastFailures: failures.length,
    contrastWorst: lowRatio.slice(0, 200),
    overlapCount: overlaps.length,
    overlapSamples: overlaps,
    clippedCount: clipping.filter((item) => !item.intentional).length,
    intentionalClippedCount: clipping.filter((item) => item.intentional).length,
    clippedSamples: clipping.slice(0, 20),
    overflowingCount: overflowing.length,
    overflowingSamples: overflowing,
  });
})()`;

const main = async () => {
  const api = spawn(process.execPath, ['apps/api/dist/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(apiPort),
      MAOEH_LLM_MODE: 'mock',
      MAOEH_LLM_API_KEY: '',
      MAOEH_EVENT_LOG: path.join(stateDir, 'events.jsonl'),
      MAOEH_OWNERSHIP: 'memory',
      LOCALAPPDATA: stateDir,
      XDG_STATE_HOME: stateDir,
    },
    stdio: 'ignore',
  });
  const web = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
    { cwd: path.join(root, 'apps', 'web'), env: { ...process.env, PORT: String(apiPort) }, stdio: 'ignore' },
  );
  const browser = spawn(
    browserPath,
    [
      '--headless=new',
      `--remote-debugging-port=${String(cdpPort)}`,
      `--user-data-dir=${profileDir}`,
      '--remote-allow-origins=*',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-extensions',
      '--hide-scrollbars',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let cdp;
  const report = { generatedAt: new Date().toISOString(), base, seed: null, pages: {} };
  try {
    await waitHttp(`${base}/api/simulation`);
    await waitHttp(url);
    const seedResult = await seed();
    await pauseRuntime(seedResult.companyId, seedResult.simTime);
    report.seed = seedResult;
    console.log(`[seed] execution=${seedResult.executionId} task=${String(seedResult.taskId)}`);

    const version = await (await fetch(`http://127.0.0.1:${String(cdpPort)}/json/version`)).json();
    console.log(`[browser] ${String(version.Browser)}`);
    const target = await (
      await fetch(`http://127.0.0.1:${String(cdpPort)}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
    ).json();
    cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { window.__pageErrors = []; const e = console.error; console.error = (...args) => { window.__pageErrors.push(args.map(String).join(' ')); e(...args); }; window.addEventListener('error', (event) => window.__pageErrors.push(String(event.message))); window.addEventListener('unhandledrejection', (event) => window.__pageErrors.push(String(event.reason))); })()`,
    });
    await cdp.send('Page.reload', { ignoreCache: true });

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.waitFor(`document.querySelector('[data-testid="foundry-signin"]') !== null`, 'company gate');
    await enterConsole(cdp);
    await cdp.waitFor(`document.querySelector('h1') !== null`, 'console shell');
    await cdp.evaluate(`localStorage.setItem('maoeh.locale', 'zh-CN'); location.reload();`);
    await cdp.waitFor(`document.querySelector('h1')?.textContent === '总览'`, 'overview zh-CN');

    const nav = async (label) => {
      const clicked = await cdp.evaluate(`(() => {
        const button = [...document.querySelectorAll('nav button')].find((item) =>
          item.querySelector('.nav-text')?.textContent?.trim() === ${JSON.stringify(label)}
        );
        if (!button) return false;
        button.click();
        return true;
      })()`);
      if (!clicked) throw new Error(`missing nav: ${label}`);
      await cdp.waitFor(`document.querySelector('h1')?.textContent === ${JSON.stringify(label)}`, `page ${label}`);
    };

    const settle = async () => {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        const busy = await cdp.evaluate(
          `document.querySelectorAll('.loading-state, .loading-bar, [aria-busy="true"]').length`,
        );
        if (busy === 0) break;
        await sleep(150);
      }
      await sleep(350);
      await cdp.evaluate(`window.scrollTo(0, 0); true`);
      await sleep(120);
    };

    const captureScreenshot = async (file, fullPage) => {
      const params = { format: 'png', captureBeyondViewport: fullPage };
      if (fullPage) {
        const metrics = await cdp.evaluate(
          `JSON.stringify({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })`,
        );
        const size = JSON.parse(metrics);
        params.clip = { x: 0, y: 0, width: size.width, height: Math.min(size.height, 12000), scale: 1 };
      }
      const result = await cdp.send('Page.captureScreenshot', params);
      writeFileSync(file, Buffer.from(result.data, 'base64'));
    };

    const settleAndMeasure = async (key, viewport, options = {}) => {
      await settle();
      const metrics = JSON.parse(await cdp.evaluate(COLLECT_METRICS));
      const pageErrors = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__pageErrors ?? [])`));
      metrics.pageErrors = pageErrors;
      report.pages[`${viewport.name}/${key}`] = { ...metrics, page: key, viewportName: viewport.name };

      const dir = path.join(outDir, viewport.name);
      mkdirSync(dir, { recursive: true });
      await captureScreenshot(path.join(dir, `${key}.png`), false);
      if (options.fullPage === true) {
        await captureScreenshot(path.join(dir, `${key}.full.png`), true);
      }
      const flags = [];
      if (metrics.horizontalOverflow) flags.push(`overflow ${String(metrics.scrollWidth)}>${String(metrics.viewport.width)}`);
      if (metrics.overlapCount > 0) flags.push(`overlap ${String(metrics.overlapCount)}`);
      if (metrics.clippedCount > 0) flags.push(`clipped ${String(metrics.clippedCount)}`);
      if (metrics.contrastFailures > 0) flags.push(`contrast ${String(metrics.contrastFailures)}`);
      if (pageErrors.length > 0) flags.push(`errors ${String(pageErrors.length)}`);
      console.log(
        `[${viewport.name}] ${key}: ${flags.length === 0 ? 'clean' : flags.join(', ')}`,
      );
    };

    for (const viewport of VIEWPORTS) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      // Make sure every viewport starts from the console root with the shell in a fresh scroll.
      await cdp.evaluate(`if (location.pathname !== '/') { history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); } true`);
      for (const [page, label] of PAGES) {
        await nav(label);
        await settleAndMeasure(`${page}`, viewport, {
          fullPage: viewport.name === 'desktop' || page === 'Deliverables' || page === 'DeliveryApproval',
        });
      }
      // Results is the one true deep link. Load it with the task created by the seed plan.
      if (report.seed.taskId !== null) {
        await cdp.evaluate(
          `(() => { history.pushState(null, '', '/results/${encodeURIComponent(report.seed.taskId)}'); window.dispatchEvent(new PopStateEvent('popstate')); return true; })()`,
        );
        await cdp.waitFor(
          `document.querySelector('h1')?.textContent === ${JSON.stringify(RESULTS_TITLE)}`,
          'results page',
        );
        await settleAndMeasure('Results', viewport, {
          fullPage: viewport.name === 'desktop' || viewport.name === 'phone',
        });
      }
      // Back to the console shell; the gate page is captured after clearing this browser's session.
      await cdp.evaluate(
        `(() => { history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); localStorage.removeItem('maoeh.session'); localStorage.removeItem('maoeh.held'); location.reload(); return true; })()`,
      );
      await cdp.waitFor(`document.querySelector('[data-testid="foundry-signin"]') !== null`, 'foundry gate');
      await settleAndMeasure('Foundry', viewport, { fullPage: viewport.name !== 'phone' });
      // Re-enter so the next viewport starts inside the console.
      await enterConsole(cdp);
      await cdp.waitFor(`document.querySelector('h1')?.textContent === '总览'`, 'overview after gate');
    }
  } catch (error) {
    console.error(`[fail] ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    report.failure = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
    if (cdp !== undefined) {
      try {
        cdp.close();
      } catch {
        /* already closed */
      }
    }
    for (const child of [browser, web, api]) stopTree(child);
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
    // Keep the seeded state directory for debugging only when the run failed.
    if (process.exitCode !== 1) {
      try {
        rmSync(stateDir, { recursive: true, force: true });
      } catch {
        /* best effort */
      }
    } else {
      console.error(`[state] failure state kept at ${stateDir}`);
    }
  }
};

await main();
