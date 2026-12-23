/**
 * 2D Figure Expansion Library — custom WebUI panels.
 * The host supplies the page tabs (library / installed / downloads / settings / about).
 */

const STAGE_LABELS = {
  queued: '准备中',
  downloading: '下载中',
  verifying: '校验文件',
  extracting: '解压中',
  installing: '安装中',
  done: '已完成',
  error: '失败',
  canceled: '已取消',
};

const MODE_LABELS = {
  manual: '手动检查',
  check: '自动检查、手动更新',
  auto: '自动更新',
};

const ICONS = {
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0 2 5.3"/><path d="M20 4v7h-7"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg>',
  cancel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12 5 5L20 6"/></svg>',
  update: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 3 20h18L12 4Z"/><path d="M12 9v5"/><path d="M12 17h.01"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>',
  external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="m20 4-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};

// ---------------------------------------------------------------- generic helpers

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object') {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = String(value);
      else if (key === 'text') node.textContent = String(value);
      else if (key === 'html') node.innerHTML = String(value);
      else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
      else if (key === 'dataset' && typeof value === 'object') Object.assign(node.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else if (value === true) node.setAttribute(key, '');
      else node.setAttribute(key, String(value));
    }
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) appendChildren(node, child);
    else if (child instanceof Node) node.appendChild(child);
    else node.appendChild(document.createTextNode(String(child)));
  }
}

function icon(name) {
  return el('span', { class: `cfl-icon cfl-icon-${name}`, 'aria-hidden': 'true', html: ICONS[name] || '' });
}

function labelChoice(language, value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const keys = [language, language?.startsWith('zh') ? 'zh' : '', 'zh', 'en'];
  for (const key of keys) {
    if (key && typeof value[key] === 'string' && value[key].trim()) return value[key].trim();
  }
  return Object.values(value).find((v) => typeof v === 'string' && v.trim()) || '';
}

function localized(value) {
  return labelChoice('zh', value);
}

function safeImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.href;
  } catch {
    return '';
  }
}

function safeWebUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

function parseVersion(value) {
  const raw = String(value || '').trim().replace(/^v/i, '');
  const [main, ...rest] = raw.split('-');
  const nums = main.split('.').map((part) => {
    const n = Number.parseInt(part, 10);
    return Number.isFinite(n) ? n : 0;
  });
  while (nums.length < 3) nums.push(0);
  return { nums: nums.slice(0, 3), pre: rest.join('-') };
}

function compareVersions(a, b) {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if (va.nums[i] !== vb.nums[i]) return va.nums[i] < vb.nums[i] ? -1 : 1;
  }
  if (va.pre === vb.pre) return 0;
  if (!va.pre) return 1;
  if (!vb.pre) return -1;
  return va.pre < vb.pre ? -1 : 1;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatDate(value) {
  if (!value) return '还没有检查过';
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return String(value);
  return time.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function errorMessage(err) {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (typeof err.message === 'string' && err.message) return err.message;
  return String(err);
}

function findEntryByFigureId(catalog, figureId) {
  for (const character of catalog?.characters || []) {
    for (const model of character.models || []) {
      if (model.figure.id === figureId) return { character, model };
    }
  }
  return null;
}

function findModel(catalog, characterId, modelId) {
  const character = catalog?.characters?.find((c) => c.id === characterId);
  const model = character?.models?.find((m) => m.id === modelId);
  return character && model ? { character, model } : null;
}

function installedPack(persona, figureId) {
  return persona?.installed?.find((pack) => pack.figureId === figureId) || null;
}

function runningTask(state, figureId, personaId) {
  return (state?.tasks || []).find((task) => task.state === 'running'
    && task.figureId === figureId && task.persona === personaId) || null;
}

function latestTask(state, figureId, personaId) {
  return (state?.tasks || []).find((task) => task.figureId === figureId && task.persona === personaId) || null;
}

function notesFor(model) {
  const figure = model?.figure;
  const entries = Array.isArray(figure?.changelog) ? figure.changelog : [];
  const entry = entries.find((item) => item.version === figure?.version);
  return entry?.notes ? localized(entry.notes) : '';
}

function withMirrorProxies(urls) {
  const out = [];
  const add = (value) => {
    const safe = safeImageUrl(value);
    if (!safe || out.includes(safe)) return;
    out.push(safe);
    // For public GitHub assets, ghproxy can serve a copy when github.com is
    // unreachable. Downloadable packs still get SHA-256 verification separately.
    if (/^https:\/\/(github\.com|raw\.githubusercontent\.com)\//i.test(safe)) {
      const proxied = `https://ghproxy.net/${safe}`;
      if (!out.includes(proxied)) out.push(proxied);
    }
  };
  for (const value of urls) add(value);
  return out;
}

const imageDataCache = new Map();

async function requestHostImage(runtime, sources) {
  const ctx = runtime?.ctx;
  if (!ctx || typeof ctx.invoke !== 'function') return '';
  const version = runtime?.store?.state?.catalog?.updatedAt || '';
  const key = `${version}\n${sources.join('\n')}`;
  let pending = imageDataCache.get(key);
  if (!pending) {
    pending = ctx.invoke('image', [{ urls: sources }]).then((result) => {
      const dataUrl = typeof result?.dataUrl === 'string' ? result.dataUrl : '';
      if (!/^data:image\//.test(dataUrl)) throw new Error('图片返回格式无效');
      return dataUrl;
    });
    imageDataCache.set(key, pending);
    while (imageDataCache.size > 64) imageDataCache.delete(imageDataCache.keys().next().value);
    pending.catch(() => {
      if (imageDataCache.get(key) === pending) imageDataCache.delete(key);
    });
  }
  return pending;
}

function imageBox(urlOrUrls, initial, className = 'cfl-image', runtime = null) {
  const raw = Array.isArray(urlOrUrls) ? urlOrUrls : [urlOrUrls];
  const sources = withMirrorProxies(raw);
  const fallback = el('span', { class: 'cfl-img-fallback', text: initial || '?' });
  const wrap = el('div', {
    class: `cfl-image ${className}${sources.length ? ' is-loading' : ' is-empty'}`,
    'aria-hidden': 'true',
  }, fallback);
  if (!sources.length) return wrap;
  fallback.hidden = true;

  let settled = false;
  let failed = 0;
  const candidates = [];
  const finish = (img) => {
    if (settled) return;
    settled = true;
    for (const other of candidates) {
      if (other !== img) other.src = '';
    }
    wrap.classList.remove('is-loading');
    wrap.classList.remove('is-broken');
    fallback.hidden = true;
    wrap.appendChild(img);
  };
  const fail = () => {
    if (settled) return;
    settled = true;
    wrap.classList.remove('is-loading');
    wrap.classList.add('is-broken');
    fallback.hidden = false;
  };

  // Coopanion keeps the settings window on localhost and blocks external image
  // requests there. Ask the World to fetch through its allowed Node process;
  // the returned data URL is rendered locally. Direct browser loading remains a
  // fallback for development harnesses and browsers without that restriction.
  const loadDirect = () => {
    if (settled) return;
    failed = 0;
    for (const src of sources) {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('load', () => finish(img));
      img.addEventListener('error', () => {
        failed += 1;
        if (!settled && failed === sources.length) fail();
      });
      candidates.push(img);
      img.src = src;
    }
  };

  void (async () => {
    let dataUrl = '';
    try {
      dataUrl = await requestHostImage(runtime, sources);
    } catch {
      dataUrl = '';
    }
    if (settled) return;
    if (dataUrl) {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      candidates.push(img);
      img.addEventListener('load', () => finish(img), { once: true });
      img.addEventListener('error', () => {
        if (!settled) loadDirect();
      }, { once: true });
      img.src = dataUrl;
      return;
    }
    loadDirect();
  })();

  return wrap;
}

function banner(text, kind = 'error') {
  return el('div', { class: `cfl-banner cfl-banner-${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    icon(kind === 'success' ? 'check' : kind === 'error' ? 'alert' : 'folder'),
    el('span', { class: 'cfl-banner-text', text }));
}

function progressBar(task) {
  const total = Number(task.bytesTotal) || 0;
  const done = Number(task.bytesDone) || 0;
  const percent = total > 0 ? Math.min(100, Math.max(0, Math.round((done / total) * 100))) : null;
  const bar = el('div', { class: `cfl-progress${percent === null ? ' is-indeterminate' : ''}` });
  const fill = el('div', { class: 'cfl-progress-fill' });
  if (percent !== null) fill.style.width = `${percent}%`;
  bar.appendChild(fill);
  const detail = total > 0 ? `${formatBytes(done)} / ${formatBytes(total)}${percent === null ? '' : ` · ${percent}%`}` : formatBytes(done);
  return {
    node: el('div', { class: 'cfl-progress-row' },
      bar,
      el('span', { class: 'cfl-progress-text', text: detail })),
    percent,
  };
}

function topBar(title, subtitle, actions = []) {
  return el('div', { class: 'cfl-top' },
    el('div', { class: 'cfl-heading' },
      el('div', { class: 'cfl-page-title', text: title }),
      subtitle ? el('div', { class: 'cfl-page-sub', text: subtitle }) : null),
    el('div', { class: 'cfl-actions' }, actions));
}

function personaSelect(state, selected, onchange) {
  const personas = state.personas || [];
  if (!personas.length) return null;
  const select = el('select', {
    class: 'cfl-select',
    'aria-label': '安装到的 Coopanion 人格',
    title: personas.find((p) => p.persona === selected)?.figuresDir || '',
    onchange: (event) => onchange(event.currentTarget.value),
  });
  for (const persona of personas) {
    const option = el('option', {
      value: persona.persona,
      selected: persona.persona === selected,
      text: `${persona.persona}${persona.activeFigure ? ` · 当前 ${persona.activeFigure}` : ''}`,
    });
    select.appendChild(option);
  }
  return select;
}

function refreshButton(runtime) {
  return el('button', {
    class: 'cfl-btn',
    type: 'button',
    disabled: runtime.store.refreshing,
    onclick: () => { void runtime.refresh().catch(() => {}); },
  }, icon('refresh'), runtime.store.refreshing ? '检查中…' : '刷新目录');
}

function catalogIssue(state) {
  if (state?.catalogError?.message) {
    return state.catalog
      ? { text: `上次检查目录失败，正在显示缓存：${state.catalogError.message}`, kind: 'warning' }
      : { text: state.catalogError.message, kind: 'error' };
  }
  return null;
}

function catalogSourceText(state) {
  return state?.catalogUrl || '（未配置）';
}

// ---------------------------------------------------------------- runtime

function createRuntime(ctx, { render, poll = true }) {
  ctx.root.classList.add('cfl-root');
  const store = {
    ctx,
    state: null,
    loading: true,
    refreshing: false,
    error: '',
    message: null,
    disposed: false,
    timer: null,
  };
  let runtime;

  const draw = () => {
    if (!store.disposed) render(runtime);
  };

  const setState = (state) => {
    store.state = state;
    store.loading = false;
    store.error = '';
    draw();
    schedulePoll();
  };

  const schedulePoll = () => {
    if (!poll || store.disposed) return;
    if (store.timer) clearTimeout(store.timer);
    store.timer = null;
    if (!(store.state?.tasks || []).some((task) => task.state === 'running')) return;
    store.timer = setTimeout(async () => {
      store.timer = null;
      if (store.disposed) return;
      try {
        const state = await ctx.invoke('state', []);
        if (!store.disposed) {
          store.state = state;
          store.loading = false;
          store.error = '';
          draw();
          schedulePoll();
        }
      } catch (err) {
        if (!store.disposed) {
          store.error = errorMessage(err);
          draw();
          schedulePoll();
        }
      }
    }, 700);
  };

  const load = async () => {
    if (!store.state) {
      store.loading = true;
      draw();
    }
    try {
      const state = await ctx.invoke('state', []);
      if (!store.disposed) setState(state);
      return state;
    } catch (err) {
      if (!store.disposed) {
        store.loading = false;
        store.error = errorMessage(err);
        draw();
      }
      return null;
    }
  };

  const refresh = async () => {
    store.refreshing = true;
    draw();
    try {
      const state = await ctx.invoke('refresh', []);
      store.refreshing = false;
      if (!store.disposed) setState(state);
      return state;
    } catch (err) {
      store.refreshing = false;
      if (!store.disposed) {
        store.error = errorMessage(err);
        draw();
      }
      return null;
    }
  };

  const invoke = async (method, args = []) => {
    try {
      const state = await ctx.invoke(method, args);
      if (!store.disposed && state && typeof state === 'object') setState(state);
      return state;
    } catch (err) {
      if (!store.disposed) {
        store.error = errorMessage(err);
        draw();
      }
      throw err;
    }
  };

  const setMessage = (type, text) => {
    store.message = text ? { type, text } : null;
    draw();
  };

  runtime = {
    ctx,
    store,
    draw,
    load,
    refresh,
    invoke,
    schedulePoll,
    setState,
    setMessage,
    errorMessage,
  };

  const cleanup = () => {
    store.disposed = true;
    if (store.timer) clearTimeout(store.timer);
    store.timer = null;
  };
  ctx.signal?.addEventListener('abort', cleanup, { once: true });
  return runtime;
}

function maybeAutoCheck(runtime) {
  const state = runtime.store.state;
  if (!state || state.settings?.updateMode === 'manual') return Promise.resolve();
  const last = state.lastCheckedAt ? Date.parse(state.lastCheckedAt) : 0;
  const stale = !Number.isFinite(last) || !last || Date.now() - last > 15 * 60 * 1000;
  if (!stale) return Promise.resolve();
  return runtime.refresh();
}

async function bootPanel(runtime, { autoCheck = true } = {}) {
  runtime.draw();
  const state = await runtime.load();
  if (state && autoCheck) await maybeAutoCheck(runtime);
}

function appendIssueAndMessage(container, state, runtime) {
  if (runtime.store.error) container.appendChild(banner(runtime.store.error, 'error'));
  const issue = catalogIssue(state);
  if (issue) container.appendChild(banner(issue.text, issue.kind));
  if (runtime.store.message) container.appendChild(banner(runtime.store.message.text, runtime.store.message.type));
}

function noStatePanel(runtime, title) {
  const state = runtime.store.state;
  if (runtime.store.loading) {
    return el('div', { class: 'cfl-empty' }, `正在读取${title}…`);
  }
  return el('div', { class: 'cfl-empty' }, runtime.store.error || '无法读取模型库状态。');
}

// ---------------------------------------------------------------- library panel

function characterGroups(catalog) {
  const characters = catalog.characters || [];
  const categories = Array.isArray(catalog.categories) ? catalog.categories : [];
  const groups = [];
  const byCategory = new Map();
  for (const category of categories) {
    if (!category?.id) continue;
    const group = { id: category.id, name: category.name, characters: [] };
    byCategory.set(category.id, group);
    groups.push(group);
  }
  const ungrouped = { id: null, name: '人物', characters: [] };
  for (const character of characters) {
    const group = character.category ? byCategory.get(character.category) : null;
    (group || ungrouped).characters.push(character);
  }
  const result = groups.filter((group) => group.characters.length);
  if (ungrouped.characters.length) result.push(ungrouped);
  return result.length ? result : [{ id: null, name: '人物', characters }];
}

function renderLibrary(runtime) {
  const { ctx, store } = runtime;
  const state = store.state;
  const root = ctx.root;
  const wrap = el('div', { class: 'cfl-panel' });

  if (!state) {
    wrap.appendChild(noStatePanel(runtime, '模型库'));
    root.replaceChildren(wrap);
    return;
  }

  const personas = state.personas || [];
  if (!store.persona || !personas.some((persona) => persona.persona === store.persona)) {
    store.persona = personas[0]?.persona || '';
  }
  const target = personas.find((persona) => persona.persona === store.persona) || personas[0] || null;
  const catalog = state.catalog;

  const headActions = [refreshButton(runtime)];
  if (personas.length > 1) {
    headActions.unshift(personaSelect(state, store.persona, (value) => {
      store.persona = value;
      runtime.draw();
    }));
  }
  wrap.appendChild(topBar('模型库', '人物 → 2D 主包 → 服装分支。每个主包只下载一次，服装分支在安装后到「装扮」里切换。', headActions));
  appendIssueAndMessage(wrap, state, runtime);

  if (!personas.length) {
    wrap.appendChild(banner('没有检测到 Coopanion 形象目录。请确认 Coopanion 已安装并有至少一个人格；如果仍然看不到，请在「关于」页查看诊断。', 'error'));
  }

  if (store.loading && !catalog) {
    wrap.appendChild(el('div', { class: 'cfl-empty' }, '正在读取模型目录…'));
    root.replaceChildren(wrap);
    return;
  }

  if (!catalog) {
    const manual = state.settings?.updateMode === 'manual';
    wrap.appendChild(el('div', { class: 'cfl-empty' },
      el('div', { class: 'cfl-empty-title', text: '模型目录还没有读取' }),
      el('p', { text: manual ? '当前是手动更新模式。点击「刷新目录」读取模型目录。' : '还没有成功读取模型目录。点击「刷新目录」重试。' }),
      el('p', { class: 'cfl-meta', text: `目录地址：${catalogSourceText(state)}` }),
      el('button', { class: 'cfl-btn cfl-btn-primary', type: 'button', onclick: () => { void runtime.refresh().catch(() => {}); } }, icon('refresh'), '刷新目录')));
    root.replaceChildren(wrap);
    return;
  }

  const characters = catalog.characters || [];
  if (!characters.length) {
    wrap.appendChild(el('div', { class: 'cfl-empty' },
      el('div', { class: 'cfl-empty-title', text: '模型目录目前是空的' }),
      el('p', { text: '目录里还没有人物和 2D 主包。' })));
    root.replaceChildren(wrap);
    return;
  }

  let selectedCharacter = characters.find((character) => character.id === store.characterId) || characters[0];
  store.characterId = selectedCharacter.id;
  let selectedModel = selectedCharacter.models?.find((model) => model.id === store.modelId)
    || selectedCharacter.models?.[0]
    || null;
  if (selectedModel) store.modelId = selectedModel.id;

  // ---- left rail
  const rail = el('div', { class: 'cfl-rail' });
  for (const group of characterGroups(catalog)) {
    const groupNode = el('div', {
      class: 'cfl-rail-group',
      title: group.id ? String(group.id) : undefined,
    });
    groupNode.appendChild(el('div', {
      class: 'cfl-rail-title',
      text: localized(group.name) || '人物',
    }));
    for (const character of group.characters) {
      const row = el('button', {
        type: 'button',
        class: `cfl-character${character.id === selectedCharacter.id ? ' is-active' : ''}`,
        title: character.id,
        onclick: () => {
          store.characterId = character.id;
          store.modelId = character.models?.[0]?.id || null;
          runtime.draw();
        },
      },
      imageBox([character.cover, ...(character.coverMirrors || [])], localized(character.name).slice(0, 1), 'cfl-character-cover', runtime),
      el('span', { class: 'cfl-character-text' },
        el('span', { class: 'cfl-character-name', text: localized(character.name) || character.id }),
        el('span', { class: 'cfl-character-meta', text: `${character.models?.length || 0} 个 2D 主包` })));
      groupNode.appendChild(row);
    }
    rail.appendChild(groupNode);
  }
  const railFoot = el('div', { class: 'cfl-rail-foot' },
    el('span', { text: `共 ${characters.length} 个人物` }),
    el('span', { text: `${characters.reduce((sum, c) => sum + (c.models?.length || 0), 0)} 个主包` }));
  rail.appendChild(railFoot);

  // ---- main
  const main = el('div', { class: 'cfl-main' });
  const hasPoster = Boolean(selectedCharacter.poster);
  const hero = el('section', { class: `cfl-group cfl-hero${hasPoster ? ' has-poster' : ''}` },
    hasPoster
      ? imageBox(
        [selectedCharacter.poster, ...(selectedCharacter.posterMirrors || [])],
        localized(selectedCharacter.name).slice(0, 1),
        'cfl-hero-poster',
        runtime,
      )
      : imageBox(
        [selectedCharacter.cover, ...(selectedCharacter.coverMirrors || [])],
        localized(selectedCharacter.name).slice(0, 1),
        'cfl-hero-cover',
        runtime,
      ),
    el('div', { class: 'cfl-hero-text' },
      el('div', { class: 'cfl-kicker', text: '人物' }),
      el('h2', { class: 'cfl-name', text: localized(selectedCharacter.name) || selectedCharacter.id }),
      selectedCharacter.description ? el('p', { class: 'cfl-desc', text: localized(selectedCharacter.description) }) : null,
      el('div', { class: 'cfl-pills' },
        el('span', { class: 'cfl-pill', text: `${selectedCharacter.models?.length || 0} 个 2D 模型` }),
        el('span', { class: 'cfl-pill', text: selectedCharacter.id }))));
  main.appendChild(hero);

  if (!selectedModel) {
    main.appendChild(el('div', { class: 'cfl-empty' }, '这个人物还没有 2D 主包。'));
  } else {
    const models = selectedCharacter.models || [];
    if (models.length > 1) {
      const tabs = el('div', { class: 'cfl-model-tabs' });
      for (const model of models) {
        tabs.appendChild(el('button', {
          type: 'button',
          class: `cfl-model-tab${model.id === selectedModel.id ? ' is-active' : ''}`,
          onclick: () => { store.modelId = model.id; runtime.draw(); },
        }, localized(model.name) || model.id));
      }
      main.appendChild(tabs);
    }

    const figure = selectedModel.figure;
    const pack = target ? installedPack(target, figure.id) : null;
    const task = target ? runningTask(state, figure.id, target.persona) : null;
    const active = Boolean(target && target.activeFigure === figure.id);
    const managed = Boolean(pack?.managed);
    const external = Boolean(pack && !managed);
    const notes = notesFor(selectedModel);

    let action = 'install';
    if (pack) {
      if (external) action = 'replace';
      else {
        const cmp = compareVersions(figure.version, pack.version || '0');
        if (cmp > 0) action = 'update';
        else if (cmp < 0) action = 'newer';
        else action = 'current';
      }
    }
    const blockedByActive = active && (action === 'update' || action === 'replace');
    const actionLabel = {
      install: '下载并安装',
      update: `更新到 v${figure.version}`,
      replace: '替换已有主包',
      current: `已安装 v${pack?.version || figure.version}`,
      newer: `已安装更新版本 v${pack?.version || figure.version}`,
    }[action];

    const installPanel = el('section', { class: 'cfl-group cfl-install' });
    installPanel.appendChild(el('div', { class: 'cfl-section-head' },
      el('div', {},
        el('div', { class: 'cfl-kicker', text: '2D 主包' }),
        el('h3', { class: 'cfl-title', text: localized(selectedModel.name) || selectedModel.id }),
        el('div', { class: 'cfl-meta', text: `${figure.id} · ${figure.version}${pack ? ` · 已安装 ${pack.version}` : ''}` })),
      el('div', { class: 'cfl-pills' },
        el('span', { class: 'cfl-pill cfl-pill-accent', text: `v${figure.version}` }),
        tagsForPack(pack, active))));

    if (selectedModel.description) {
      installPanel.appendChild(el('p', { class: 'cfl-desc', text: localized(selectedModel.description) }));
    }

    const metaRow = el('div', { class: 'cfl-meta-row' });
    if (figure.author) metaRow.appendChild(el('span', { class: 'cfl-meta', text: `作者：${figure.author}` }));
    if (figure.license) metaRow.appendChild(el('span', { class: 'cfl-meta', text: `许可：${figure.license}` }));
    if (metaRow.childNodes.length) installPanel.appendChild(metaRow);

    if (external) {
      installPanel.appendChild(banner('检测到同名形象包，但它不是本模型库安装的。确认替换后会先备份旧包；若该形象正在使用，请先在「装扮」换到其他形象。', 'warning'));
    }
    if (active && (action === 'update' || action === 'replace')) {
      installPanel.appendChild(banner('这个形象正在被桌宠使用。请先在「装扮」里换到其他形象，再更新或替换；模型库不会自动切换当前形象。', 'warning'));
    }

    if (task && target) {
      const prog = progressBar(task);
      installPanel.appendChild(el('div', { class: 'cfl-task-inline' },
        el('div', { class: 'cfl-task-head' },
          el('span', { class: 'cfl-task-label', text: `${STAGE_LABELS[task.stage] || task.stage || '处理中'}…` }),
          el('button', {
            class: 'cfl-btn cfl-btn-ghost cfl-btn-sm', type: 'button',
            onclick: () => { void runtime.invoke('cancel', [task.id]).catch(() => {}); },
          }, icon('cancel'), '取消')),
        prog.node));
    } else {
      const actions = el('div', { class: 'cfl-actions' });
      const needsConfirm = action === 'update' || action === 'replace';
      const disabled = !target || !['install', 'update', 'replace'].includes(action) || blockedByActive;
      actions.appendChild(el('button', {
        class: `cfl-btn${['install', 'update', 'replace'].includes(action) ? ' cfl-btn-primary' : ''}`,
        type: 'button',
        disabled,
        title: blockedByActive ? '请先在「装扮」里换到其他形象' : '',
        onclick: async () => {
          if (!target) return;
          if (needsConfirm) {
            const message = action === 'replace'
              ? `确认替换已有的「${localized(selectedModel.name) || figure.id}」主包 v${pack?.version || '?'} 吗？\n\n替换前会备份旧包；如果该形象正在使用，需要先切换到其他形象。`
              : `更新「${localized(selectedModel.name) || figure.id}」到 v${figure.version} 吗？${notes ? `\n\n${notes}` : ''}\n\n更新前会备份旧包；如果该形象正在使用，需要先切换到其他形象。`;
            if (typeof window.confirm === 'function' && !window.confirm(message)) return;
          }
          try {
            await runtime.invoke('install', [{
              characterId: selectedCharacter.id,
              modelId: selectedModel.id,
              persona: target.persona,
              replaceExternal: action === 'replace',
            }]);
          } catch {
            // The runtime already displays the error.
          }
        },
      }, icon(action === 'update' || action === 'replace' ? 'update' : action === 'install' ? 'download' : 'check'), actionLabel));
      if (!blockedByActive && ['install', 'update', 'replace'].includes(action)) {
        actions.appendChild(el('span', { class: 'cfl-meta', text: '安装前会校验 SHA-256；完成后需要到「装扮」里手动选择。' }));
      }
      installPanel.appendChild(actions);
    }

    if (target) {
      installPanel.appendChild(el('div', { class: 'cfl-target-line' },
        el('span', { class: 'cfl-kicker', text: '安装到' }),
        personaSelect(state, store.persona, (value) => { store.persona = value; runtime.draw(); }),
        el('span', { class: 'cfl-meta cfl-target-path', text: target.figuresDir })));
    }

    if (notes) {
      installPanel.appendChild(el('div', { class: 'cfl-notes' },
        el('div', { class: 'cfl-kicker', text: `v${figure.version} 更新说明` }),
        el('p', { text: notes })));
    }

    const creditBits = [];
    if (figure.author) creditBits.push(el('span', { text: `作者：${figure.author}` }));
    if (figure.license) creditBits.push(el('span', { text: `许可：${figure.license}` }));
    if (Array.isArray(figure.credits) && figure.credits.length) {
      creditBits.push(el('span', { text: `鸣谢：${figure.credits.map((c) => c.name).filter(Boolean).join('、')}` }));
    }
    if (figure.source) {
      const sourceUrl = safeWebUrl(figure.source);
      creditBits.push(sourceUrl
        ? el('a', { href: sourceUrl, target: '_blank', rel: 'noopener noreferrer', text: '来源' })
        : el('span', { text: `来源：${figure.source}` }));
    }
    if (creditBits.length) {
      const details = el('details', { class: 'cfl-details' },
        el('summary', { text: '作者、来源与许可' }),
        el('div', { class: 'cfl-details-body' }, creditBits.flatMap((bit, index) => [
          index ? el('span', { class: 'cfl-sep', text: ' · ' }) : null,
          bit,
        ])));
      installPanel.appendChild(details);
    }
    main.appendChild(installPanel);

    const branchSection = el('section', { class: 'cfl-group' });
    branchSection.appendChild(el('div', { class: 'cfl-section-head' },
      el('div', {},
        el('div', { class: 'cfl-kicker', text: '包含在同一个主包里的分支' }),
        el('h3', { class: 'cfl-title', text: '服装 / 形态分支' }),
        el('div', { class: 'cfl-meta', text: '它们不是单独的下载项；安装主包后，在「装扮」里切换。' }))));
    if (selectedModel.branches?.length) {
      const grid = el('div', { class: 'cfl-branch-grid' });
      for (const branch of selectedModel.branches) {
        grid.appendChild(el('div', { class: 'cfl-branch' },
          imageBox(
            branch.preview
              ? [branch.preview, ...(branch.previewMirrors || [])]
              : [selectedCharacter.cover, ...(selectedCharacter.coverMirrors || [])],
            localized(branch.name).slice(0, 1),
            'cfl-branch-image',
            runtime,
          ),
          el('div', { class: 'cfl-branch-body' },
            el('div', { class: 'cfl-branch-head' },
              el('strong', { text: localized(branch.name) || branch.id }),
              el('span', { class: 'cfl-badge', text: '主包内' })),
            branch.description ? el('p', { class: 'cfl-meta', text: localized(branch.description) }) : null,
            el('div', { class: 'cfl-meta', text: branch.axis && branch.option ? `${branch.axis} / ${branch.option}` : `分支 ${branch.id}` }))));
      }
      branchSection.appendChild(grid);
    } else {
      branchSection.appendChild(el('div', { class: 'cfl-empty cfl-empty-small' }, '目录没有列出这个主包的服装/形态分支。'));
    }
    main.appendChild(branchSection);
  }

  wrap.appendChild(el('div', { class: 'cfl-layout' }, rail, main));
  root.replaceChildren(wrap);
}

function tagsForPack(pack, active) {
  const tags = [];
  if (pack?.managed) tags.push(el('span', { class: 'cfl-pill', text: '模型库安装' }));
  if (pack && !pack.managed) tags.push(el('span', { class: 'cfl-pill cfl-pill-warn', text: '手动安装' }));
  if (active) tags.push(el('span', { class: 'cfl-pill cfl-pill-accent', text: '使用中' }));
  return tags;
}

const libraryPanel = {
  mount(ctx) {
    const runtime = createRuntime(ctx, { render: (rt) => renderLibrary(rt), poll: true });
    runtime.store.characterId = null;
    runtime.store.modelId = null;
    runtime.store.persona = '';
    void bootPanel(runtime);
  },
};

// ---------------------------------------------------------------- installed panel

function renderInstalled(runtime) {
  const { ctx, store } = runtime;
  const state = store.state;
  const root = ctx.root;
  const wrap = el('div', { class: 'cfl-panel' });

  if (!state) {
    wrap.appendChild(noStatePanel(runtime, '已安装列表'));
    root.replaceChildren(wrap);
    return;
  }

  wrap.appendChild(topBar('已安装', '这里只列出 Coopanion figures 目录里实际存在的形象；非本模型库安装的也会显示，但不会被本页卸载。', [refreshButton(runtime)]));
  appendIssueAndMessage(wrap, state, runtime);

  const personas = state.personas || [];
  if (!personas.length) {
    wrap.appendChild(banner('没有检测到 Coopanion 形象目录。请确认 Coopanion 已运行，并在「关于」页查看诊断。', 'error'));
    root.replaceChildren(wrap);
    return;
  }

  let any = false;
  for (const persona of personas) {
    const installed = persona.installed || [];
    if (!installed.length) continue;
    any = true;
    const section = el('section', { class: 'cfl-group' });
    section.appendChild(el('div', { class: 'cfl-section-head' },
      el('div', {},
        el('div', { class: 'cfl-kicker', text: '人格' }),
        el('h3', { class: 'cfl-title', text: persona.displayName ? `${persona.persona} · ${persona.displayName}` : persona.persona }),
        el('div', { class: 'cfl-meta cfl-path', text: persona.figuresDir }))));

    const list = el('div', { class: 'cfl-pack-list' });
    for (const pack of installed) {
      const entry = findEntryByFigureId(state.catalog, pack.figureId);
      const model = entry?.model || null;
      const active = Boolean(persona.activeFigure === pack.figureId || pack.active);
      const task = runningTask(state, pack.figureId, persona.persona);
      const update = model && pack.managed
        ? compareVersions(model.figure.version, pack.version || '0')
        : null;
      const name = localized(pack.name) || localized(model?.name) || pack.figureId;

      const card = el('div', { class: `cfl-pack-card${active ? ' is-active' : ''}` });
      const top = el('div', { class: 'cfl-pack-top' },
        el('div', { class: 'cfl-pack-name' },
          el('strong', { text: name }),
          el('span', { class: 'cfl-meta', text: `${pack.figureId} · v${pack.version || '?'}` })),
        el('div', { class: 'cfl-pills' },
          tagsForPack(pack, active),
          el('span', { class: 'cfl-pill', text: formatBytes(pack.sizeBytes) })));
      card.appendChild(top);

      if (task) {
        const prog = progressBar(task);
        card.appendChild(el('div', { class: 'cfl-task-inline' },
          el('div', { class: 'cfl-task-head' },
            el('span', { class: 'cfl-task-label', text: `${STAGE_LABELS[task.stage] || task.stage || '处理中'}…` }),
            el('button', {
              class: 'cfl-btn cfl-btn-ghost cfl-btn-sm', type: 'button',
              onclick: () => { void runtime.invoke('cancel', [task.id]).catch(() => {}); },
            }, icon('cancel'), '取消')),
          prog.node));
      } else {
        const actions = el('div', { class: 'cfl-actions' });
        if (pack.managed) {
          if (model && update > 0) {
            const notes = notesFor(model);
            actions.appendChild(el('button', {
              class: 'cfl-btn cfl-btn-primary',
              type: 'button',
              disabled: active || !persona.figuresDir,
              title: active ? '请先在「装扮」里换到其他形象' : '',
              onclick: async () => {
                if (typeof window.confirm === 'function' && !window.confirm(
                  `更新「${name}」到 v${model.figure.version} 吗？${notes ? `\n\n${notes}` : ''}\n\n更新前会备份旧包；完成后需要到「装扮」里手动选择。`,
                )) return;
                try {
                  await runtime.invoke('install', [{
                    characterId: entry.character.id,
                    modelId: model.id,
                    persona: persona.persona,
                    replaceExternal: false,
                  }]);
                } catch { /* displayed by runtime */ }
              },
            }, icon('update'), `更新到 v${model.figure.version}`));
          }
          actions.appendChild(el('button', {
            class: 'cfl-btn cfl-btn-danger',
            type: 'button',
            disabled: active,
            title: active ? '请先在「装扮」里换到其他形象' : '',
            onclick: async () => {
              if (typeof window.confirm === 'function' && !window.confirm(
                `卸载「${name}」v${pack.version || '?'} 吗？\n\n卸载不会删除目录之外的其他形象；正在使用的形象不能卸载。`,
              )) return;
              try {
                await runtime.invoke('remove', [{ persona: persona.persona, figureId: pack.figureId }]);
                runtime.setMessage('success', `已卸载「${name}」。`);
              } catch { /* displayed by runtime */ }
            },
          }, icon('trash'), '卸载'));
        } else {
          actions.appendChild(el('span', { class: 'cfl-meta', text: '这个主包不是本模型库安装的，不能从这里更新或卸载。' }));
        }
        if (pack.managed && active) {
          actions.appendChild(el('span', { class: 'cfl-meta cfl-meta-warn', text: '正在使用：请先在「装扮」里切换。' }));
        }
        if (pack.managed && model && update === 0 && compareVersions(model.figure.version, pack.version || '0') === 0) {
          actions.appendChild(el('span', { class: 'cfl-meta', text: '已是最新目录版本。' }));
        }
        if (pack.managed && model == null) {
          actions.appendChild(el('span', { class: 'cfl-meta', text: '当前目录里没有这个主包，暂无法检查更新。' }));
        }
        if (update === null && !model) {
          actions.appendChild(el('span', { class: 'cfl-meta', text: '目录未读取或已变更，暂无法检查更新。' }));
        }
        card.appendChild(actions);
      }

      const pathLine = el('div', { class: 'cfl-meta cfl-path', title: pack.dir, text: pack.dir });
      card.appendChild(pathLine);
      list.appendChild(card);
    }
    section.appendChild(list);
    wrap.appendChild(section);
  }

  if (!any) {
    wrap.appendChild(el('div', { class: 'cfl-empty' },
      el('div', { class: 'cfl-empty-title', text: '还没有安装任何 2D 形象' }),
      el('p', { text: '去「模型库」选择人物和 2D 主包，下载并安装。安装完成后回到「装扮」里手动选择。' })));
  }
  root.replaceChildren(wrap);
}

const installedPanel = {
  mount(ctx) {
    const runtime = createRuntime(ctx, { render: (rt) => renderInstalled(rt), poll: true });
    void bootPanel(runtime);
  },
};

// ---------------------------------------------------------------- downloads panel

function renderDownloads(runtime) {
  const { ctx, store } = runtime;
  const state = store.state;
  const root = ctx.root;
  const wrap = el('div', { class: 'cfl-panel' });

  if (!state) {
    wrap.appendChild(noStatePanel(runtime, '下载任务'));
    root.replaceChildren(wrap);
    return;
  }

  wrap.appendChild(topBar('下载管理', '按需下载形象主包，显示进度并提供取消。时装分支不单独下载。', [refreshButton(runtime)]));
  appendIssueAndMessage(wrap, state, runtime);

  const tasks = state.tasks || [];
  if (!tasks.length) {
    wrap.appendChild(el('div', { class: 'cfl-empty' },
      el('div', { class: 'cfl-empty-title', text: '还没有下载任务' }),
      el('p', { text: '在「模型库」里点击「下载并安装」，进度会出现在这里；也可以直接在模型库卡片里操作。' })));
    root.replaceChildren(wrap);
    return;
  }

  const list = el('div', { class: 'cfl-pack-list' });
  for (const task of tasks) {
    const entry = findEntryByFigureId(state.catalog, task.figureId);
    const name = localized(entry?.model?.name) || task.figureId;
    const card = el('div', { class: 'cfl-pack-card' });
    const progress = task.bytesTotal > 0 ? progressBar(task) : null;
    const stage = STAGE_LABELS[task.stage] || task.stage || '处理中';
    card.appendChild(el('div', { class: 'cfl-pack-top' },
      el('div', { class: 'cfl-pack-name' },
        el('strong', { text: name }),
        el('span', { class: 'cfl-meta', text: `${task.figureId} · v${task.version || '?'} · ${task.persona}${task.auto ? ' · 自动更新' : ''}` })),
      el('div', { class: 'cfl-pills' },
        task.state === 'running' ? el('span', { class: 'cfl-pill cfl-pill-accent', text: stage }) : null,
        task.state === 'done' ? el('span', { class: 'cfl-pill', text: '已完成' }) : null,
        task.state === 'error' ? el('span', { class: 'cfl-pill cfl-pill-warn', text: '失败' }) : null,
        task.state === 'canceled' ? el('span', { class: 'cfl-pill', text: '已取消' }) : null)));
    if (progress) card.appendChild(progress.node);
    else if (task.state === 'running') card.appendChild(el('div', { class: 'cfl-meta', text: '正在准备下载…' }));
    if (task.error) {
      card.appendChild(el('div', { class: 'cfl-meta cfl-meta-warn', text: task.error }));
    }
    card.appendChild(el('div', { class: 'cfl-meta', text: `开始：${formatDate(task.startedAt)}${task.finishedAt ? ` · 结束：${formatDate(task.finishedAt)}` : ''}` }));
    const actions = el('div', { class: 'cfl-actions' });
    if (task.state === 'running') {
      actions.appendChild(el('button', {
        class: 'cfl-btn cfl-btn-ghost cfl-btn-sm',
        type: 'button',
        onclick: () => { void runtime.invoke('cancel', [task.id]).catch(() => {}); },
      }, icon('cancel'), '取消'));
    }
    if (task.state === 'done') {
      actions.appendChild(el('span', { class: 'cfl-meta', text: '安装完成；请到「装扮」里手动选择。' }));
    }
    if (actions.childNodes.length) card.appendChild(actions);
    list.appendChild(card);
  }
  wrap.appendChild(list);
  root.replaceChildren(wrap);
}

const downloadsPanel = {
  mount(ctx) {
    const runtime = createRuntime(ctx, { render: (rt) => renderDownloads(rt), poll: true });
    void bootPanel(runtime, { autoCheck: false });
  },
};

// ---------------------------------------------------------------- settings panel

function renderSettings(runtime) {
  const { ctx, store } = runtime;
  const state = store.state;
  const root = ctx.root;
  const wrap = el('div', { class: 'cfl-panel' });

  if (!state) {
    wrap.appendChild(noStatePanel(runtime, '设置'));
    root.replaceChildren(wrap);
    return;
  }

  wrap.appendChild(topBar('设置', '模型更新策略和模型目录来源。扩展自身的更新由 Coopanion 市场负责。', [refreshButton(runtime)]));
  appendIssueAndMessage(wrap, state, runtime);

  const currentMode = state.settings?.updateMode || 'check';
  const modeSection = el('section', { class: 'cfl-group' });
  modeSection.appendChild(el('div', { class: 'cfl-kicker', text: '模型更新' }));
  modeSection.appendChild(el('h3', { class: 'cfl-title', text: '检查与更新策略' }));
  const modeDescriptions = {
    manual: '不自动请求目录。只有点击「刷新目录」时才读取最新的更新说明。',
    check: '启动扩展和打开模型库时自动检查目录，但不会自动更改已装的形象；有更新时由你确认。',
    auto: '自动检查并更新不是「正在使用」的已安装主包；使用中的形象会跳过，请先到「装扮」切换。更新前会备份旧包。',
  };
  const options = [
    ['manual', '手动检查'],
    ['check', '自动检查、手动更新（推荐）'],
    ['auto', '自动更新'],
  ];
  const modeWrap = el('div', { class: 'cfl-radio-list' });
  for (const [value, label] of options) {
    modeWrap.appendChild(el('label', { class: 'cfl-radio-card' },
      el('input', {
        type: 'radio',
        name: 'cfl-update-mode',
        value,
        checked: currentMode === value,
      }),
      el('span', { class: 'cfl-radio-text' },
        el('strong', { text: label }),
        el('span', { class: 'cfl-meta', text: modeDescriptions[value] }))));
  }
  modeSection.appendChild(modeWrap);
  modeSection.appendChild(el('div', { class: 'cfl-actions' },
    el('button', {
      class: 'cfl-btn cfl-btn-primary',
      type: 'button',
      onclick: async () => {
        const checked = root.querySelector('input[name="cfl-update-mode"]:checked');
        const mode = checked?.value || currentMode;
        const urlInput = root.querySelector('input[data-cfl-catalog-url]');
        const catalogUrl = urlInput?.value?.trim() || '';
        try {
          await runtime.invoke('saveSettings', [{ updateMode: mode, catalogUrl }]);
          runtime.setMessage('success', '设置已保存。');
          if (mode !== 'manual') await runtime.refresh();
        } catch { /* displayed by runtime */ }
      },
    }, icon('check'), '保存设置'),
    el('span', { class: 'cfl-meta', text: '当前：' + (MODE_LABELS[currentMode] || currentMode) })));
  wrap.appendChild(modeSection);

  const sourceSection = el('section', { class: 'cfl-group' });
  sourceSection.appendChild(el('div', { class: 'cfl-kicker', text: '高级' }));
  sourceSection.appendChild(el('h3', { class: 'cfl-title', text: '模型目录来源' }));
  sourceSection.appendChild(el('p', { class: 'cfl-meta', text: '留空使用默认的 GitHub Releases 目录地址；主地址连不上时会自动尝试备用镜像。只有可信来源会被使用；下载仍会校验 SHA-256。' }));
  sourceSection.appendChild(el('label', { class: 'cfl-field' },
    el('span', { text: '自定义目录地址（可留空）' }),
    el('input', {
      type: 'text',
      'data-cfl-catalog-url': 'true',
      value: state.settings?.catalogUrl || '',
      placeholder: state.catalogUrl || '',
      spellcheck: 'false',
      autocomplete: 'off',
    })));
  sourceSection.appendChild(el('div', { class: 'cfl-meta', text: `当前生效：${catalogSourceText(state)}` }));
  if (state.catalogSourceUrl && state.catalogSourceUrl !== state.catalogUrl) {
    sourceSection.appendChild(el('div', { class: 'cfl-meta', text: `上次成功来源（备用镜像）：${state.catalogSourceUrl}` }));
  }
  if (Array.isArray(state.catalogUrls) && state.catalogUrls.length > 1) {
    sourceSection.appendChild(el('div', { class: 'cfl-meta', text: `备用镜像：${state.catalogUrls.slice(1).join('、')}` }));
  }
  sourceSection.appendChild(el('div', { class: 'cfl-meta', text: `上次检查：${formatDate(state.lastCheckedAt)}` }));
  if (state.catalogError?.message) sourceSection.appendChild(banner(state.catalogError.message, 'error'));
  wrap.appendChild(sourceSection);

  const diag = el('section', { class: 'cfl-group' });
  diag.appendChild(el('div', { class: 'cfl-kicker', text: '检测结果' }));
  diag.appendChild(el('h3', { class: 'cfl-title', text: 'Coopanion 形象目录' }));
  if (!state.personas?.length) {
    diag.appendChild(el('p', { class: 'cfl-meta', text: '没有检测到 figures 目录。' }));
  } else {
    for (const persona of state.personas) {
      diag.appendChild(el('div', { class: 'cfl-diag-row' },
        el('strong', { text: persona.persona }),
        el('span', { class: 'cfl-meta', text: persona.activeFigure ? `当前使用 ${persona.activeFigure}` : '当前没有读取到使用中的形象' }),
        el('div', { class: 'cfl-meta cfl-path', text: persona.figuresDir })));
    }
  }
  diag.appendChild(el('p', { class: 'cfl-meta', text: '扩展版本：' + state.extensionVersion }));
  wrap.appendChild(diag);

  root.replaceChildren(wrap);
}

const settingsPanel = {
  mount(ctx) {
    const runtime = createRuntime(ctx, { render: (rt) => renderSettings(rt), poll: false });
    void bootPanel(runtime, { autoCheck: false });
  },
};

// ---------------------------------------------------------------- about panel

function petUiStatusText(petUi) {
  if (!petUi) return '未检测';
  if (petUi.status === 'installed' || petUi.status === 'installed-now') {
    const app = petUi.appVersion ? `（Coopanion ${petUi.appVersion}）` : '';
    return `已启用${app}`;
  }
  return `未自动安装${petUi.reason ? `：${petUi.reason}` : ''}`;
}

function renderAbout(runtime) {
  const { ctx, store } = runtime;
  const state = store.state;
  const root = ctx.root;
  const wrap = el('div', { class: 'cfl-panel' });

  if (!state) {
    wrap.appendChild(noStatePanel(runtime, '关于信息'));
    root.replaceChildren(wrap);
    return;
  }

  wrap.appendChild(topBar('关于', '2D 形象模型拓展库是一个非官方的 Coopanion 扩展。', [refreshButton(runtime)]));
  appendIssueAndMessage(wrap, state, runtime);

  const catalog = state.catalog;
  const chars = catalog?.characters?.length || 0;
  const models = catalog ? catalog.characters.reduce((sum, c) => sum + (c.models?.length || 0), 0) : 0;

  const info = el('section', { class: 'cfl-group' });
  info.appendChild(el('div', { class: 'cfl-kicker', text: '扩展' }));
  info.appendChild(el('h3', { class: 'cfl-title', text: '2D 形象模型拓展库' }));
  info.appendChild(el('div', { class: 'cfl-kv' },
    el('span', { class: 'cfl-meta', text: '版本' }), el('strong', { text: state.extensionVersion || '?' }),
    el('span', { class: 'cfl-meta', text: '表情动作面板' }), el('strong', { text: petUiStatusText(state.petUi) }),
    el('span', { class: 'cfl-meta', text: '目录来源' }), el('code', { class: 'cfl-code cfl-source', text: catalogSourceText(state) }),
    ...(state.catalogSourceUrl && state.catalogSourceUrl !== state.catalogUrl
      ? [el('span', { class: 'cfl-meta', text: '上次成功来源' }), el('code', { class: 'cfl-code cfl-source', text: state.catalogSourceUrl })]
      : []),
    el('span', { class: 'cfl-meta', text: '目录内容' }), el('strong', { text: `${chars} 个人物 · ${models} 个 2D 主包` }),
    el('span', { class: 'cfl-meta', text: '上次检查' }), el('strong', { text: formatDate(state.lastCheckedAt) })));
  info.appendChild(el('div', { class: 'cfl-actions' },
    el('a', { class: 'cfl-btn', href: 'https://github.com/rszman/cortico-world-figure-library', target: '_blank', rel: 'noopener noreferrer' }, icon('external'), '扩展代码仓库'),
    el('a', { class: 'cfl-btn', href: 'https://github.com/rszman/cortico-2d-models', target: '_blank', rel: 'noopener noreferrer' }, icon('external'), '模型数据仓库')));
  wrap.appendChild(info);

  const usage = el('section', { class: 'cfl-group' });
  usage.appendChild(el('div', { class: 'cfl-kicker', text: '使用方式' }));
  usage.appendChild(el('h3', { class: 'cfl-title', text: '下载一次主包，在装扮里换分支' }));
  usage.appendChild(el('p', { text: '在「模型库」里按人物找到 2D 主包，下载并安装。一个 2D 形象只有一个主包；服装和形态是主包内的分支，安装后在「装扮」里切换。' }));
  usage.appendChild(el('p', { class: 'cfl-meta', text: '模型库不会自动切换桌宠当前使用的形象。更新正在使用的形象前，请先在「装扮」里换到其他形象；使用中的形象也不能卸载。' }));
  usage.appendChild(el('p', { class: 'cfl-meta', text: '安装或更新本扩展后重启 Coopanion：扩展已启用时，会在启动阶段自动为 Coopanion 0.2.30 安装桌宠「表情 / 动作」快捷面板；版本或前端文件不匹配时不会修改。' }));
  usage.appendChild(el('p', { class: 'cfl-meta', text: '更新模式：手动 / 自动检查后手动更新 / 自动更新。自动更新会跳过正在使用的主包。扩展自身通过 Coopanion 扩展市场更新，不在这里自动更新。' }));
  wrap.appendChild(usage);

  const data = el('section', { class: 'cfl-group' });
  data.appendChild(el('div', { class: 'cfl-kicker', text: '数据位置' }));
  data.appendChild(el('h3', { class: 'cfl-title', text: '检测到的 Coopanion 目录' }));
  const personas = state.personas || [];
  if (!personas.length) data.appendChild(el('p', { class: 'cfl-meta', text: '没有检测到 figures 目录。请确认 Coopanion 已经运行，并且至少有一个可用的形象目录。' }));
  for (const persona of personas) {
    data.appendChild(el('div', { class: 'cfl-diag-row' },
      el('strong', { text: persona.persona }),
      el('span', { class: 'cfl-meta', text: persona.activeFigure ? `当前：${persona.activeFigure}` : '未读取到使用中的形象' }),
      el('div', { class: 'cfl-meta cfl-path', text: persona.figuresDir })));
  }
  wrap.appendChild(data);

  const legal = el('section', { class: 'cfl-group' });
  legal.appendChild(el('div', { class: 'cfl-kicker', text: '声明' }));
  legal.appendChild(el('h3', { class: 'cfl-title', text: '非官方粉丝内容与许可' }));
  legal.appendChild(el('p', { text: '本扩展代码使用 MIT 许可证；扩展包内 assets/pet-ui 的 Coopanion 桌宠前端补丁按 GNU AGPL-3.0-or-later 分发，许可证与声明见该目录。扩展本身不包含人物模型；模型库展示的形象包由各自作者提供，作者、来源和许可见模型目录及形象包本身。' }));
  legal.appendChild(el('p', { class: 'cfl-meta', text: '「疯狂米塔」/ MiSide 等角色与作品名称及形象的相关权利归其原权利方所有。本扩展及其中的粉丝模型不获得原权利方官方认可或授权，属于非官方粉丝创作。' }));
  legal.appendChild(el('p', { class: 'cfl-meta', text: '模型库只提供形象包的下载与管理，不执行下载包内的代码；安装前校验文件大小与 SHA-256。请只使用你有权使用的模型。' }));
  wrap.appendChild(legal);

  root.replaceChildren(wrap);
}

const aboutPanel = {
  mount(ctx) {
    const runtime = createRuntime(ctx, { render: (rt) => renderAbout(rt), poll: false });
    void bootPanel(runtime, { autoCheck: false });
  },
};

export default {
  panels: {
    library: libraryPanel,
    installed: installedPanel,
    downloads: downloadsPanel,
    settings: settingsPanel,
    about: aboutPanel,
  },
};
