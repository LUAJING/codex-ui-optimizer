#!/usr/bin/env node
// Codex 界面优化器 · 常驻程序：通过本机调试端口连接 Codex 桌面版，把 inject.js 注入每个窗口，
// 负责技能汉化（调用 codex 命令行翻译，结果缓存在 ~/.codex-ui-optimizer），以及自动带端口启动 Codex。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createTranslator } from './translate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOME = os.homedir();
const DIR = process.env.CODEX_UI_HOME || path.join(HOME, '.codex-ui-optimizer');
// 从旧版本（Codex 快捷栏）迁移数据目录
const OLD_DIR = path.join(HOME, '.codex-quickbar');
if (!process.env.CODEX_UI_HOME && !fs.existsSync(DIR) && fs.existsSync(OLD_DIR)) { try { fs.renameSync(OLD_DIR, DIR); } catch {} }
fs.mkdirSync(DIR, { recursive: true });

const DEFAULTS = {
  port: 9339,
  buttons: ['status', 'goal', 'plan-mode'],
  skillButton: true,
  hideStatusIds: true,
  translate: true,
  prewarm: true,
  model: null,
  reasoningEffort: 'low',
  batchSize: 25,
  concurrency: 2,
  codexBin: null,
  autoRelaunch: true,
  autoRelaunchWindow: 30,
  openAtLogin: true,
  codexApp: null,
};
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const CFG = { ...DEFAULTS, ...readJSON(path.join(DIR, 'config.json'), {}) };
if (process.env.CODEX_UI_PORT) CFG.port = Number(process.env.CODEX_UI_PORT);

const log = (...a) => console.log(new Date().toISOString().replace('T', ' ').slice(0, 19), ...a);
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const trKey = (name, desc) => name + '|' + fnv(desc || '');
const titleCase = (id) => id.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const hasCJK = (s) => /[\u3400-\u9fff]/.test(s || '');

function findCodex() {
  const cands = [CFG.codexBin, path.join(HOME, '.local/bin/codex'), '/opt/homebrew/bin/codex', '/usr/local/bin/codex'].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  try { return execFileSync('/bin/zsh', ['-lc', 'command -v codex'], { encoding: 'utf8' }).trim() || null; } catch { return null; }
}
const CODEX = findCodex();

const INJECT_SRC = fs.readFileSync(path.join(HERE, 'inject.js'), 'utf8');
const pageConfig = { buttons: CFG.buttons, skillButton: CFG.skillButton, hideStatusIds: CFG.hideStatusIds };
pageConfig.build = fnv(INJECT_SRC + JSON.stringify(pageConfig));
const BOOT = `window.__CQB_CONFIG = ${JSON.stringify(pageConfig)};\n${INJECT_SRC}`;

// ---------- 界面设置（底栏按钮、logo；在 Codex 里点底栏最右边的 logo 修改） ----------
const UI_FILE = path.join(DIR, 'ui.json');
let uiSettings = readJSON(UI_FILE, null);
function cleanSettings(s) {
  if (!s || typeof s !== 'object') return null;
  const buttons = Array.isArray(s.buttons) ? s.buttons.slice(0, 20).map((b) => (typeof b === 'string' ? b
    : b && typeof b.id === 'string' ? { id: b.id, label: String(b.label || b.id).slice(0, 20), title: String(b.title || '').slice(0, 80) } : null)).filter(Boolean) : undefined;
  let logo = typeof s.logo === 'string' ? s.logo : null;
  if (logo && (logo.length > 400000 || !/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(logo))) logo = null;
  return { buttons, hideStatusIds: typeof s.hideStatusIds === 'boolean' ? s.hideStatusIds : undefined, logo };
}
function saveSettings(s, from) {
  const clean = cleanSettings(s);
  if (!clean) return;
  uiSettings = clean;
  const tmp = UI_FILE + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(clean, null, 2)); fs.renameSync(tmp, UI_FILE); } catch (e) { log('保存界面设置失败：' + e.message); return; }
  log(`已保存界面设置：${(clean.buttons || []).map((b) => (typeof b === 'string' ? b : b.id)).join('、') || '（无按钮）'}${clean.logo ? '，自定义 logo' : ''}`);
  for (const ss of sessions.values()) if (ss !== from && ss.ready) ss.eval(`window.__cqb && window.__cqb.onSettings && window.__cqb.onSettings(${JSON.stringify(clean)})`).catch(() => {});
}

// ---------- 翻译 ----------
const sessions = new Map(); // targetId -> session
const broadcast = (expr) => { for (const s of sessions.values()) s.eval(expr).catch(() => {}); };
const overrides = () => readJSON(path.join(DIR, 'overrides.json'), {});

const translator = CFG.translate && CODEX
  ? createTranslator({
    codexBin: CODEX, workDir: path.join(DIR, 'work'), cacheFile: path.join(DIR, 'translations.json'),
    model: CFG.model, effort: CFG.reasoningEffort, batchSize: CFG.batchSize, concurrency: CFG.concurrency, log,
    onResult: (res) => broadcast(`window.__cqb && window.__cqb.onTranslations(${JSON.stringify(res)})`),
    onFail: (keys) => broadcast(`window.__cqb && window.__cqb.onTranslationFailed(${JSON.stringify(keys)})`),
  })
  : null;
if (CFG.translate && !CODEX) log('没有找到 codex 命令行，技能汉化已关闭');

// 启动时预先翻译：从 codex app-server 拿到技能清单，把还没翻译的排进队列
async function prewarm() {
  if (!translator || !CFG.prewarm) return;
  let skills;
  try { skills = await listSkillsViaAppServer(); } catch (e) { log('预翻译：读取技能清单失败：' + e.message); return; }
  const items = [];
  const groups = new Set();
  for (const s of skills) {
    const desc = s.interface?.shortDescription || s.description || '';
    const displayName = s.interface?.displayName || titleCase(s.name.includes(':') ? s.name.split(':').pop() : s.name);
    if (hasCJK(displayName) && hasCJK(desc)) continue;
    items.push({ key: trKey(s.name, desc), name: s.name, displayName, desc });
    if (s.pluginId) groups.add(s.pluginId.split('@')[0]);
  }
  for (const g of groups) items.push({ key: trKey('@group:plugin:' + g, ''), name: '@group:plugin:' + g, displayName: titleCase(g), desc: '', isGroup: true });
  const missing = items.filter((i) => !translator.has(i.key));
  log(`预翻译：共 ${items.length} 项需要中文，其中 ${missing.length} 项还没有翻译`);
  translator.enqueue(missing);
}

function listSkillsViaAppServer() {
  return new Promise((resolve, reject) => {
    const p = spawn(CODEX, ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const rl = readline.createInterface({ input: p.stdout });
    const pending = new Map();
    let id = 0;
    const call = (method, params) => new Promise((res) => { const i = ++id; pending.set(i, res); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); });
    rl.on('line', (l) => { try { const m = JSON.parse(l); if (m.id !== undefined && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } } catch {} });
    const timer = setTimeout(() => { p.kill(); reject(new Error('app-server 超时')); }, 30000);
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    (async () => {
      await call('initialize', { clientInfo: { name: 'codex-ui-optimizer', title: 'Codex 界面优化器', version: '0.3.0' } });
      p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized' }) + '\n');
      const r = await call('skills/list', { cwds: [HOME], forceReload: false });
      clearTimeout(timer);
      p.kill();
      if (r.error) return reject(new Error(r.error.message || 'skills/list 出错'));
      const data = r.result?.data || [];
      resolve(data.flatMap((d) => d.skills || []).filter((s) => s.enabled !== false));
    })().catch((e) => { clearTimeout(timer); p.kill(); reject(e); });
  });
}

// ---------- 调试协议连接 ----------
const DETACH = process.argv.includes('--detach');
function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let id = 0;
  const send = (method, params = {}) => new Promise((res, rej) => {
    if (ws.readyState !== WebSocket.OPEN) return rej(new Error('closed'));
    const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  const session = { id: target.id, url: target.url, ws, send, eval: evalJs };

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
    if (m.method === 'Runtime.bindingCalled' && m.params.name === 'cqbBridge') onBridge(session, m.params.payload);
  };
  ws.onclose = () => { sessions.delete(target.id); for (const p of pending.values()) p.rej(new Error('closed')); log(`窗口已断开：${target.url}`); };
  ws.onerror = () => {};
  ws.onopen = async () => {
    session.ready = true;
    if (DETACH) return;
    try {
      await send('Runtime.enable');
      await send('Runtime.addBinding', { name: 'cqbBridge' });
      await send('Page.enable');
      await send('Page.addScriptToEvaluateOnNewDocument', { source: BOOT });
      const r = await evalJs(BOOT);
      log(`已注入窗口（${r}）：${target.url}`);
    } catch (e) { log('注入失败：' + e.message); }
  };
  sessions.set(target.id, session);
  return session;
}

function onBridge(session, payload) {
  let msg;
  try { msg = JSON.parse(payload); } catch { return; }
  if (msg.type === 'hello') {
    session.eval(`window.__cqb && (window.__cqb.onOverrides(${JSON.stringify(overrides())}), window.__cqb.onTranslations(${JSON.stringify(translator ? translator.all() : {})}))`).catch(() => {});
    if (uiSettings) session.eval(`window.__cqb && window.__cqb.onSettings && window.__cqb.onSettings(${JSON.stringify(uiSettings)})`).catch(() => {});
  } else if (msg.type === 'saveSettings') {
    saveSettings(msg.settings, session);
  } else if (msg.type === 'translate') {
    if (!translator) { session.eval(`window.__cqb && window.__cqb.onTranslationFailed(${JSON.stringify((msg.items || []).map((i) => i.key))})`).catch(() => {}); return; }
    const all = translator.all();
    const known = {};
    const todo = [];
    for (const it of msg.items || []) (all[it.key] ? (known[it.key] = all[it.key]) : todo.push(it));
    if (Object.keys(known).length) session.eval(`window.__cqb && window.__cqb.onTranslations(${JSON.stringify(known)})`).catch(() => {});
    if (todo.length) { log(`界面请求翻译 ${todo.length} 项`); translator.enqueue(todo); }
  }
}

let warned = false;
async function scan() {
  let list;
  try {
    list = await (await fetch(`http://127.0.0.1:${CFG.port}/json/list`, { signal: AbortSignal.timeout(2000) })).json();
  } catch {
    if (!warned) { log(`等待 Codex 打开调试端口 ${CFG.port}…（请用 codex-ui start 启动 Codex）`); warned = true; }
    return;
  }
  if (warned) { log('已连上 Codex'); warned = false; }
  for (const t of list) {
    if (t.type === 'page' && t.url.startsWith('app://-/') && t.webSocketDebuggerUrl && !sessions.has(t.id)) connect(t);
  }
}

// ---------- 入口 ----------
if (DETACH) {
  // 从所有窗口移除快捷栏后退出
  await scan();
  await new Promise((r) => setTimeout(r, 800));
  for (const s of sessions.values()) { try { await s.eval('window.__cqb && window.__cqb.destroy(), "removed"'); } catch {} s.ws.close(); }
  log('已从 Codex 界面移除优化');
  process.exit(0);
}

// ---------- 自启动 ----------
// 1. 发现 Codex 刚启动（不超过 autoRelaunchWindow 秒）却没带调试端口时，自动退出并带端口重开。
//    只处理刚打开的情况，所以不会打断正在进行的任务。
// 2. 开机后第一次运行时，如果 Codex 没开，就带端口打开它。
const BUNDLE_ID = 'com.openai.codex';
const sh = (cmd) => { try { return execFileSync('/bin/sh', ['-c', cmd], { encoding: 'utf8', timeout: 10000 }).trim(); } catch { return ''; } };
const portAlive = async () => { try { await fetch(`http://127.0.0.1:${CFG.port}/json/version`, { signal: AbortSignal.timeout(1500) }); return true; } catch { return false; } };
const parseEtime = (s) => { const m = s.trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/); return m ? ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + +m[3] * 60 + +m[4]) : Infinity; };
// 找到 Codex 桌面版的主程序路径（检查常见安装位置的 Info.plist，不用 osascript，避免卡顿）
let codexExe = null;
function findCodexExe() {
  const names = CFG.codexApp ? [CFG.codexApp] : ['ChatGPT.app', 'Codex.app'];
  const dirs = CFG.codexApp ? [''] : ['/Applications', path.join(HOME, 'Applications')];
  for (const d of dirs) for (const n of names) {
    const app = d ? path.join(d, n) : n;
    const plist = path.join(app, 'Contents/Info.plist');
    if (!fs.existsSync(plist)) continue;
    const id = sh(`/usr/bin/plutil -extract CFBundleIdentifier raw -o - "${plist}"`);
    if (id !== BUNDLE_ID) continue;
    const exe = sh(`/usr/bin/plutil -extract CFBundleExecutable raw -o - "${plist}"`);
    return path.join(app, 'Contents/MacOS', exe || 'ChatGPT');
  }
  return null;
}
function codexMain() {
  if (!codexExe) codexExe = findCodexExe();
  if (!codexExe) return null;
  for (const line of sh('/bin/ps -axo pid=,etime=,command=').split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/);
    if (m && (m[3] === codexExe || m[3].startsWith(codexExe + ' '))) return { pid: +m[1], age: parseEtime(m[2]), args: m[3] };
  }
  return null;
}
const openCodexWithPort = () => sh(`/usr/bin/open -b ${BUNDLE_ID} --args --remote-debugging-port=${CFG.port}`);

const handled = new Set();
let relaunching = false;
async function watchCodex() {
  if (!CFG.autoRelaunch || relaunching) return;
  const p = codexMain();
  if (!p || handled.has(p.pid) || p.args.includes('--remote-debugging-port') || (await portAlive())) return;
  handled.add(p.pid);
  if (p.age > CFG.autoRelaunchWindow) { log(`Codex 已运行 ${p.age} 秒且没带调试端口，为避免打断任务不自动重开（可运行 codex-ui start --restart）`); return; }
  relaunching = true;
  log(`发现 Codex 刚打开但没带调试端口，正在带端口重开…`);
  try {
    // 正常退出（等同于 ⌘Q）；Electron 收到 SIGTERM 会走完整的退出流程
    try { process.kill(p.pid, 'SIGTERM'); } catch {}
    for (let i = 0; i < 40 && codexMain(); i++) await new Promise((r) => setTimeout(r, 500));
    if (codexMain()) { log('Codex 没有退出，放弃自动重开'); return; }
    openCodexWithPort();
    log('已带调试端口重新打开 Codex');
  } finally { relaunching = false; }
}

function openAtBoot() {
  if (!CFG.openAtLogin) return;
  const boot = (sh('/usr/sbin/sysctl -n kern.boottime').match(/sec = (\d+)/) || [])[1];
  const marker = path.join(DIR, 'last-boot');
  if (!boot || readJSON(marker, null) === boot) return;
  fs.writeFileSync(marker, JSON.stringify(boot));
  if (Date.now() / 1000 - Number(boot) > 900) return; // 不是刚开机（比如手动安装时），不主动打开
  if (!codexMain()) { log('开机后自动打开 Codex'); openCodexWithPort(); }
}

log(`Codex 界面优化器已启动（端口 ${CFG.port}，按钮：${CFG.buttons.map((b) => (typeof b === 'string' ? b : b.id)).join('、')}，汉化：${translator ? '开' : '关'}）`);
openAtBoot();
await watchCodex();
await scan();
setInterval(async () => { await watchCodex(); await scan(); }, 2000);
prewarm();
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));
