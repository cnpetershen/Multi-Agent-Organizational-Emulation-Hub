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
const onlyArg = args.find((arg) => arg.startsWith('--only='));
const only = onlyArg === undefined ? null : new Set(onlyArg.slice('--only='.length).split(',').filter((value) => value !== ''));
const faultArg = args.find((arg) => arg.startsWith('--fault='));
const faults = new Set(faultArg === undefined ? [] : faultArg.slice('--fault='.length).split(',').filter((value) => value !== ''));
const PRIMARY_MIN_CONTRAST = 4.5;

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
const ALL_PAGE_NAMES = [...PAGES.map(([page]) => page), 'Results', 'Foundry'];
const SELECTABLE_PAGE_NAMES = new Set(ALL_PAGE_NAMES);
const requestedPages = only === null ? [...ALL_PAGE_NAMES] : ALL_PAGE_NAMES.filter((name) => only.has(name));
const unknownPages = only === null ? [] : [...only].filter((name) => !SELECTABLE_PAGE_NAMES.has(name));

// Fail closed for an empty or unknown `--only` selection before booting the browser and
// seeding a company. A run with zero page checks must never look like a successful audit.
if (unknownPages.length > 0 || requestedPages.length === 0) {
  const selectionFailures = [
    ...unknownPages.map((name) => ({
      type: 'unknown-page',
      message: `--only requested unknown page "${name}"`,
    })),
  ];
  if (requestedPages.length === 0) {
    selectionFailures.push({
      type: 'page-set',
      message: `--only selected no checkable pages${only === null ? '' : ` (${[...only].join(', ') || 'empty'})`}`,
    });
  }
  const failureMessage = selectionFailures.map((item) => item.message).join('; ');
  const selectionReport = {
    generatedAt: new Date().toISOString(),
    requestedPages: only === null ? null : [...only],
    expectedPages: requestedPages,
    unknownPages,
    pages: {},
    interactions: [],
    failures: selectionFailures,
    failure: failureMessage,
    assertions: { failed: selectionFailures.length, types: [...new Set(selectionFailures.map((item) => item.type))] },
    screenshotSummary: {
      expectedPages: requestedPages,
      requestedPages: only === null ? null : [...only],
      expectedGroups: requestedPages.length * VIEWPORTS.length,
      capturedGroups: 0,
      checkedGroups: 0,
      verifiedGroups: 0,
      complete: false,
      heightLimit: null,
      missing: [],
      mismatches: [],
      unknownPages,
    },
  };
  writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(selectionReport, null, 2));
  console.error(`[fail] ${failureMessage}`);
  process.exit(1);
}

const FIND_EDGE = () =>
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].find((candidate) => existsSync(candidate));
const browserPath = FIND_EDGE();
if (browserPath === undefined) throw new Error('Chrome or Edge executable not found');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const pngDimensions = (buffer) => {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('screenshot is not a PNG');
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
};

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
    note: `已核对方案范围与验收标准（${label}）`,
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
    '待审批交付',
  );

  // A second execution is approved, promoted and published so the stage-6/7 workbenches are
  // exercised with real records instead of only their empty states.
  const promoted = await seedPlanExecution(
    '为一家 20 人的设计咨询公司做团队周报发布版：员工提交周进展，系统汇总成管理层周报，并保留历史记录。',
    '设计咨询公司周报生成器（发布版）',
    '推广来源',
  );
  const approval = await postJson(
    `/api/execution-approvals/${encodeURIComponent(promoted.executionId)}/decide`,
    { action: 'approve', reason: 'UI 视觉验收种子：批准交付' },
  );
  if (approval.status >= 400) {
    throw new Error(`seed execution approval failed: ${JSON.stringify(approval.body)}`);
  }
  const promotion = await postJson('/api/promotions', { executionId: promoted.executionId });
  if (promotion.status >= 400) throw new Error(`seed promotion failed: ${JSON.stringify(promotion.body)}`);
  const promotionId = String(promotion.body.promotionId ?? '');
  const promotionConfirmed = await postJson(
    `/api/promotions/${encodeURIComponent(promotionId)}/confirm`,
    { baseVersion: Number(promotion.body.version ?? 1), note: '可交给发布阶段' },
  );
  if (promotionConfirmed.status >= 400) {
    throw new Error(`seed promotion confirm failed: ${JSON.stringify(promotionConfirmed.body)}`);
  }
  const publication = await postJson('/api/publications', { promotionId });
  if (publication.status >= 400) {
    throw new Error(`seed publication failed: ${JSON.stringify(publication.body)}`);
  }
  const publicationId = String(publication.body.publicationId ?? '');
  const readPublicationVersion = async () => {
    const current = await getJson(`/api/publications/${encodeURIComponent(publicationId)}`);
    const record = current.body.record ?? current.body;
    return Number(record.currentVersion ?? record.version ?? 1);
  };
  const publicationVersion = await readPublicationVersion();
  const publicationReady = await postJson(
    `/api/publications/${encodeURIComponent(publicationId)}/confirm`,
    { baseVersion: publicationVersion, confirm: true },
  );
  if (publicationReady.status >= 400) {
    throw new Error(`seed publication confirm failed: ${JSON.stringify(publicationReady.body)}`);
  }
  const published = await postJson(
    `/api/publications/${encodeURIComponent(publicationId)}/publish`,
    { baseVersion: await readPublicationVersion(), confirm: true },
  );
  if (published.status >= 400) {
    throw new Error(`seed publication publish failed: ${JSON.stringify(published.body)}`);
  }

  const firstTask = (pending.execution.tasks ?? []).find((task) => task.taskId !== undefined);
  const snapshot = await getJson('/api/snapshot');
  return {
    sessionId,
    taskId: firstTask === undefined ? null : String(firstTask.taskId),
    executionId: pending.executionId,
    requirementId: pending.requirementId,
    planId: pending.planId,
    approvedExecutionId: promoted.executionId,
    promotionId,
    publicationId,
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
  const hiddenByClosedDetails = (el) => {
    let node = el;
    while (node !== null && node !== document.documentElement) {
      if (node.tagName === 'DETAILS' && !node.hasAttribute('open')) {
        const summary = [...node.children].find((child) => child.tagName === 'SUMMARY') ?? null;
        if (summary === null || !summary.contains(el)) return true;
      }
      node = node.parentElement;
    }
    return false;
  };
  const visible = (el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (hiddenByClosedDetails(el)) return false;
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
  const measureColor = (el) => {
    const style = getComputedStyle(el);
    const fg = parseColor(style.color);
    if (fg === null) return null;
    const bg = backgroundOf(el);
    const ratio = contrast(blend(fg, bg.color), bg.color);
    return { style, fg, bg, ratio };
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
    const measured = measureColor(entry.parent);
    if (measured === null) continue;
    const { style, bg, ratio } = measured;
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
  const stageNavList = stageNav === null ? null : stageNav.querySelector('.stage-nav-list');
  const stageNavListRect = stageNavList === null ? null : stageNavList.getBoundingClientRect();
  const activeStageItems = stageNav === null ? [] : [...stageNav.querySelectorAll('.stage-nav-item.active')];
  const stageActiveVisibility = activeStageItems.map((el) => {
    const rect = el.getBoundingClientRect();
    const visible =
      stageNavListRect !== null &&
      rect.left >= stageNavListRect.left - 1 &&
      rect.right <= stageNavListRect.right + 1;
    return {
      id: el.dataset.stageId ?? '',
      text: (el.textContent ?? '').trim().replace(/\\s+/g, ' ').slice(0, 60),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      listLeft: stageNavListRect === null ? null : Math.round(stageNavListRect.left),
      listRight: stageNavListRect === null ? null : Math.round(stageNavListRect.right),
      visible,
    };
  });
  const stageActiveVisible =
    stageNav === null || stageActiveVisibility.length === 0
      ? null
      : stageActiveVisibility.every((item) => item.visible);
  const stageScrollLeft = stageNavList === null ? null : Math.round(stageNavList.scrollLeft);
  const h1 = document.querySelector('h1');
  const body = document.body;

  // B1: on the Network page the graph is authored in a 1000×640 world. Verify that the world
  // is centered in its viewport and that every node's rendered center matches its authored
  // percentage coordinate, so a responsive rule cannot silently shift nodes again.
  let networkGeometry = null;
  const networkViewport = document.querySelector('.network-viewport');
  if (networkViewport !== null) {
    const networkWorld = networkViewport.querySelector('.network-world');
    if (networkWorld !== null) {
      const vr = networkViewport.getBoundingClientRect();
      const wr = networkWorld.getBoundingClientRect();
      const core = networkWorld.querySelector('.net-core');
      const cr = core === null ? null : core.getBoundingClientRect();
      const nodeErrors = [...networkWorld.querySelectorAll('.net-node')].map((el) => {
        const leftPct = Number.parseFloat(el.style.left);
        const topPct = Number.parseFloat(el.style.top);
        // Use offset coordinates, not the 3D-projected rect: nodes intentionally sit on
        // different translateZ depth layers, so their projected screen centers differ by design
        // while their authored x/y coordinates must still map exactly into the world box.
        const expectedX = (leftPct / 100) * networkWorld.clientWidth;
        const expectedY = (topPct / 100) * networkWorld.clientHeight;
        return {
          id: el.dataset.testid ?? '',
          errorX: Math.abs(el.offsetLeft - expectedX),
          errorY: Math.abs(el.offsetTop - expectedY),
        };
      });
      const nodeOffsetError = nodeErrors.length === 0
        ? 0
        : Math.max(...nodeErrors.flatMap((item) => [item.errorX, item.errorY]));
      const round = (value) => Number(value.toFixed(2));
      networkGeometry = {
        viewport: { left: round(vr.left), top: round(vr.top), width: round(vr.width), height: round(vr.height) },
        world: { left: round(wr.left), top: round(wr.top), width: round(wr.width), height: round(wr.height) },
        worldCenterDelta: {
          x: round(wr.left + wr.width / 2 - (vr.left + vr.width / 2)),
          y: round(wr.top + wr.height / 2 - (vr.top + vr.height / 2)),
        },
        coreCenterDelta:
          cr === null
            ? null
            : {
                x: round(cr.left + cr.width / 2 - (vr.left + vr.width / 2)),
                y: round(cr.top + cr.height / 2 - (vr.top + vr.height / 2)),
              },
        nodeCount: nodeErrors.length,
        maxNodeOffsetError: round(nodeOffsetError),
      };
    }
  }

  // Named measurements for the specific findings in the audit report; these make the
  // before/after claims inspectable without re-deriving computed style by hand.
  const diagnostics = {};
  for (const selector of [
    '.planning-form textarea',
    '.planning-node b',
    '.planning-node',
    '.doc-tabs button',
    '.delivery-artifact-preview pre',
    '.delivery-review-plan small',
    '.delivery-evidence-note',
    '.project-card-head',
    '.project-metrics',
    '.stage-nav',
    '.topbar h1',
    '.page-intro h2',
    '.form-error',
    '.empty-block',
    '.loading-state',
  ]) {
    const el = document.querySelector(selector);
    if (el === null) continue;
    const measured = measureColor(el);
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    diagnostics[selector] = {
      text: (el.textContent ?? '').trim().replace(/\\s+/g, ' ').slice(0, 80),
      ratio: measured === null ? null : Number(measured.ratio.toFixed(2)),
      fg: style.color,
      bg:
        measured === null
          ? null
          : 'rgb(' +
            Math.round(measured.bg.color.r) +
            ',' +
            Math.round(measured.bg.color.g) +
            ',' +
            Math.round(measured.bg.color.b) +
            ')',
      fontSize: style.fontSize,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      overflowX: style.overflowX,
    };
  }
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
    stageActiveVisibility,
    stageActiveVisible,
    stageScrollLeft,
    networkGeometry,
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
    diagnostics,
  });
})()`;

const PRIMARY_CONTRAST = `(() => {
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
    const x = luminance(a);
    const y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const backgroundOf = (el) => {
    const layers = [];
    let node = el;
    while (node !== null) {
      const style = getComputedStyle(node);
      const color = parseColor(style.backgroundColor);
      if (color !== null && color.a > 0) layers.push(color);
      node = node.parentElement;
    }
    const rootColor = parseColor(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
    let result = rootColor.a > 0 ? { r: rootColor.r, g: rootColor.g, b: rootColor.b, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    for (let index = layers.length - 1; index >= 0; index -= 1) result = blend(layers[index], result);
    return result;
  };
  const visible = (el) => {
    let node = el;
    while (node !== null && node !== document.documentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      node = node.parentElement;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0.5 && rect.height > 0.5;
  };
  return JSON.stringify([...document.querySelectorAll('.primary')].map((el) => {
    const style = getComputedStyle(el);
    const fg = parseColor(style.color);
    const bg = backgroundOf(el);
    const ratio = fg === null ? null : contrast(blend(fg, bg), bg);
    return {
      text: (el.textContent ?? '').trim().slice(0, 60),
      visible: visible(el),
      disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
      ratio: ratio === null ? null : Number(ratio.toFixed(2)),
      fg: style.color,
      bg: 'rgb(' + Math.round(bg.r) + ',' + Math.round(bg.g) + ',' + Math.round(bg.b) + ')',
    };
  }));
})()`;

const NETWORK_GEOMETRY = `(() => {
  const viewport = document.querySelector('.network-viewport');
  const world = viewport === null ? null : viewport.querySelector('.network-world');
  if (viewport === null || world === null) return JSON.stringify(null);
  const round = (value) => Number(value.toFixed(2));
  const vr = viewport.getBoundingClientRect();
  const wr = world.getBoundingClientRect();
  const core = world.querySelector('.net-core');
  const cr = core === null ? null : core.getBoundingClientRect();
  const center = (rect) => ({ x: round(rect.left + rect.width / 2), y: round(rect.top + rect.height / 2) });
  const dr = { left: round(wr.left), top: round(wr.top), width: round(wr.width), height: round(wr.height) };
  const nodes = [...world.querySelectorAll('.net-node')];
  const maxNodeOffsetError = nodes.reduce((max, el) => {
    const expectedX = (Number.parseFloat(el.style.left) / 100) * world.clientWidth;
    const expectedY = (Number.parseFloat(el.style.top) / 100) * world.clientHeight;
    return Math.max(
      max,
      Math.abs(el.offsetLeft - expectedX),
      Math.abs(el.offsetTop - expectedY),
    );
  }, 0);
  return JSON.stringify({
    viewport: { left: round(vr.left), top: round(vr.top), width: round(vr.width), height: round(vr.height) },
    world: dr,
    worldCenterDelta: { x: round(center(wr).x - center(vr).x), y: round(center(wr).y - center(vr).y) },
    coreCenterDelta: cr === null ? null : { x: round(center(cr).x - center(vr).x), y: round(center(cr).y - center(vr).y) },
    nodeCount: nodes.length,
    maxNodeOffsetError: round(maxNodeOffsetError),
  });
})()`;

const STAGE_NAV_STATE = `(() => {
  const nav = document.querySelector('[data-testid="stage-nav"]');
  if (nav === null) return JSON.stringify({ present: false });
  const list = nav.querySelector('.stage-nav-list');
  const style = getComputedStyle(nav);
  const navRect = nav.getBoundingClientRect();
  const listRect = list === null ? null : list.getBoundingClientRect();
  const active = [...nav.querySelectorAll('.stage-nav-item.active')].map((el) => {
    const rect = el.getBoundingClientRect();
    return {
      id: el.dataset.stageId ?? '',
      text: (el.textContent ?? '').trim().slice(0, 80),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      listLeft: listRect === null ? null : Math.round(listRect.left),
      listRight: listRect === null ? null : Math.round(listRect.right),
      visible:
        listRect !== null &&
        rect.left >= listRect.left - 1 &&
        rect.right <= listRect.right + 1,
    };
  });
  return JSON.stringify({
    present: true,
    display: style.display,
    visibility: style.visibility,
    opacity: Number(style.opacity),
    width: Math.round(navRect.width),
    height: Math.round(navRect.height),
    scrollLeft: list === null ? null : Math.round(list.scrollLeft),
    active,
    allActiveVisible: active.length > 0 && active.every((item) => item.visible),
  });
})()`;

const DRAWER_STATE = `(() => {
  const aside = document.querySelector('.shell > aside');
  const main = document.querySelector('.shell > main');
  const toggle = document.querySelector('.menu-toggle');
  if (aside === null) return JSON.stringify(null);
  const focusables = [...aside.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (el) => el.disabled !== true && el.getClientRects().length > 0,
  );
  const active = document.activeElement;
  return JSON.stringify({
    open: aside.classList.contains('open'),
    asideInert: aside.inert === true,
    mainInert: main?.inert === true,
    activeInsideAside: aside.contains(active),
    activeIsMenuToggle: active === toggle,
    activeIndex: focusables.indexOf(active),
    focusableCount: focusables.length,
    activeTag: active?.tagName ?? '',
    activeLabel: active?.getAttribute('aria-label') ?? '',
    activeText: (active?.textContent ?? '').trim().slice(0, 40),
    toggleExpanded: toggle?.getAttribute('aria-expanded') ?? null,
    toggleControls: toggle?.getAttribute('aria-controls') ?? null,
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
  const failures = [];
  const addFailure = (type, message, extra = {}) => {
    failures.push({ type, message, ...extra });
    console.error(`[assert] ${type}: ${message}`);
  };
  const report = {
    generatedAt: new Date().toISOString(),
    base,
    seed: null,
    requestedPages: only === null ? null : [...only],
    expectedPages: requestedPages,
    unknownPages,
    pages: {},
    interactions: [],
  };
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
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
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
      let expected = null;
      if (fullPage) {
        const metrics = JSON.parse(
          await cdp.evaluate(
            `JSON.stringify({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })`,
          ),
        );
        expected = metrics;
        let height = metrics.height;
        if (faults.has('height')) height = Math.max(1, height - 1);
        // No height cap: the image must cover the complete page so that later pages cannot be
        // silently truncated at an arbitrary pixel limit.
        params.clip = { x: 0, y: 0, width: metrics.width, height, scale: 1 };
      }
      const result = await cdp.send('Page.captureScreenshot', params);
      const buffer = Buffer.from(result.data, 'base64');
      writeFileSync(file, buffer);
      const size = pngDimensions(buffer);
      return {
        file: path.relative(outDir, file).split(path.sep).join('/'),
        width: size.width,
        height: size.height,
        expected,
      };
    };

    const measurePrimaryStates = async () => {
      const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
      const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
        nodeId: root.nodeId,
        selector: '.primary',
      });
      if (nodeIds.length === 0) return { checked: 0, states: {} };
      const states = [
        ['default', []],
        ['hover', ['hover']],
        ['focus', ['focus', 'focus-visible']],
        ['active', ['hover', 'active']],
      ];
      const results = {};
      for (const [state, forcedPseudoClasses] of states) {
        for (const nodeId of nodeIds) {
          await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses });
        }
        if (forcedPseudoClasses.length > 0) {
          await cdp.evaluate(
            `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`,
          );
        }
        const items = JSON.parse(await cdp.evaluate(PRIMARY_CONTRAST));
        const measured = items.filter((item) => item.visible && !item.disabled && item.ratio !== null);
        const failing = measured.filter((item) => item.ratio < PRIMARY_MIN_CONTRAST);
        results[state] = {
          checked: measured.length,
          minRatio: measured.length === 0 ? null : Math.min(...measured.map((item) => item.ratio)),
          failures: failing.slice(0, 8),
          items: measured.map((item) => ({ text: item.text, ratio: item.ratio, fg: item.fg, bg: item.bg })),
        };
        for (const nodeId of nodeIds) {
          await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
        }
      }
      return { checked: nodeIds.length, states: results };
    };

    const injectFaults = async (page) => {
      if (page !== 'Overview' || (!faults.has('contrast') && !faults.has('overflow') && !faults.has('overlap'))) return;
      const code = [];
      if (faults.has('contrast')) {
        code.push(
          "const c = document.createElement('p'); c.id = 'fault-contrast'; c.textContent = 'INJECTED LOW CONTRAST PROBE'; c.style.cssText = 'color:#666;background-color:#666;padding:4px;margin:0;font-size:14px'; document.body.appendChild(c);",
        );
      }
      if (faults.has('overflow')) {
        code.push(
          "const o = document.createElement('div'); o.id = 'fault-overflow'; o.style.cssText = 'display:block;width:2400px;height:2px;background:#333'; document.body.appendChild(o);",
        );
      }
      if (faults.has('overlap')) {
        code.push(
          "const w = document.createElement('div'); w.id = 'fault-overlap'; w.style.cssText = 'position:relative;width:240px;height:30px;color:#fff;background:#111;font-size:16px;line-height:20px'; const p1 = document.createElement('span'); p1.textContent = 'INJECTED OVERLAP A'; p1.style.cssText = 'position:absolute;left:0;top:0'; const p2 = document.createElement('span'); p2.textContent = 'INJECTED OVERLAP B'; p2.style.cssText = 'position:absolute;left:0;top:0'; w.append(p1, p2); document.body.appendChild(w);",
        );
      }
      await cdp.evaluate(`(() => { ${code.join(' ')} return true; })()`);
    };

    const settleAndMeasure = async (key, viewport) => {
      await settle();
      const metrics = JSON.parse(await cdp.evaluate(COLLECT_METRICS));
      const pageErrors = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__pageErrors ?? [])`));
      metrics.pageErrors = pageErrors;

      const dir = path.join(outDir, viewport.name);
      mkdirSync(dir, { recursive: true });
      // Every group is captured twice: the viewport state and the complete page. The full
      // screenshot height is validated against scrollHeight immediately after capture.
      const viewportShot = await captureScreenshot(path.join(dir, `${key}.png`), false);
      const fullShot = await captureScreenshot(path.join(dir, `${key}.full.png`), true);
      const viewportOk =
        viewportShot.width === metrics.viewport.width && viewportShot.height === metrics.viewport.height;
      const fullOk = fullShot.width === metrics.scrollWidth && fullShot.height === metrics.scrollHeight;
      metrics.screenshots = {
        viewport: {
          ...viewportShot,
          ok: viewportOk,
          expectedWidth: metrics.viewport.width,
          expectedHeight: metrics.viewport.height,
        },
        full: {
          ...fullShot,
          ok: fullOk,
          expectedWidth: metrics.scrollWidth,
          expectedHeight: metrics.scrollHeight,
        },
      };
      if (!viewportOk) {
        addFailure(
          'screenshot-size',
          `${key} ${viewport.name}: viewport image is ${viewportShot.width}x${viewportShot.height}, page viewport is ${metrics.viewport.width}x${metrics.viewport.height}`,
          { page: key, viewport: viewport.name, pageView: `${viewport.name}/${key}` },
        );
      }
      if (!fullOk) {
        addFailure(
          'screenshot-size',
          `${key} ${viewport.name}: full image is ${fullShot.width}x${fullShot.height}, page is ${metrics.scrollWidth}x${metrics.scrollHeight}`,
          { page: key, viewport: viewport.name, pageView: `${viewport.name}/${key}` },
        );
      }

      const visual = [];
      if (metrics.horizontalOverflow) {
        visual.push(['horizontal-overflow', `${key} ${viewport.name}: scrollWidth ${metrics.scrollWidth} > viewport ${metrics.viewport.width}`]);
      }
      if (pageErrors.length > 0) {
        visual.push(['page-error', `${key} ${viewport.name}: ${pageErrors.slice(0, 3).join(' | ')}`]);
      }
      if (metrics.contrastFailures > 0) {
        visual.push(['contrast', `${key} ${viewport.name}: ${metrics.contrastFailures} text contrast failure(s)`]);
      }
      if (metrics.overlapCount > 0) {
        visual.push(['overlap', `${key} ${viewport.name}: ${metrics.overlapCount} text overlap(s)`]);
      }
      if (metrics.clippedCount > 0) {
        visual.push(['clipped', `${key} ${viewport.name}: ${metrics.clippedCount} unexpected clipped element(s)`]);
      }
      if (metrics.stageActiveVisible === false) {
        visual.push(['stage-nav', `${key} ${viewport.name}: active stage is outside the stage nav viewport`]);
      }
      if (metrics.networkGeometry !== null) {
        const geometry = metrics.networkGeometry;
        const worldDelta = Math.max(
          Math.abs(geometry.worldCenterDelta.x),
          Math.abs(geometry.worldCenterDelta.y),
        );
        const coreDelta =
          geometry.coreCenterDelta === null
            ? worldDelta
            : Math.max(
                Math.abs(geometry.coreCenterDelta.x),
                Math.abs(geometry.coreCenterDelta.y),
              );
        if (worldDelta > 1.5 || coreDelta > 1.5 || geometry.maxNodeOffsetError > 1.5) {
          visual.push([
            'network-geometry',
            `${key} ${viewport.name}: world center delta ${geometry.worldCenterDelta.x},${geometry.worldCenterDelta.y}; core delta ${geometry.coreCenterDelta?.x ?? 'n/a'},${geometry.coreCenterDelta?.y ?? 'n/a'}; node coordinate error ${geometry.maxNodeOffsetError}px`,
          ]);
        }
      }
      const primaryStates = await measurePrimaryStates();
      if (primaryStates !== null) {
        metrics.primaryStates = primaryStates;
        for (const [state, result] of Object.entries(primaryStates.states)) {
          if (result.failures.length > 0) {
            visual.push([
              'primary-contrast',
              `${key} ${viewport.name} ${state}: minimum ratio ${String(result.minRatio)} (${result.failures.length} below ${PRIMARY_MIN_CONTRAST}) — ${result.failures.map((item) => item.text).join(', ')}`,
            ]);
          }
        }
      }
      report.pages[`${viewport.name}/${key}`] = { ...metrics, page: key, viewportName: viewport.name };
      for (const [type, message] of visual) {
        addFailure(type, message, { page: key, viewport: viewport.name, pageView: `${viewport.name}/${key}` });
      }

      const flags = visual.map(([type]) => type);
      if (!viewportOk || !fullOk) flags.push('screenshot-size');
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
        if (only !== null && !only.has(page)) continue;
        await nav(label);
        await injectFaults(page);
        if (page === 'Planning') {
          // Select the first confirmed requirement so the capture also covers the editable plan
          // and orchestration pane below the requirement sandbox, not only the blank form.
          await sleep(400);
          const selectedRequirement = await cdp.evaluate(
            `(() => { const button = document.querySelector('.planning-list li button'); if (button === null) return false; button.click(); return true; })()`,
          );
          if (selectedRequirement) await sleep(900);
        }
        await settleAndMeasure(`${page}`, viewport);
      }
      // Results is the one true deep link. Load it with the task created by the seed plan.
      if (report.seed.taskId !== null && (only === null || only.has('Results'))) {
        await cdp.evaluate(
          `(() => { history.pushState(null, '', '/results/${encodeURIComponent(report.seed.taskId)}'); window.dispatchEvent(new PopStateEvent('popstate')); return true; })()`,
        );
        await cdp.waitFor(
          `document.querySelector('h1')?.textContent === ${JSON.stringify(RESULTS_TITLE)}`,
          'results page',
        );
        await settleAndMeasure('Results', viewport);
      }
      if (only !== null && !only.has('Foundry')) {
        // A targeted run keeps the session and starts the next viewport at the console root.
        await cdp.evaluate(
          `if (location.pathname !== '/') { history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); } true`,
        );
        continue;
      }
      // Back to the console shell; the gate page is captured after clearing this browser's session.
      await cdp.evaluate(
        `(() => { history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); localStorage.removeItem('maoeh.session'); localStorage.removeItem('maoeh.held'); location.reload(); return true; })()`,
      );
      await cdp.waitFor(`document.querySelector('[data-testid="foundry-signin"]') !== null`, 'foundry gate');
      await settleAndMeasure('Foundry', viewport);
      // Re-enter so the next viewport starts inside the console.
      await enterConsole(cdp);
      await cdp.waitFor(`document.querySelector('h1')?.textContent === '总览'`, 'overview after gate');
    }

    // Every expected page×viewport group must actually be checked and pass. Targeted runs
    // contract to exactly their selected pages; the default run contracts to all 19 pages.
    const expectedKeys = VIEWPORTS.flatMap((viewport) =>
      requestedPages.map((page) => `${viewport.name}/${page}`),
    );
    const expectedKeySet = new Set(expectedKeys);
    const capturedKeys = Object.keys(report.pages);
    const capturedKeySet = new Set(capturedKeys);
    const missingKeys = expectedKeys.filter((key) => !capturedKeySet.has(key));
    const unexpectedKeys = capturedKeys.filter((key) => !expectedKeySet.has(key));
    if (capturedKeys.length === 0) {
      addFailure('page-set', 'no page×viewport checks were actually run');
    }
    if (missingKeys.length > 0) {
      addFailure(
        'page-set',
        `expected ${expectedKeys.length} page×viewport checks; missing: ${missingKeys.join(', ')}; captured ${capturedKeys.length}`,
      );
    }
    if (unexpectedKeys.length > 0) {
      addFailure('page-set', `unexpected page×viewport checks: ${unexpectedKeys.join(', ')}`);
    }

    const missingImages = [];
    const mismatchedGroups = [];
    for (const [pageKey, entry] of Object.entries(report.pages)) {
      for (const suffix of ['', '.full']) {
        const file = path.join(outDir, entry.viewportName, `${entry.page}${suffix}.png`);
        if (!existsSync(file)) missingImages.push(`${pageKey}${suffix}`);
      }
      if (!entry.screenshots?.viewport?.ok || !entry.screenshots?.full?.ok) {
        mismatchedGroups.push(pageKey);
      }
    }
    if (missingImages.length > 0) {
      addFailure('screenshot-missing', `missing screenshot(s): ${missingImages.join(', ')}`);
    }
    if (mismatchedGroups.length > 0) {
      addFailure('screenshot-size', `screenshot size mismatch: ${mismatchedGroups.join(', ')}`);
    }

    const failedPageViews = new Set(
      failures.filter((item) => typeof item.pageView === 'string').map((item) => item.pageView),
    );
    const verifiedKeys = expectedKeys.filter(
      (key) =>
        report.pages[key]?.screenshots?.viewport?.ok === true &&
        report.pages[key]?.screenshots?.full?.ok === true &&
        !failedPageViews.has(key),
    );
    const pageSetOk =
      expectedKeys.length > 0 &&
      missingKeys.length === 0 &&
      unexpectedKeys.length === 0 &&
      missingImages.length === 0 &&
      mismatchedGroups.length === 0 &&
      verifiedKeys.length === expectedKeys.length;

    report.screenshotSummary = {
      expectedPages: requestedPages,
      requestedPages: only === null ? null : [...only],
      expectedGroups: expectedKeys.length,
      capturedGroups: capturedKeys.length,
      checkedGroups: verifiedKeys.length,
      verifiedGroups: verifiedKeys.length,
      complete: pageSetOk && failures.length === 0,
      heightLimit: null,
      missing: missingImages,
      missingGroups: missingKeys,
      mismatches: mismatchedGroups,
      failedGroups: [...failedPageViews].filter((key) => expectedKeySet.has(key)).sort(),
      unknownPages,
    };

    if (args.includes('--interactions')) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const interactions = [];
      const record = (name, ok, detail = '') => {
        interactions.push({ name, ok, detail });
        console.log(`[interaction] ${name}: ${ok ? 'ok' : 'FAIL'}${detail === '' ? '' : ` — ${detail}`}`);
      };
      const clickMatching = async (selector, includes = null) =>
        cdp.evaluate(`(() => {
          const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
          const node = nodes.find((item) => ${includes === null ? 'true' : `item.textContent.includes(${JSON.stringify(includes)})`});
          if (!node) return false;
          node.click();
          return true;
        })()`);
      const pressKey = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
        const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
        const base = {
          key,
          code,
          windowsVirtualKeyCode,
          nativeVirtualKeyCode: windowsVirtualKeyCode,
          modifiers,
        };
        await cdp.send('Input.dispatchKeyEvent', {
          ...base,
          type: text === undefined ? 'rawKeyDown' : 'keyDown',
          ...(text === undefined ? {} : { text, unmodifiedText: text }),
        });
        await cdp.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
        await sleep(140);
      };
      const readDrawer = async () => JSON.parse(await cdp.evaluate(DRAWER_STATE));

      // 1. Collapsible navigation rail (desktop).
      const collapsed = await cdp.evaluate(`(() => { const b = document.querySelector('.sidebar-collapse'); if (!b) return false; b.click(); return true; })()`);
      await cdp.waitFor(`document.querySelector('.shell')?.classList.contains('sidebar-collapsed') === true`, 'collapsed rail');
      const expanded = await cdp.evaluate(`(() => { const b = document.querySelector('.sidebar-collapse'); if (!b) return false; b.click(); return true; })()`);
      await cdp.waitFor(`document.querySelector('.shell')?.classList.contains('sidebar-collapsed') === false`, 'expanded rail');
      record('sidebar rail collapses and expands', collapsed && expanded);

      // 2. Mobile navigation drawer.
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const drawerOpened = await cdp.evaluate(`(() => { const b = document.querySelector('.menu-toggle'); if (!b) return false; b.click(); return true; })()`);
      await cdp.waitFor(`document.querySelector('.shell > aside')?.classList.contains('open') === true`, 'mobile drawer open');
      const drawerClosed = await cdp.evaluate(`(() => { const b = document.querySelector('.sidebar-close'); if (!b) return false; b.click(); return true; })()`);
      await cdp.waitFor(`document.querySelector('.shell > aside')?.classList.contains('open') === false`, 'mobile drawer close');
      record('mobile navigation drawer opens and closes', drawerOpened && drawerClosed);

      // 2b. Keyboard focus: closed drawer controls must be unreachable, an open drawer must
      // contain focus, and closing must return focus to the menu toggle.
      await cdp.evaluate(`(() => { document.querySelector('.menu-toggle')?.focus(); return true; })()`);
      const closedBefore = await readDrawer();
      let offscreenFocused = false;
      for (let step = 0; step < 4; step += 1) {
        await pressKey('Tab', 'Tab', 9, 8);
        const state = await readDrawer();
        if (state?.activeInsideAside === true) offscreenFocused = true;
      }
      record(
        'mobile drawer closed keeps off-screen controls out of tab order',
        closedBefore?.asideInert === true &&
          closedBefore?.toggleExpanded === 'false' &&
          closedBefore?.toggleControls === 'console-sidebar' &&
          offscreenFocused === false,
        JSON.stringify({ closedBefore, offscreenFocused }),
      );

      await cdp.evaluate(`(() => { document.querySelector('.menu-toggle')?.focus(); return true; })()`);
      await pressKey('Enter', 'Enter', 13);
      await cdp.waitFor(`document.querySelector('.shell > aside')?.classList.contains('open') === true`, 'mobile drawer keyboard open');
      await sleep(160);
      const opened = await readDrawer();
      await cdp.evaluate(`(() => {
        const aside = document.querySelector('.shell > aside');
        const focusables = [...aside.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => el.disabled !== true && el.getClientRects().length > 0);
        focusables[focusables.length - 1]?.focus();
        return true;
      })()`);
      await pressKey('Tab', 'Tab', 9);
      const afterForwardTab = await readDrawer();
      await cdp.evaluate(`(() => {
        const aside = document.querySelector('.shell > aside');
        const focusables = [...aside.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => el.disabled !== true && el.getClientRects().length > 0);
        focusables[0]?.focus();
        return true;
      })()`);
      await pressKey('Tab', 'Tab', 9, 8);
      const afterBackwardTab = await readDrawer();
      await pressKey('Escape', 'Escape', 27);
      await sleep(200);
      const afterEscape = await readDrawer();
      if (afterEscape?.open === true) {
        await cdp.evaluate(`(() => { document.querySelector('.sidebar-close')?.click(); return true; })()`);
        await sleep(160);
      }
      const trapped =
        opened?.toggleExpanded === 'true' &&
        opened?.activeInsideAside === true &&
        opened?.mainInert === true &&
        opened?.asideInert === false &&
        afterForwardTab?.activeInsideAside === true &&
        afterForwardTab?.activeIndex === 0 &&
        afterBackwardTab?.activeInsideAside === true &&
        afterBackwardTab?.activeIndex === afterBackwardTab?.focusableCount - 1;
      record(
        'mobile drawer keyboard focus is contained and Escape restores the menu button',
        trapped && afterEscape?.open === false && afterEscape?.activeIsMenuToggle === true,
        JSON.stringify({ opened, afterForwardTab, afterBackwardTab, afterEscape }),
      );

      await cdp.evaluate(`(() => { document.querySelector('.menu-toggle')?.focus(); return true; })()`);
      await pressKey('Enter', 'Enter', 13);
      await cdp.waitFor(`document.querySelector('.shell > aside')?.classList.contains('open') === true`, 'mobile drawer keyboard open for close button');
      await sleep(140);
      await cdp.evaluate(`(() => { document.querySelector('.sidebar-close')?.focus(); return true; })()`);
      await pressKey('Enter', 'Enter', 13);
      await sleep(220);
      const afterCloseButton = await readDrawer();
      if (afterCloseButton?.open === true) {
        await cdp.evaluate(`(() => { document.querySelector('.sidebar-close')?.click(); return true; })()`);
        await sleep(160);
      }
      record(
        'mobile drawer close button works by keyboard and restores focus',
        afterCloseButton?.open === false && afterCloseButton?.activeIsMenuToggle === true,
        JSON.stringify(afterCloseButton),
      );

      await cdp.evaluate(`(() => { document.querySelector('.menu-toggle')?.focus(); return true; })()`);
      await pressKey('Enter', 'Enter', 13);
      await cdp.waitFor(`document.querySelector('.shell > aside')?.classList.contains('open') === true`, 'mobile drawer keyboard open for navigation');
      await sleep(140);
      const navFocused = await cdp.evaluate(`(() => {
        const aside = document.querySelector('.shell > aside');
        const button = [...aside.querySelectorAll('nav button')].find((item) => item.querySelector('.nav-text')?.textContent?.trim() === '总览');
        if (!button) return false;
        button.focus();
        return true;
      })()`);
      await pressKey('Enter', 'Enter', 13);
      await sleep(280);
      const afterNavKey = await readDrawer();
      if (afterNavKey?.open === true) {
        await cdp.evaluate(`(() => { document.querySelector('.sidebar-close')?.click(); return true; })()`);
        await sleep(160);
      }
      record(
        'mobile drawer navigation works by keyboard and restores focus',
        navFocused === true && afterNavKey?.open === false && afterNavKey?.activeIsMenuToggle === true,
        JSON.stringify(afterNavKey),
      );

      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });

      // 3. Network geometry at tablet/phone: nodes must stay at their authored coordinates,
      // world/core must be centered, and reset view must restore the center after zoom and drag.
      const networkCheck = async (width, height, label) => {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await nav('协同网络');
        // CDP applies the emulation override asynchronously. Waiting only for the React route
        // leaves a short interval where the shell has the new height but the network deck still
        // has the previous responsive width (the phone run observed a transient 278px viewport).
        // Require the actual canvas rectangle to settle before choosing a drag point.
        await cdp.waitFor(`document.querySelector('.network-viewport .network-world') !== null`, `network canvas ${label}`);
        await cdp.waitFor(
          `(() => { const v = document.querySelector('.network-viewport'); if (!v) return false; const r = v.getBoundingClientRect(); const minimumWidth = ${width} <= 520 ? 300 : 400; return r.height >= 500 && r.width >= minimumWidth; })()`,
          `network canvas settled ${label}`,
        );
        await sleep(180);
        const centered = (geometry) =>
          geometry !== null &&
          Math.abs(geometry.worldCenterDelta.x) <= 1.5 &&
          Math.abs(geometry.worldCenterDelta.y) <= 1.5 &&
          geometry.coreCenterDelta !== null &&
          Math.abs(geometry.coreCenterDelta.x) <= 1.5 &&
          Math.abs(geometry.coreCenterDelta.y) <= 1.5 &&
          geometry.maxNodeOffsetError <= 1.5;
        const initial = JSON.parse(await cdp.evaluate(NETWORK_GEOMETRY));
        const initialCentered = centered(initial);
        const zoomBefore = await cdp.evaluate(`document.querySelector('.network-zoom')?.textContent ?? ''`);
        const zoomClicked = await cdp.evaluate(
          `(() => { const buttons = [...document.querySelectorAll('.network-zoom button')]; const plus = buttons[buttons.length - 1]; if (!plus) return false; plus.click(); return true; })()`,
        );
        await sleep(250);
        const zoomAfter = await cdp.evaluate(`document.querySelector('.network-zoom')?.textContent ?? ''`);
        await cdp.evaluate(
          `(() => { document.querySelector('.network-viewport')?.scrollIntoView({ block: 'center', inline: 'nearest' }); return true; })()`,
        );
        await sleep(250);
        const point = JSON.parse(await cdp.evaluate(`(() => {
          const viewport = document.querySelector('.network-viewport');
          if (!viewport) return JSON.stringify(null);
          const rect = viewport.getBoundingClientRect();
          const left = Math.max(rect.left + 20, 0);
          const right = Math.min(rect.right - 20, window.innerWidth - 10);
          const top = Math.max(rect.top + 20, 0);
          const bottom = Math.min(rect.bottom - 20, window.innerHeight - 10);
          for (let y = top + 20; y < bottom; y += 24) {
            for (let x = left + 20; x < right; x += 24) {
              const el = document.elementFromPoint(x, y);
              if (el !== null && el.closest('[data-network-node], .network-toolbar, .network-load-note') === null) {
                return JSON.stringify({ x, y });
              }
            }
          }
          return JSON.stringify(null);
        })()`));
        let dragged = false;
        if (point !== null) {
          await cdp.send('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x: point.x,
            y: point.y,
            button: 'left',
            buttons: 1,
            clickCount: 1,
          });
          const steps = 8;
          for (let step = 1; step <= steps; step += 1) {
            await cdp.send('Input.dispatchMouseEvent', {
              type: 'mouseMoved',
              x: point.x + (64 * step) / steps,
              y: point.y + (28 * step) / steps,
              button: 'left',
              buttons: 1,
              pointerType: 'mouse',
            });
          }
          await cdp.send('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: point.x + 64,
            y: point.y + 28,
            button: 'left',
            buttons: 0,
            clickCount: 1,
            pointerType: 'mouse',
          });
          await sleep(250);
          const moved = JSON.parse(await cdp.evaluate(NETWORK_GEOMETRY));
          dragged =
            moved !== null &&
            (Math.abs(moved.worldCenterDelta.x) > 5 || Math.abs(moved.worldCenterDelta.y) > 5);
        }
        const resetClicked = await cdp.evaluate(
          `(() => { const button = [...document.querySelectorAll('.network-toolbar button')].find((item) => item.textContent.includes('重置视图')); if (!button) return false; button.click(); return true; })()`,
        );
        await sleep(350);
        const reset = JSON.parse(await cdp.evaluate(NETWORK_GEOMETRY));
        const zoomReset = await cdp.evaluate(`document.querySelector('.network-zoom')?.textContent ?? ''`);
        const ok =
          initialCentered &&
          zoomClicked &&
          zoomAfter !== zoomBefore &&
          dragged &&
          resetClicked &&
          centered(reset) &&
          zoomReset.includes('100%');
        record(`network ${label} nodes stay centered and reset view restores center`, ok, JSON.stringify({
          initial,
          zoomBefore,
          zoomAfter,
          dragged,
          reset,
          zoomReset,
        }));
      };
      await networkCheck(768, 1024, 'tablet');
      await networkCheck(390, 844, 'phone');
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });

      // 4. Deliverables filter + result deep link.
      await nav('交付成果');
      await sleep(400);
      if (faults.has('filter')) {
        await cdp.evaluate(
          `(() => { document.querySelectorAll('.deliverable-filter').forEach((el) => el.remove()); return true; })()`,
        );
      }
      const readDeliverables = async () =>
        JSON.parse(await cdp.evaluate(`JSON.stringify({
          selected: [...document.querySelectorAll('.deliverable-filter')].filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => b.textContent.trim()),
          cards: [...document.querySelectorAll('.project-card')].map((card) => (card.querySelector('.project-identity h3')?.textContent ?? card.textContent).trim().slice(0, 80)),
          states: [...document.querySelectorAll('.project-card')].map((card) => card.dataset.state ?? ''),
        })`));
      const filterInitial = await readDeliverables();
      const filterClicked = await clickMatching('.deliverable-filter', '待你决定');
      await sleep(300);
      const filterPending = await readDeliverables();
      const filterRestoreClicked = await clickMatching('.deliverable-filter', '全部');
      await sleep(300);
      const filterRestored = await readDeliverables();
      const filterPendingOk =
        filterClicked &&
        filterPending.selected.length === 1 &&
        filterPending.selected[0].includes('待你决定') &&
        filterPending.states.length > 0 &&
        filterPending.states.every((state) => state === 'needAction');
      const filterRestoredOk =
        filterRestoreClicked &&
        filterRestored.selected.length === 1 &&
        filterRestored.selected[0].startsWith('全部') &&
        JSON.stringify(filterRestored.cards) === JSON.stringify(filterInitial.cards) &&
        JSON.stringify(filterRestored.states) === JSON.stringify(filterInitial.states);
      record(
        'deliverables filter switches and restores',
        filterPendingOk && filterRestoredOk,
        JSON.stringify({ filterInitial, filterPending, filterRestored }),
      );

      const openResult = await cdp.evaluate(`(() => { const b = document.querySelector('.project-card .primary'); if (!b || b.disabled) return false; b.click(); return true; })()`);
      await cdp.waitFor(`location.pathname.startsWith('/results/')`, 'result deep link');
      await cdp.waitFor(`document.querySelector('h1')?.textContent === '成果交付中心'`, 'result heading');
      record('deliverables card opens the result deep link', openResult);
      await nav('交付成果');

      // 4. Delivery approval target evidence switching: the selected artifact button, the preview
      // label (目标) and the rendered content must move together, and move back on restore.
      await nav('交付审批');
      await sleep(500);
      if (faults.has('artifact')) {
        await cdp.evaluate(
          `(() => { document.querySelectorAll('.delivery-artifacts button').forEach((el) => el.remove()); return true; })()`,
        );
      }
      const artifactSetup = JSON.parse(await cdp.evaluate(`(() => {
        const tasks = [...document.querySelectorAll('.delivery-review-task')];
        for (let index = 0; index < tasks.length; index += 1) {
          const buttons = [...tasks[index].querySelectorAll('.delivery-artifacts button')];
          const active = buttons.find((button) => button.classList.contains('active'));
          const target = buttons.find((button) => !button.classList.contains('active'));
          if (buttons.length >= 2 && active !== undefined && target !== undefined) {
            const preview = tasks[index].querySelector('.delivery-artifact-preview');
            return JSON.stringify({
              taskIndex: index,
              active: active.textContent.trim(),
              target: target.textContent.trim(),
              previewLabel: preview?.querySelector('b')?.textContent?.trim() ?? '',
              content: preview?.querySelector('pre')?.textContent ?? '',
              goal: tasks[index].querySelector('.delivery-review-plan p')?.textContent ?? '',
            });
          }
        }
        return JSON.stringify(null);
      })()`));
      const readTaskArtifact = async (taskIndex) =>
        JSON.parse(await cdp.evaluate(`(() => {
          const task = [...document.querySelectorAll('.delivery-review-task')][${String(taskIndex)}];
          if (!task) return JSON.stringify(null);
          const preview = task.querySelector('.delivery-artifact-preview');
          return JSON.stringify({
            active: task.querySelector('.delivery-artifacts button.active')?.textContent?.trim() ?? '',
            previewLabel: preview?.querySelector('b')?.textContent?.trim() ?? '',
            content: preview?.querySelector('pre')?.textContent ?? '',
          });
        })()`));
      const summarizeArtifact = (state) =>
        state === null
          ? null
          : { active: state.active, previewLabel: state.previewLabel, contentLength: state.content.length };
      let artifactOk = false;
      let artifactDetail = 'no task with at least two switchable artifacts';
      if (artifactSetup !== null) {
        const artifactClicked = await cdp.evaluate(`(() => {
          const task = [...document.querySelectorAll('.delivery-review-task')][${String(artifactSetup.taskIndex)}];
          const button = [...task.querySelectorAll('.delivery-artifacts button')].find((item) => item.textContent.trim() === ${JSON.stringify(artifactSetup.target)});
          if (!button) return false;
          button.click();
          return true;
        })()`);
        await sleep(300);
        const switched = await readTaskArtifact(artifactSetup.taskIndex);
        const restoreArtifactClicked = await cdp.evaluate(`(() => {
          const task = [...document.querySelectorAll('.delivery-review-task')][${String(artifactSetup.taskIndex)}];
          const button = [...task.querySelectorAll('.delivery-artifacts button')].find((item) => item.textContent.trim() === ${JSON.stringify(artifactSetup.active)});
          if (!button) return false;
          button.click();
          return true;
        })()`);
        await sleep(200);
        const restored = await readTaskArtifact(artifactSetup.taskIndex);
        artifactOk =
          artifactClicked &&
          switched !== null &&
          restoreArtifactClicked &&
          restored !== null &&
          switched.active === artifactSetup.target &&
          switched.previewLabel === artifactSetup.target &&
          switched.content !== artifactSetup.content &&
          restored.active === artifactSetup.active &&
          restored.previewLabel === artifactSetup.active &&
          restored.content === artifactSetup.content;
        artifactDetail = JSON.stringify({
          active: artifactSetup.active,
          target: artifactSetup.target,
          goal: artifactSetup.goal,
          switched: summarizeArtifact(switched),
          restored: summarizeArtifact(restored),
          contentChanged: switched?.content !== artifactSetup.content,
          contentRestored: restored?.content === artifactSetup.content,
        });
      }
      record('delivery approval target evidence switches and restores', artifactOk, artifactDetail);

      // 5. Planning requirement selection reveals the plan/orchestration pane.
      await nav('规划台');
      await sleep(400);
      const requirementClicked = await cdp.evaluate(`(() => { const b = document.querySelector('.planning-list li button'); if (!b) return false; b.click(); return true; })()`);
      await sleep(700);
      const planningState = JSON.parse(
        await cdp.evaluate(`JSON.stringify({
          active: document.querySelector('.planning-list li button.active') !== null,
          nodes: document.querySelectorAll('.planning-node').length,
          textarea: document.querySelector('.planning-form textarea')?.value?.length ?? 0,
        })`),
      );
      record('planning requirement selection reveals its editor', requirementClicked && planningState.active, JSON.stringify(planningState));

      // 6. Runtime advanced details.
      await nav('运行时');
      await sleep(400);
      const advancedClicked = await cdp.evaluate(`(() => { const s = document.querySelector('.runtime-advanced > summary'); if (!s) return false; s.click(); return true; })()`);
      await sleep(200);
      const advancedOpen = await cdp.evaluate(`document.querySelector('.runtime-advanced')?.hasAttribute('open') === true`);
      record('runtime advanced details expand', advancedClicked && advancedOpen);

      // 7. Language switch round-trip.
      await nav('总览');
      const toEnglish = await clickMatching('.lang-switch button', 'English');
      await cdp.waitFor(`document.querySelector('h1')?.textContent === 'Overview'`, 'English overview');
      const toChinese = await cdp.evaluate(`(() => { const b = document.querySelectorAll('.lang-switch button')[0]; if (!b) return false; b.click(); return true; })()`);
      await cdp.waitFor(`document.querySelector('h1')?.textContent === '总览'`, 'Chinese overview');
      record('language switch round-trips Overview', toEnglish && toChinese);

      // 8. Primary button state evidence on desktop Overview: capture default, hover, focus and
      // pressed states, and record their computed text contrast.
      {
        const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
          nodeId: root.nodeId,
          selector: '.primary',
        });
        const visibleFlags = JSON.parse(
          await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('.primary')].map((el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0 && rect.width > 0.5 && rect.height > 0.5;
          }))`),
        );
        const index = visibleFlags.findIndex((value) => value === true);
        if (index < 0) {
          record('primary button default/hover/focus/active evidence captured', false, 'no visible .primary button on Overview');
        } else {
          const nodeId = nodeIds[index];
          const stateDir = path.join(outDir, 'primary-states');
          mkdirSync(stateDir, { recursive: true });
          const evidence = {};
          const statePairs = [
            ['default', []],
            ['hover', ['hover']],
            ['focus', ['focus', 'focus-visible']],
            ['active', ['hover', 'active']],
          ];
          for (const [state, forcedPseudoClasses] of statePairs) {
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses });
            if (forcedPseudoClasses.length > 0) {
              await cdp.evaluate(
                `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`,
              );
            }
            await cdp.evaluate(
              `(() => { const el = [...document.querySelectorAll('.primary')][${index}]; if (!el) return false; el.scrollIntoView({ block: 'center', inline: 'nearest' }); return true; })()`,
            );
            await sleep(80);
            const rect = JSON.parse(
              await cdp.evaluate(`(() => {
                const el = [...document.querySelectorAll('.primary')][${index}];
                if (!el) return JSON.stringify(null);
                const r = el.getBoundingClientRect();
                return JSON.stringify({ left: r.left, top: r.top, width: r.width, height: r.height });
              })()`),
            );
            if (rect !== null) {
              const margin = 14;
              const x = Math.max(0, rect.left - margin);
              const y = Math.max(0, rect.top - margin);
              const width = Math.min(rect.width + margin * 2, 1440 - x);
              const height = Math.min(rect.height + margin * 2, 900 - y);
              if (width > 0 && height > 0) {
                const shot = await cdp.send('Page.captureScreenshot', {
                  format: 'png',
                  clip: { x, y, width, height, scale: 1 },
                });
                writeFileSync(path.join(stateDir, `overview-${state}.png`), Buffer.from(shot.data, 'base64'));
              }
            }
            const items = JSON.parse(await cdp.evaluate(PRIMARY_CONTRAST));
            evidence[state] =
              items[index] === undefined
                ? null
                : {
                    ratio: items[index].ratio,
                    fg: items[index].fg,
                    bg: items[index].bg,
                    text: items[index].text,
                  };
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
          }
          report.primaryStateEvidence = evidence;
          const ratios = Object.fromEntries(
            Object.entries(evidence).map(([state, item]) => [state, item?.ratio ?? null]),
          );
          const ok = Object.values(evidence).every(
            (item) => item !== null && item.ratio >= PRIMARY_MIN_CONTRAST,
          );
          record('primary button default/hover/focus/active evidence captured', ok, JSON.stringify(ratios));
        }
      }

      // 9. Stage navigation must remain visible through locale switches, for every one of the
      // seven stages and all three viewports (a stage may cover two steps, as Planning does).
      const stageLanguagePages = [
        ['Planning', '规划台', ['sandbox', 'orchestration']],
        ['PlanCanvas', '调整画布', ['canvas']],
        ['Workflows', '工作流', ['implementation']],
        ['DeliveryApproval', '交付审批', ['approval']],
        ['Promotion', '推广', ['promotion']],
        ['Publication', '发布', ['release']],
      ];
      const stageLanguageChecks = [];
      const stageScreenshotDir = path.join(outDir, 'stage-language');
      mkdirSync(stageScreenshotDir, { recursive: true });
      const switchLocale = async (locale) => {
        const current = await cdp.evaluate(`document.documentElement.lang`);
        if (current === locale) return true;
        const clicked = await clickMatching('.lang-switch button', locale === 'en-US' ? 'English' : '中文');
        if (!clicked) return false;
        await cdp.waitFor(`document.documentElement.lang === ${JSON.stringify(locale)}`, `locale ${locale}`);
        await cdp.waitFor(
          `document.querySelector('.lang-switch button[aria-pressed="true"] .lang-code')?.textContent === ${JSON.stringify(locale === 'en-US' ? 'US' : 'CN')}`,
          `language switch marker ${locale}`,
        );
        await sleep(280);
        return true;
      };
      const stageStatePass = (state, expectedStages) =>
        state?.present === true &&
        state.display !== 'none' &&
        state.visibility !== 'hidden' &&
        state.opacity > 0 &&
        state.width > 0 &&
        state.height > 0 &&
        state.allActiveVisible === true &&
        expectedStages.every((id) => state.active.some((item) => item.id === id));
      for (const viewport of VIEWPORTS) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: viewport.width,
          height: viewport.height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        for (const [page, label, expectedStages] of stageLanguagePages) {
          const zhReady = await switchLocale('zh-CN');
          if (!zhReady) throw new Error(`could not switch to zh-CN before ${page}`);
          await nav(label);
          await settle();
          const zh = JSON.parse(await cdp.evaluate(STAGE_NAV_STATE));
          const enReady = await switchLocale('en-US');
          const en = enReady ? JSON.parse(await cdp.evaluate(STAGE_NAV_STATE)) : null;
          if (enReady && (viewport.name === 'phone' || viewport.name === 'tablet')) {
            await cdp.evaluate(`window.scrollTo(0, 0); true`);
            await sleep(80);
            const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
            writeFileSync(
              path.join(stageScreenshotDir, `${viewport.name}-${page}-en.png`),
              Buffer.from(shot.data, 'base64'),
            );
          }
          const zhBackReady = await switchLocale('zh-CN');
          const zhBack = zhBackReady ? JSON.parse(await cdp.evaluate(STAGE_NAV_STATE)) : null;
          const check = {
            viewport: viewport.name,
            page,
            expectedStages,
            zh,
            en,
            zhBack,
            ok:
              stageStatePass(zh, expectedStages) &&
              stageStatePass(en, expectedStages) &&
              stageStatePass(zhBack, expectedStages),
          };
          stageLanguageChecks.push(check);
          if (!check.ok) {
            addFailure(
              'stage-language',
              `${viewport.name} ${page}: current stage is not fully visible across the language switch (zh=${zh?.allActiveVisible}, en=${en?.allActiveVisible}, zhBack=${zhBack?.allActiveVisible}; present zh/en=${zh?.present}/${en?.present}; active zh=${zh?.active?.length ?? 0}, en=${en?.active?.length ?? 0})`,
              { page, viewport: viewport.name },
            );
          }
        }
      }
      const allStageIds = ['sandbox', 'orchestration', 'canvas', 'implementation', 'approval', 'promotion', 'release'];
      const stageLanguageCoverage = {};
      let stageCoverageOk = true;
      for (const viewport of VIEWPORTS) {
        stageLanguageCoverage[viewport.name] = {};
        for (const [phase, key] of [['zh', 'zh'], ['en', 'en'], ['zhAfter', 'zhBack']]) {
          const ids = new Set();
          for (const check of stageLanguageChecks.filter((item) => item.viewport === viewport.name)) {
            for (const item of check[key]?.active ?? []) ids.add(item.id);
          }
          const missing = allStageIds.filter((id) => !ids.has(id));
          stageLanguageCoverage[viewport.name][phase] = { stages: [...ids].sort(), missing };
          if (missing.length > 0) stageCoverageOk = false;
        }
      }
      if (!stageCoverageOk) {
        addFailure(
          'stage-language-coverage',
          `stage language coverage incomplete: ${JSON.stringify(stageLanguageCoverage)}`,
        );
      }
      report.stageLanguage = { checks: stageLanguageChecks, coverage: stageLanguageCoverage };
      for (const viewport of VIEWPORTS) {
        const viewChecks = stageLanguageChecks.filter((check) => check.viewport === viewport.name);
        const coverage = stageLanguageCoverage[viewport.name];
        const viewOk =
          viewChecks.length === stageLanguagePages.length &&
          viewChecks.every((check) => check.ok) &&
          Object.values(coverage).every((entry) => entry.missing.length === 0);
        record(
          `stage navigation remains visible through language switch (${viewport.name})`,
          viewOk,
          JSON.stringify({
            checks: viewChecks.map((check) => ({
              page: check.page,
              ok: check.ok,
              zh: check.zh?.allActiveVisible,
              en: check.en?.allActiveVisible,
              zhBack: check.zhBack?.allActiveVisible,
            })),
            coverage,
          }),
        );
      }
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });

      const interactionErrors = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__pageErrors ?? [])`));
      record('no browser errors during interactions', interactionErrors.length === 0, interactionErrors.slice(0, 3).join(' | '));
      for (const item of interactions) {
        if (!item.ok) {
          addFailure(
            'interaction',
            `${item.name}${item.detail === '' ? '' : ` — ${item.detail}`}`,
          );
        }
      }
      report.interactions = interactions;
    }
  } catch (error) {
    console.error(`[fail] ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    report.failure = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    if (failures.length > 0 && process.exitCode !== 1) {
      process.exitCode = 1;
      const types = [...new Set(failures.map((item) => item.type))];
      report.failure = `${failures.length} visual/interaction assertion failure(s): ${types.join(', ')}`;
      console.error(`[fail] ${report.failure}`);
    }
    report.failures = failures;
    report.assertions = {
      failed: failures.length,
      types: [...new Set(failures.map((item) => item.type))],
    };
    if (report.screenshotSummary !== undefined) {
      report.screenshotSummary.complete =
        report.screenshotSummary.complete === true && failures.length === 0;
      report.screenshotSummary.failedAssertions = failures.length;
    }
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
