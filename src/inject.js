// Codex 界面优化器：注入到 Codex 桌面版界面里的脚本。
// 在输入框底栏加入常用斜杠命令按钮和一个技能下拉菜单。
// 所有操作都走原生的「/」「$」菜单完成，不直接改动应用内部状态。
(() => {
  const VERSION = '0.2.0';
  const CFG = Object.assign({ buttons: ['status', 'goal', 'plan-mode'], skillButton: true, hideStatusIds: true }, window.__CQB_CONFIG || {});
  const BUILD = VERSION + '-' + (CFG.build || 'dev');
  if (window.__cqb && window.__cqb.build === BUILD) return 'already-injected';
  if (window.__cqb) { try { window.__cqb.destroy(); } catch {} }

  // ---------- 图标（16px，线条随文字颜色） ----------
  const svg = (body, extra = '') =>
    `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;
  const ICON = {
    gauge: svg('<path d="M3.76 12.24A6 6 0 1 1 12.24 12.24"/><path d="M8 8.6l2.3-2.6"/><circle cx="8" cy="8.6" r=".95" fill="currentColor" stroke="none"/>'),
    target: svg('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="3.1"/><circle cx="8" cy="8" r=".95" fill="currentColor" stroke="none"/>'),
    bulb: svg('<path d="M8 1.9a4.2 4.2 0 0 0-2.4 7.65c.45.32.7.8.7 1.33v.62h3.4v-.62c0-.53.25-1.01.7-1.33A4.2 4.2 0 0 0 8 1.9z"/><path d="M6.6 13.9h2.8"/>'),
    spark: svg('<path d="M7 2.2l1.25 3.3 3.3 1.25-3.3 1.25L7 11.3 5.75 8 2.45 6.75l3.3-1.25z"/><path d="M12.2 10.2l.55 1.4 1.4.55-1.4.55-.55 1.4-.55-1.4-1.4-.55 1.4-.55z"/>'),
    chevron: svg('<path d="M4.75 6.5 8 9.75l3.25-3.25"/>', 'class="cqb-chev"'),
    search: svg('<circle cx="7.2" cy="7.2" r="4.3"/><path d="m10.4 10.4 3 3"/>'),
    dot: svg('<circle cx="8" cy="8" r="2.2" fill="currentColor" stroke="none"/>'),
    close: svg('<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>', 'class="cqb-x"'),
  };

  // 常用斜杠命令的中文名和图标；其它命令可在配置里用 {id,label} 自定义
  const CMD_META = {
    status: { label: '状态', title: '显示聊天 ID、上下文用量和速率限制', icon: ICON.gauge },
    goal: { label: '目标', title: '设置要持续追求的目标', icon: ICON.target },
    'plan-mode': { label: '计划', title: '使用“计划”技能', icon: ICON.bulb },
    compact: { label: '压缩', title: '压缩此聊天的上下文', icon: ICON.dot },
    side: { label: '侧边', title: '发起侧边聊天', icon: ICON.dot },
    rename: { label: '重命名', title: '重命名当前聊天', icon: ICON.dot },
    memories: { label: '记忆', title: '记忆', icon: ICON.dot },
    sketch: { label: '绘图', title: '绘制草图', icon: ICON.dot },
  };
  const commands = (CFG.buttons || []).map((b) => {
    const id = typeof b === 'string' ? b : b.id;
    const meta = CMD_META[id] || { label: id, title: '/' + id, icon: ICON.dot };
    return { id, label: (typeof b === 'object' && b.label) || meta.label, title: meta.title, icon: meta.icon };
  });

  // ---------- 样式 ----------
  const CSS = `
  .cqb-bar{display:flex;align-items:center;gap:2px;flex-shrink:0;min-width:0}
  .cqb-sep{width:1px;height:16px;margin:0 4px;flex-shrink:0;background:color-mix(in oklab,var(--color-border,rgba(0,0,0,.08)) 70%,transparent)}
  .cqb-btn{display:inline-flex;align-items:center;gap:4px;flex-shrink:0;white-space:nowrap;cursor:pointer;
    height:var(--spacing-token-button-composer,28px);padding:0 var(--padding-button-composer-inline,8px);
    border:1px solid transparent;border-radius:9999px;background:transparent;
    color:var(--color-text-tertiary);font:inherit;font-size:var(--text-button-composer,var(--text-sm,13px));
    line-height:var(--line-height-button-composer,18px);-webkit-app-region:no-drag}
  .cqb-btn:hover{background:var(--color-background-secondary-ghost-hover);color:var(--color-text-secondary)}
  .cqb-btn:active,.cqb-btn[aria-expanded=true]{background:var(--color-background-secondary-ghost-active,var(--color-background-secondary-ghost-hover));color:var(--color-text)}
  .cqb-btn:focus-visible{outline:2px solid var(--color-text-accent,#0285ff);outline-offset:-1px}
  .cqb-btn[data-busy]{opacity:.55;pointer-events:none}
  .cqb-btn[aria-pressed=true]{color:var(--color-text);background:var(--color-background-secondary-ghost-hover)}
  .cqb-btn[data-mode][aria-pressed=true]{color:var(--color-text-accent,#0169cc);background:color-mix(in oklab,var(--color-text-accent,#0169cc) 11%,transparent)}
  .cqb-btn[data-mode][aria-pressed=true]:hover{background:color-mix(in oklab,var(--color-text-accent,#0169cc) 17%,transparent)}
  .cqb-btn .cqb-x{display:none}
  .cqb-btn[data-mode][aria-pressed=true]:hover .cqb-x{display:block}
  .cqb-btn[data-mode][aria-pressed=true]:hover .cqb-x + svg{display:none}
  [data-cqb-hidden]{display:none!important}
  .cqb-btn svg{flex-shrink:0}
  .cqb-skill-btn{gap:3px;padding-inline-end:6px}
  .cqb-chev{width:12px;height:12px;opacity:.8;transition:transform .15s}
  .cqb-btn[aria-expanded=true] .cqb-chev{transform:rotate(180deg)}
  @container composer-footer (max-width: 520px){
    .cqb-bar .cqb-label{display:none}
    .cqb-bar .cqb-btn:not(.cqb-skill-btn){padding:0;width:var(--spacing-token-button-composer,28px);justify-content:center}
  }
  html.cqb-hiding [data-composer-overlay-floating-ui]{opacity:0!important;pointer-events:none!important}

  .cqb-panel{position:fixed;z-index:2147483000;display:flex;flex-direction:column;box-sizing:border-box;
    width:min(560px,calc(100vw - 24px));max-height:min(460px,calc(100vh - 140px));padding:6px;
    background:var(--color-surface-elevated-secondary,#fff);color:var(--color-text);
    border:1px solid var(--color-border,rgba(0,0,0,.08));border-radius:16px;
    box-shadow:0 12px 40px rgba(0,0,0,.10),0 2px 6px rgba(0,0,0,.05);
    font-family:var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);font-size:13px;line-height:18px;
    animation:cqb-in .12s ease-out}
  @keyframes cqb-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
  .cqb-search{display:flex;align-items:center;gap:8px;padding:6px 8px 10px;margin-bottom:4px;color:var(--color-text-tertiary);
    border-bottom:1px solid var(--color-border,rgba(0,0,0,.08))}
  .cqb-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--color-text);font:inherit;font-size:14px;line-height:20px}
  .cqb-search input::placeholder{color:var(--color-text-tertiary)}
  .cqb-note{flex-shrink:0;font-size:12px;color:var(--color-text-tertiary)}
  .cqb-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
  .cqb-head{padding:10px 8px 4px;font-size:12px;color:var(--color-text-tertiary)}
  .cqb-head:first-child{padding-top:4px}
  .cqb-row{display:flex;flex-direction:column;gap:1px;width:100%;box-sizing:border-box;padding:6px 8px;border:0;border-radius:12px;
    background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
  .cqb-row[aria-selected=true]{background:var(--color-background-secondary-ghost-hover)}
  .cqb-l1{display:flex;align-items:baseline;gap:6px;min-width:0}
  .cqb-name{flex-shrink:0;max-width:65%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
  .cqb-en{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--color-text-tertiary)}
  .cqb-desc{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--color-text-secondary)}
  .cqb-empty{padding:24px 8px;text-align:center;color:var(--color-text-tertiary)}
  .cqb-toast{position:fixed;z-index:2147483001;padding:8px 12px;border-radius:10px;font-size:13px;
    background:var(--color-text,#1a1c1f);color:var(--color-surface-elevated-secondary,#fff);box-shadow:0 6px 20px rgba(0,0,0,.15);
    animation:cqb-in .12s ease-out}
  `;

  // ---------- 工具函数 ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
  const trKey = (name, desc) => name + '|' + fnv(desc || '');
  const titleCase = (id) => id.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  const hasCJK = (s) => /[\u3400-\u9fff]/.test(s || '');
  const fiberOf = (el) => { const k = Object.keys(el).find((k) => k.startsWith('__reactFiber$')); return k ? el[k] : null; };
  const bridge = (msg) => { try { if (typeof window.cqbBridge === 'function') { window.cqbBridge(JSON.stringify(msg)); return true; } } catch {} return false; };
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  async function waitFor(fn, timeout = 2000, step = 40) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(step); }
    return null;
  }

  // ---------- 与原生输入框交互 ----------
  const composerRootOf = (el) => { let n = el; while (n && !n.querySelector?.('[data-codex-composer="true"]')) n = n.parentElement; return n; };
  const findOverlay = () => {
    const o = document.querySelector('[data-composer-overlay-floating-ui]');
    return o && o.querySelector('button[data-list-navigation-item]') ? o : null;
  };

  function caretToEnd(ce) {
    ce.focus();
    const r = document.createRange();
    r.selectNodeContents(ce);
    r.collapse(false);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  // 读取原生弹出菜单背后的数据：返回 [{key, data, el}]
  function readMenu(ov) {
    const btns = [...ov.querySelectorAll('button[data-list-navigation-item]')];
    if (!btns.length) return [];
    let f = fiberOf(btns[0]); let sections = null;
    for (let i = 0; f && i < 40; i++, f = f.return) {
      const p = f.memoizedProps;
      if (p && Array.isArray(p.sections) && typeof p.onSelect === 'function') { sections = p.sections; break; }
    }
    if (!sections) return [];
    const flat = sections.flatMap((s) => s.items || []);
    const elByIndex = new Map();
    for (const b of btns) {
      let g = fiberOf(b);
      for (let i = 0; g && i < 6; i++, g = g.return) {
        const p = g.memoizedProps;
        if (p && typeof p.itemIndex === 'number') { elByIndex.set(p.itemIndex, b); break; }
      }
    }
    return flat.map((it, i) => ({ key: it.key, item: it, data: it?.content?.props?.item ?? null, el: elByIndex.get(i) || null }));
  }

  // 找到输入框背后的 ProseMirror 编辑器（挂在上层 React 组件的 composerController.view 上）
  function editorViewOf(ce) {
    if (ce.__cqbView && ce.__cqbView.dom === ce) return ce.__cqbView;
    const isView = (o) => o && typeof o === 'object' && o.dom === ce && o.state && o.state.doc && typeof o.dispatch === 'function';
    let el = ce; let fk;
    while (el && !(fk = Object.keys(el).find((k) => k.startsWith('__reactFiber$')))) el = el.parentElement;
    let f = el && el[fk];
    for (let i = 0; f && i < 40; i++, f = f.return) {
      const p = f.memoizedProps;
      if (p && typeof p === 'object') {
        for (const v of Object.values(p)) {
          if (isView(v)) return (ce.__cqbView = v);
          if (v && typeof v === 'object' && !v.$$typeof && isView(v.view)) return (ce.__cqbView = v.view);
        }
      }
    }
    return null;
  }
  const docIsEmpty = (doc) => doc.childCount === 1 && doc.firstChild.content.size === 0;

  // 把草稿放回输入框：输入框是空的就整体还原；命令插入了内容（比如技能标签）就把草稿接在后面
  function restoreDraft(view, saved) {
    const cur = view.state.doc;
    let tr = view.state.tr;
    if (docIsEmpty(cur)) tr = tr.replaceWith(0, cur.content.size, saved.content);
    else {
      const end = cur.content.size - 1; // 最后一段文字的末尾
      tr = tr.replace(end, end, saved.slice(1, saved.content.size - 1));
    }
    const Sel = view.state.selection.constructor;
    try { tr = tr.setSelection(Sel.atEnd(tr.doc)); } catch {}
    view.dispatch(tr);
  }

  let busy = false;
  // 在空输入框里输入触发符（/ 或 $），在隐藏的原生菜单里完成操作。
  // 输入框里有草稿时，先完整保存草稿再清空，操作完成后原样放回，避免原生命令清空草稿。
  // fn(overlay) 返回 true 表示已选中菜单项（触发符会被原生逻辑替换掉）；否则把输入的字符删回去。
  async function viaTrigger(root, trigger, fn) {
    const ce = root && root.querySelector('[data-codex-composer="true"]');
    if (!ce) { toast('找不到输入框'); return false; }
    if (busy) return false;
    const view = editorViewOf(ce);
    const hasDraft = view ? !docIsEmpty(view.state.doc) : !!(ce.innerText || '').trim();
    if (hasDraft && !view) { toast('输入框里有内容，请先清空再使用这个按钮', root.querySelector('.cqb-bar') || ce); return false; }
    busy = true;
    const html = document.documentElement;
    html.classList.add('cqb-hiding');
    const saved = hasDraft ? view.state.doc : null;
    let ok = false;
    try {
      if (findOverlay()) { ce.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(60); }
      if (saved) view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
      caretToEnd(ce);
      document.execCommand('insertText', false, trigger);
      const ov = await waitFor(findOverlay, 2500);
      ok = ov ? await fn(ov) : false;
      if (!ok) { caretToEnd(ce); document.execCommand('delete'); }
      return ok;
    } catch (e) {
      console.warn('[codex-ui]', e);
      return false;
    } finally {
      await sleep(250);
      if (saved) {
        try {
          const now = view.state.doc;
          if (!ok && !docIsEmpty(now) && now.textContent.trim() === trigger) view.dispatch(view.state.tr.delete(0, now.content.size));
          if (!(saved.textContent && view.state.doc.textContent.includes(saved.textContent))) restoreDraft(view, saved);
        } catch (e) { console.warn('[codex-ui] 恢复草稿失败', e); toast('草稿恢复失败，可按 ⌘Z 撤销找回'); }
      }
      html.classList.remove('cqb-hiding');
      busy = false;
    }
  }

  async function runCommand(btn, cmd) {
    btn.setAttribute('data-busy', '');
    let found = false;
    const ok = await viaTrigger(composerRootOf(btn), '/', async () => {
      const entry = await waitFor(() => { const o = findOverlay(); return o && readMenu(o).find((x) => x.key === cmd.id && x.el); }, 1200);
      if (!entry) return false;
      found = true;
      if (entry.data && entry.data.submenu) document.documentElement.classList.remove('cqb-hiding');
      entry.el.click();
      return true;
    });
    btn.removeAttribute('data-busy');
    if (!ok) toast(found ? `「${cmd.label}」执行失败` : `当前聊天里没有「${cmd.label}」命令`, btn);
  }

  // ---------- 技能列表 ----------
  let skillCache = { at: 0, items: [] };
  let tr = {}; // trKey -> {n, d}
  let overrides = {}; // 技能名 -> {n, d}
  const pending = new Set();

  function skillFromEntry(x) {
    const d = x.data;
    if (!d || d.kind !== 'skill') return null;
    let raw = null;
    const walk = (el, depth) => {
      if (!el || raw || depth > 5) return;
      if (Array.isArray(el)) { el.forEach((e) => walk(e, depth + 1)); return; }
      if (typeof el !== 'object') return;
      if (el.props && el.props.skill) { raw = el.props.skill; return; }
      walk(el.props && el.props.children, depth + 1);
    };
    walk(x.item.placeholder, 0);
    const desc = d.description || '';
    return {
      key: x.key, name: d.name, displayName: d.displayName || titleCase(d.name), desc, path: d.path,
      scope: (raw && raw.scope) || 'user', pluginId: (raw && raw.pluginId) || null, tk: trKey(d.name, desc),
    };
  }

  async function loadSkills(root, force = false) {
    if (!force && skillCache.items.length && Date.now() - skillCache.at < 120000) return skillCache.items;
    let items = null;
    await viaTrigger(root, '$', async () => {
      const entries = await waitFor(() => { const o = findOverlay(); const m = o && readMenu(o); return m && m.length ? m : null; }, 1500);
      items = entries ? entries.map(skillFromEntry).filter(Boolean) : null;
      return false; // 只读取，不选择：把「$」删回去
    });
    if (items && items.length) skillCache = { at: Date.now(), items };
    requestTranslations(skillCache.items);
    return skillCache.items;
  }

  function groupOf(s) {
    if (s.pluginId) { const id = s.pluginId.split('@')[0]; return { id: 'plugin:' + id, label: titleCase(id), order: 2 }; }
    if (s.scope === 'repo') return { id: 'repo', label: '当前项目', order: 0 };
    if (s.scope === 'admin') return { id: 'admin', label: '管理员', order: 1.5 };
    if (s.scope === 'system') return { id: 'system', label: '内置', order: 3 };
    return { id: 'user', label: '我的技能', order: 1 };
  }
  const groupTrKey = (g) => trKey('@group:' + g.id, '');

  function zhOf(s) {
    const o = overrides[s.name];
    if (o) return { n: o.n || s.displayName, d: o.d ?? s.desc };
    const t = tr[s.tk];
    if (t) return { n: t.n || s.displayName, d: t.d ?? s.desc };
    return null;
  }

  function requestTranslations(items) {
    const want = [];
    const groups = new Map();
    for (const s of items) {
      if (!zhOf(s) && !pending.has(s.tk) && !(hasCJK(s.displayName) && hasCJK(s.desc))) {
        want.push({ key: s.tk, name: s.name, displayName: s.displayName, desc: s.desc.slice(0, 600) });
        pending.add(s.tk);
      }
      const g = groupOf(s);
      if (g.id.startsWith('plugin:')) groups.set(g.id, g);
    }
    for (const g of groups.values()) {
      const k = groupTrKey(g);
      if (!tr[k] && !pending.has(k)) { want.push({ key: k, name: '@group:' + g.id, displayName: g.label, desc: '', isGroup: true }); pending.add(k); }
    }
    if (want.length && !bridge({ type: 'translate', items: want })) want.forEach((w) => pending.delete(w.key));
    if (panel) renderPanel();
  }

  // ---------- 技能下拉面板 ----------
  let panel = null;
  let panelState = null; // {btn, root, query, sel, rows, loading}

  function closePanel(refocus) {
    if (!panel) return;
    const st = panelState;
    panel.remove(); panel = null; panelState = null;
    st.btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', onDocDown, true);
    window.removeEventListener('resize', onResize);
    if (refocus) { const ce = st.root && st.root.querySelector('[data-codex-composer="true"]'); if (ce) ce.focus(); }
  }
  const onDocDown = (e) => { if (panel && !panel.contains(e.target) && !panelState.btn.contains(e.target)) closePanel(false); };
  const onResize = () => positionPanel();

  function positionPanel() {
    if (!panel) return;
    // 与原生「/」「$」菜单一致：和输入框左右对齐，浮在输入框上方
    const btn = panelState.btn;
    const surface = btn.closest('[data-composer-surface-variant]') || btn.closest('[data-composer-footer-responsive]');
    const footer = btn.closest('[data-composer-footer-responsive]') || surface;
    const fr = footer.getBoundingClientRect();
    const sr = surface.getBoundingClientRect();
    const width = Math.min(fr.width, 760, window.innerWidth - 24);
    panel.style.width = width + 'px';
    panel.style.left = Math.max(12, Math.min(fr.left, window.innerWidth - width - 12)) + 'px';
    panel.style.bottom = Math.max(12, window.innerHeight - sr.top + 8) + 'px';
    panel.style.maxHeight = Math.max(200, Math.min(460, sr.top - 72)) + 'px';
  }

  async function openPanel(btn) {
    if (panel) { closePanel(true); return; }
    const root = composerRootOf(btn);
    panel = document.createElement('div');
    panel.className = 'cqb-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '选择技能');
    panel.innerHTML = `<div class="cqb-search">${ICON.search}<input type="text" placeholder="搜索技能，中英文都可以" aria-label="搜索技能" spellcheck="false"><span class="cqb-note"></span></div><div class="cqb-list" role="listbox"></div>`;
    document.body.appendChild(panel);
    panelState = { btn, root, query: '', sel: 0, rows: [], loading: true };
    btn.setAttribute('aria-expanded', 'true');
    positionPanel();
    renderPanel();
    document.addEventListener('mousedown', onDocDown, true);
    window.addEventListener('resize', onResize);

    const input = panel.querySelector('input');
    input.addEventListener('input', () => { panelState.query = input.value; panelState.sel = 0; renderPanel(); });
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      const n = panelState.rows.length;
      if (e.key === 'ArrowDown') { e.preventDefault(); panelState.sel = n ? (panelState.sel + 1) % n : 0; highlight(true); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); panelState.sel = n ? (panelState.sel - 1 + n) % n : 0; highlight(true); }
      else if (e.key === 'Enter') { e.preventDefault(); const s = panelState.rows[panelState.sel]; if (s) pickSkill(s); }
      else if (e.key === 'Escape') { e.preventDefault(); closePanel(true); }
    });
    const list = panel.querySelector('.cqb-list');
    list.addEventListener('mousemove', (e) => { const row = e.target.closest('.cqb-row'); if (row) { const i = +row.dataset.i; if (i !== panelState.sel) { panelState.sel = i; highlight(false); } } });
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => { const row = e.target.closest('.cqb-row'); if (row) pickSkill(panelState.rows[+row.dataset.i]); });

    await loadSkills(root);
    if (!panelState) return;
    panelState.loading = false;
    renderPanel();
    input.focus();
  }

  function highlight(scroll) {
    if (!panel) return;
    panel.querySelectorAll('.cqb-row').forEach((r) => r.setAttribute('aria-selected', String(+r.dataset.i === panelState.sel)));
    if (scroll) { const cur = panel.querySelector(`.cqb-row[data-i="${panelState.sel}"]`); if (cur) cur.scrollIntoView({ block: 'nearest' }); }
  }

  function renderPanel() {
    if (!panel) return;
    const st = panelState;
    const list = panel.querySelector('.cqb-list');
    const note = panel.querySelector('.cqb-note');
    const items = skillCache.items;
    const waiting = items.filter((s) => pending.has(s.tk)).length;
    note.textContent = st.loading ? '载入中…' : waiting ? `正在汉化 ${waiting} 项…` : '';
    if (st.loading && !items.length) { list.innerHTML = '<div class="cqb-empty">正在读取技能列表…</div>'; st.rows = []; return; }

    const q = st.query.trim().toLowerCase();
    const view = items.map((s) => ({ s, zh: zhOf(s) }));
    let sections = [];
    if (q) {
      const scored = [];
      for (const v of view) {
        const n = (v.zh ? v.zh.n : '').toLowerCase(), en = v.s.displayName.toLowerCase(), id = v.s.name.toLowerCase();
        const d = ((v.zh ? v.zh.d : '') + ' ' + v.s.desc).toLowerCase();
        const score = n.startsWith(q) || en.startsWith(q) || id.startsWith(q) ? 0 : n.includes(q) || en.includes(q) || id.includes(q) ? 1 : d.includes(q) ? 2 : -1;
        if (score >= 0) scored.push([score, v]);
      }
      scored.sort((a, b) => a[0] - b[0]);
      sections = [{ label: `搜索结果 · ${scored.length}`, rows: scored.map((x) => x[1]) }];
    } else {
      const recentNames = lsGet('cqb.recent', []);
      const recent = recentNames.map((n) => view.find((v) => v.s.name === n)).filter(Boolean);
      if (recent.length) sections.push({ label: '最近使用', rows: recent });
      const groups = new Map();
      for (const v of view) {
        const g = groupOf(v.s);
        if (!groups.has(g.id)) {
          const gz = tr[groupTrKey(g)];
          const label = g.id.startsWith('plugin:') ? `插件 · ${gz && gz.n ? gz.n : g.label}` : g.label;
          groups.set(g.id, { label, order: g.order, rows: [] });
        }
        groups.get(g.id).rows.push(v);
      }
      sections.push(...[...groups.values()].sort((a, b) => a.order - b.order));
    }

    st.rows = [];
    let html = '';
    for (const sec of sections) {
      if (!sec.rows.length) continue;
      html += `<div class="cqb-head">${esc(sec.label)}</div>`;
      for (const v of sec.rows) {
        const i = st.rows.length;
        st.rows.push(v.s);
        const name = v.zh ? v.zh.n : v.s.displayName;
        const desc = v.zh ? v.zh.d : v.s.desc;
        const enName = v.s.displayName.replace(/^[^:]{1,40}:\s*/, '');
        const en = v.zh && v.zh.n !== v.s.displayName && v.zh.n !== enName ? enName : '';
        html += `<button type="button" class="cqb-row" role="option" data-i="${i}" aria-selected="${i === st.sel}" title="${esc(v.s.displayName + '\n' + v.s.desc)}">`
          + `<span class="cqb-l1"><span class="cqb-name">${esc(name)}</span>${en ? `<span class="cqb-en">${esc(en)}</span>` : ''}</span>`
          + (desc ? `<span class="cqb-desc">${esc(desc)}</span>` : '')
          + '</button>';
      }
    }
    if (!st.rows.length) html = `<div class="cqb-empty">${q ? '没有匹配的技能' : '没有可用的技能'}</div>`;
    const scrollTop = list.scrollTop;
    list.innerHTML = html;
    list.scrollTop = scrollTop;
    if (st.sel >= st.rows.length) st.sel = 0;
  }

  async function pickSkill(s) {
    const st = panelState;
    if (!st) return;
    closePanel(false);
    const recent = lsGet('cqb.recent', []).filter((n) => n !== s.name);
    recent.unshift(s.name);
    lsSet('cqb.recent', recent.slice(0, 5));
    const ok = await viaTrigger(st.root, '$', async () => {
      const entry = await waitFor(() => { const o = findOverlay(); return o && readMenu(o).find((x) => x.key === s.key && x.el); }, 1500);
      if (!entry) return false;
      entry.el.click();
      return true;
    });
    if (!ok) { toast('没能插入这个技能，列表可能已变化，请再打开一次', st.btn); skillCache.at = 0; }
  }

  // ---------- 提示 ----------
  function toast(text, anchor) {
    const t = document.createElement('div');
    t.className = 'cqb-toast';
    t.textContent = text;
    document.body.appendChild(t);
    const r = anchor ? anchor.getBoundingClientRect() : { left: window.innerWidth / 2 - 100, top: window.innerHeight - 80 };
    t.style.left = Math.max(12, Math.min(r.left, window.innerWidth - t.offsetWidth - 12)) + 'px';
    t.style.bottom = window.innerHeight - r.top + 10 + 'px';
    setTimeout(() => t.remove(), 2600);
  }

  // ---------- 挂载到底栏 ----------
  function buildBar() {
    const bar = document.createElement('div');
    bar.className = 'cqb-bar';
    bar.setAttribute('data-cqb', VERSION);
    let html = '<span class="cqb-sep" aria-hidden="true"></span>';
    for (const c of commands) {
      const mode = c.id === 'goal';
      html += `<button type="button" class="cqb-btn" data-cmd="${esc(c.id)}"${mode ? ' data-mode=""' : ''} title="${esc(c.title)}" aria-label="${esc(c.label)}">${mode ? ICON.close : ''}${c.icon}<span class="cqb-label">${esc(c.label)}</span></button>`;
    }
    if (CFG.skillButton !== false) html += `<button type="button" class="cqb-btn cqb-skill-btn" title="选择技能" aria-haspopup="dialog" aria-expanded="false">${ICON.spark}<span class="cqb-label">技能</span>${ICON.chevron}</button>`;
    bar.innerHTML = html;
    bar.addEventListener('mousedown', (e) => { if (e.target.closest('.cqb-btn')) e.preventDefault(); });
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('.cqb-btn');
      if (!b) return;
      if (b.classList.contains('cqb-skill-btn')) { openPanel(b); return; }
      const cmd = commands.find((c) => c.id === b.dataset.cmd);
      if (!cmd) return;
      if (cmd.id === 'status' && b.getAttribute('aria-pressed') === 'true') {
        // 状态卡片已打开：再点一次关闭
        const card = statusCards().find((c) => c.close && isVisible(c.box));
        if (card) { card.close.click(); return; }
      }
      if (cmd.id === 'goal') {
        const host = b.closest('.cqb-bar').parentElement;
        const was = !!nativeGoalChip(host);
        const report = () => waitFor(() => (!!nativeGoalChip(host) !== was ? true : null), 1500).then((changed) => {
          if (changed) toast(was ? '已退出目标模式' : '已进入目标模式：在输入框里描述目标，发送后开始', b);
        });
        // 已在目标模式：点原生标签退出
        const chip = was && nativeGoalChip(host);
        if (chip) { chip.click(); report(); return; }
        runCommand(b, cmd).then(report);
        return;
      }
      runCommand(b, cmd);
    });
    return bar;
  }

  // 原生的「目标」标签（进入目标模式后出现在「帮我批准」后面）
  const GOAL_WORDS = /目标|目標|goal/i;
  function nativeGoalChip(host) {
    return [...host.children].find((c) => c.tagName === 'BUTTON' && c.getAttribute('data-composer-navigation-target') !== 'permissions'
      && GOAL_WORDS.test((c.getAttribute('aria-label') || '') + ' ' + c.textContent));
  }

  // 原生「状态」卡片：输入框上方那块显示会话 ID、上下文用量、每周限额的卡片
  const ID_ROW = /^(会话|會話|聊天|session|chat|thread|conversation)s?\s*[:：]?$/i;
  const isVisible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  function statusCards() {
    const out = [];
    for (const prog of document.querySelectorAll('.font-mono progress')) {
      const grid = prog.closest('.grid');
      const box = grid && grid.closest('.font-mono') && grid.closest('.font-mono').parentElement;
      if (!box) continue;
      const close = [...box.querySelectorAll(':scope > div button')].find((b) => /^(关闭|關閉|close)$/i.test(b.textContent.trim()));
      out.push({ grid, box, close });
    }
    return out;
  }

  function mount() {
    // 状态卡片里隐藏「会话」「聊天」两行 ID
    const cards = statusCards();
    if (CFG.hideStatusIds !== false) {
      for (const c of cards) for (const row of c.grid.children) {
        const label = row.firstElementChild && row.firstElementChild.textContent.trim();
        if (label && ID_ROW.test(label) && !row.hasAttribute('data-cqb-hidden')) row.setAttribute('data-cqb-hidden', '');
      }
    }
    const statusOpen = String(cards.some((c) => c.close && isVisible(c.box)));
    for (const b of document.querySelectorAll('.cqb-bar [data-cmd="status"]')) if (b.getAttribute('aria-pressed') !== statusOpen) b.setAttribute('aria-pressed', statusOpen);

    for (const lead of document.querySelectorAll('[data-composer-leading-controls]')) {
      const host = lead.querySelector(':scope > .grow-2 > div') || lead.querySelector(':scope > div > div');
      if (!host) continue;
      let bar = host.querySelector(':scope > .cqb-bar');
      if (!bar) { bar = buildBar(); host.appendChild(bar); }
      else if (host.lastElementChild !== bar) host.appendChild(bar);
      // 目标模式：隐藏原生标签和它前面的分隔线，由快捷栏的「目标」按钮显示按下状态
      const goalBtn = bar.querySelector('[data-cmd="goal"]');
      if (goalBtn) {
        const chip = nativeGoalChip(host);
        for (const c of host.children) if (c.hasAttribute('data-cqb-hidden') && c !== chip && !(chip && c === chip.previousElementSibling)) c.removeAttribute('data-cqb-hidden');
        if (chip) {
          chip.setAttribute('data-cqb-hidden', '');
          const sep = chip.previousElementSibling;
          if (sep && sep.tagName === 'DIV' && !sep.classList.contains('cqb-bar') && !sep.textContent.trim()) sep.setAttribute('data-cqb-hidden', '');
        }
        const active = String(!!chip);
        if (goalBtn.getAttribute('aria-pressed') !== active) {
          goalBtn.setAttribute('aria-pressed', active);
          goalBtn.title = chip ? '目标模式已开启（点击退出）' : CMD_META.goal.title;
        }
      }
    }
  }

  let raf = 0;
  // 用 setTimeout 而不是 requestAnimationFrame：窗口被遮挡时 rAF 会暂停，按钮状态就不会刷新
  const observer = new MutationObserver(() => { if (!raf) raf = setTimeout(() => { raf = 0; try { mount(); } catch (e) { console.warn('[codex-ui]', e); } }, 16); });
  let styleEl = null;

  function start() {
    styleEl = document.createElement('style');
    styleEl.id = 'cqb-style';
    styleEl.textContent = CSS;
    (document.head || document.documentElement).appendChild(styleEl);
    observer.observe(document.body, { childList: true, subtree: true });
    mount();
    bridge({ type: 'hello', version: VERSION });
  }

  window.__cqb = {
    version: VERSION,
    build: BUILD,
    onTranslations(map) {
      for (const [k, v] of Object.entries(map || {})) { tr[k] = v; pending.delete(k); }
      if (panel) renderPanel();
    },
    onTranslationFailed(keys) { for (const k of keys || []) pending.delete(k); if (panel) renderPanel(); },
    onOverrides(o) { overrides = o || {}; if (panel) renderPanel(); },
    refreshSkills() { skillCache.at = 0; },
    destroy() {
      observer.disconnect();
      closePanel(false);
      document.querySelectorAll('.cqb-bar,.cqb-toast').forEach((n) => n.remove());
      document.querySelectorAll('[data-cqb-hidden]').forEach((n) => n.removeAttribute('data-cqb-hidden'));
      if (styleEl) styleEl.remove();
      document.documentElement.classList.remove('cqb-hiding');
      delete window.__cqb;
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  return 'injected';
})();
