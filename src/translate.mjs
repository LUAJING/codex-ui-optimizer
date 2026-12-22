// 用本机的 codex 命令行把技能名称和说明翻译成中文，并缓存到本地。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, name_zh: { type: 'string' }, desc_zh: { type: 'string' } },
        required: ['id', 'name_zh', 'desc_zh'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

const PROMPT = `你是软件界面本地化译者。把下面每个 Codex 技能的名称和说明翻成简体中文，用于技能下拉菜单。不要读取文件，不要执行命令，直接输出结果。
要求：
- name_zh：2–10 个汉字的功能名，读起来像菜单项；品牌、产品和技术专名保留原文（如 Figma、Canva、GSAP、PDF、Remotion、HyperFrames），Lark 译为“飞书”。去掉名称里重复的插件前缀（如 “Figma: Figma Use” 译为 “Figma 操作”）。
- desc_zh：不超过 28 个汉字的一句话，说清用途；不要以“用于”“该技能”“当用户”开头，结尾不加句号。说明为空时 desc_zh 返回空字符串。
- isGroup 为 true 的条目是插件分组名，只翻 name_zh（品牌名保留原文），desc_zh 为空。
- 只输出 JSON：{"items":[{"id":"…","name_zh":"…","desc_zh":"…"}]}，id 原样返回，条目数与输入一致。
输入：
`;

export function createTranslator({ codexBin, workDir, cacheFile, model, effort = 'low', batchSize = 25, concurrency = 2, log = console.log, onResult, onFail }) {
  fs.mkdirSync(workDir, { recursive: true });
  const schemaPath = path.join(workDir, 'schema.json');
  fs.writeFileSync(schemaPath, JSON.stringify(SCHEMA));

  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')).items || {}; } catch {}
  const save = () => {
    const tmp = cacheFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, items: cache }, null, 1));
    fs.renameSync(tmp, cacheFile);
  };

  const queue = [];
  const queued = new Set();
  let running = 0;
  let seq = 0;

  function enqueue(items) {
    for (const it of items) {
      if (!it || !it.key || cache[it.key] || queued.has(it.key)) continue;
      queued.add(it.key);
      queue.push(it);
    }
    pump();
  }

  function pump() {
    while (running < concurrency && queue.length) {
      const batch = queue.splice(0, batchSize);
      running++;
      runBatch(batch)
        .then((res) => {
          Object.assign(cache, res);
          save();
          onResult && onResult(res);
          const missing = batch.filter((b) => !res[b.key]).map((b) => b.key);
          if (missing.length) onFail && onFail(missing);
        })
        .catch((e) => {
          log(`翻译失败（${batch.length} 项）：${e.message}`);
          onFail && onFail(batch.map((b) => b.key));
        })
        .finally(() => {
          batch.forEach((b) => queued.delete(b.key));
          running--;
          pump();
        });
    }
  }

  function runBatch(batch) {
    const id = ++seq;
    const outPath = path.join(workDir, `out-${process.pid}-${id}.json`);
    const input = batch.map((b, i) => ({ id: String(i), name: b.displayName || b.name, desc: (b.desc || '').slice(0, 600), ...(b.isGroup ? { isGroup: true } : {}) }));
    const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '-s', 'read-only', '-C', workDir,
      '--output-schema', schemaPath, '-o', outPath, '-c', `model_reasoning_effort="${effort}"`];
    if (model) args.push('-m', model);
    args.push('-');
    log(`开始翻译 ${batch.length} 项（批次 ${id}）`);
    const started = Date.now();
    return new Promise((resolve, reject) => {
      const p = spawn(codexBin, args, { stdio: ['pipe', 'ignore', 'pipe'], env: process.env });
      let err = '';
      p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
      const timer = setTimeout(() => { p.kill('SIGTERM'); }, 300000);
      p.on('error', (e) => { clearTimeout(timer); reject(e); });
      p.on('close', (code) => {
        clearTimeout(timer);
        let out;
        try { out = JSON.parse(fs.readFileSync(outPath, 'utf8')); } catch {
          return reject(new Error(`codex 退出码 ${code}，没有输出。${err.trim().split('\n').slice(-3).join(' ')}`));
        } finally { fs.rm(outPath, { force: true }, () => {}); }
        const res = {};
        for (const r of out.items || []) {
          const b = batch[Number(r.id)];
          if (!b || !r.name_zh) continue;
          res[b.key] = { n: r.name_zh.trim(), d: (r.desc_zh || '').trim(), at: Date.now() };
        }
        log(`批次 ${id} 完成：${Object.keys(res).length}/${batch.length} 项，用时 ${Math.round((Date.now() - started) / 1000)} 秒`);
        resolve(res);
      });
      p.stdin.end(PROMPT + JSON.stringify(input));
    });
  }

  return { enqueue, all: () => cache, has: (k) => !!cache[k], pendingCount: () => queue.length + running };
}
