/** World backend for the 2D Figure Expansion Library extension. */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CATALOG_TIMEOUT_MS, CATALOG_URL_ENV, DEFAULT_CATALOG_FALLBACKS, DEFAULT_CATALOG_URL,
  DEFAULT_SETTINGS, REFRESH_INTERVAL_MS, UPDATE_MODES,
} from './config.js';
import { fetchCatalog, normalizeCatalog } from './catalog.js';
import { ImageLoader } from './images.js';
import { listInstalled } from './figures.js';
import { installModel } from './installer.js';
import { discoverFigures } from './paths.js';
import { ensurePetUiPatch } from './pet-ui.js';
import {
  EXTENSION_VERSION, compareVersions, errorText, isSafeUrl, makeError, nowIso, readJsonFile, writeJsonFile,
} from './util.js';

const SETTINGS_FILE = 'settings.json';
const CACHE_FILE = 'catalog-cache.json';

function publicTask(task) {
  if (!task) return null;
  return {
    id: task.id,
    kind: task.kind,
    state: task.state,
    stage: task.stage,
    characterId: task.characterId,
    modelId: task.modelId,
    figureId: task.figureId,
    version: task.version,
    persona: task.persona,
    bytesDone: task.bytesDone,
    bytesTotal: task.bytesTotal,
    error: task.error,
    errorCode: task.errorCode,
    auto: task.auto,
    startedAt: task.startedAt,
    finishedAt: task.finishedAt,
    result: task.result ?? null,
  };
}

export class FigureLibraryWorld {
  constructor(ctx = {}) {
    this.id = 'figure-library';
    this.ctx = ctx;
    this.host = null;
    this.rootDataDir = ctx.dataDir || path.join(os.homedir(), '.cortico-world-figure-library');
    // ctx.dataDir is the persona's shared data directory. Keep our cache, settings
    // and backups in a dedicated child directory so we never collide with other
    // worlds or with Coopanion's own state files.
    this.dataDir = path.join(this.rootDataDir, 'figure-library');
    this.settingsPath = path.join(this.dataDir, SETTINGS_FILE);
    this.cachePath = path.join(this.dataDir, CACHE_FILE);
    this.settings = { ...DEFAULT_SETTINGS };
    this.catalog = null;
    this.catalogError = null;
    this.catalogSourceUrl = null;
    this.lastCheckedAt = null;
    this.tasks = new Map();
    this.timer = null;
    this._initPromise = null;
    this._refreshPromise = null;
    this._autoUpdateInFlight = false;
    this.imageLoader = new ImageLoader({ cacheDir: path.join(this.dataDir, 'image-cache') });
    this.petUi = null;
    // World instances are constructed before desktop-pet starts its window.
    // Applying the optional UI patch here makes it available on the first
    // launch after the extension is installed, without a separate patch tool.
    if (ctx.cfg?.enabled === true) this.installPetUi();
  }

  // ---------------------------------------------------------------- pet panel

  installPetUi() {
    try {
      this.petUi = ensurePetUiPatch({ ctx: this.ctx, dataDir: this.dataDir });
    } catch (error) {
      this.petUi = {
        status: 'error',
        reason: error instanceof Error ? error.message : String(error),
      };
    }
    return this.petUi;
  }

  logPetUi() {
    const info = this.petUi;
    if (!info) return;
    if (info.status === 'installed' || info.status === 'installed-now') {
      this.host?.log?.info?.(`表情动作面板${info.status === 'installed-now' ? '已自动安装' : '已启用'}（Coopanion ${info.appVersion || '0.2.30'}）`);
      if (info.backupDir) this.host?.log?.info?.(`表情动作面板原文件备份：${info.backupDir}`);
      return;
    }
    const message = `表情动作面板未启用：${info.reason || info.status}`;
    if (info.status === 'unsupported') this.host?.log?.info?.(message);
    else this.host?.log?.warn?.(message);
  }

  // ---------------------------------------------------------------- lifecycle/init

  async ensureInit() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      try {
        await fs.mkdir(this.dataDir, { recursive: true });
      } catch {
        // A missing data directory will surface in later file operations.
      }
      const rawSettings = await readJsonFile(this.settingsPath, null);
      if (rawSettings && typeof rawSettings === 'object') {
        if (UPDATE_MODES.includes(rawSettings.updateMode)) this.settings.updateMode = rawSettings.updateMode;
        if (typeof rawSettings.catalogUrl === 'string') this.settings.catalogUrl = rawSettings.catalogUrl.trim();
      }
      const cache = await readJsonFile(this.cachePath, null);
      const current = this.resolveCatalogCandidates();
      if (cache && cache.url === current.primary && cache.catalog) {
        try {
          this.catalog = normalizeCatalog(cache.catalog);
          this.lastCheckedAt = typeof cache.fetchedAt === 'string' ? cache.fetchedAt : null;
          this.catalogSourceUrl = typeof cache.sourceUrl === 'string' ? cache.sourceUrl : cache.url;
        } catch {
          this.catalog = null;
        }
      }
    })();
    return this._initPromise;
  }

  async initForUi() {
    await this.ensureInit();
  }

  resolveCatalogCandidates() {
    const custom = (this.settings.catalogUrl || '').trim();
    if (custom) return { primary: custom, urls: [custom] };
    const envUrl = (process.env[CATALOG_URL_ENV] || '').trim();
    if (envUrl) return { primary: envUrl, urls: [envUrl] };
    return {
      primary: DEFAULT_CATALOG_URL,
      urls: [DEFAULT_CATALOG_URL, ...DEFAULT_CATALOG_FALLBACKS],
    };
  }

  resolveCatalogUrl() {
    return this.resolveCatalogCandidates().primary;
  }

  async saveSettings(next) {
    await this.ensureInit();
    const merged = { ...this.settings };
    if (next && typeof next === 'object') {
      if (next.updateMode !== undefined) {
        if (!UPDATE_MODES.includes(next.updateMode)) throw makeError('ESETTINGS', '未知的更新策略。');
        merged.updateMode = next.updateMode;
      }
      if (next.catalogUrl !== undefined) {
        if (typeof next.catalogUrl !== 'string') throw makeError('ESETTINGS', '目录地址应是字符串。');
        const value = next.catalogUrl.trim();
        if (value && !isSafeUrl(value)) throw makeError('ESETTINGS', '目录地址必须是 HTTPS 地址（本地测试可用 localhost）。');
        merged.catalogUrl = value;
      }
    }
    const oldUrl = this.resolveCatalogUrl();
    this.settings = merged;
    await writeJsonFile(this.settingsPath, this.settings);
    const newUrl = this.resolveCatalogUrl();
    if (newUrl !== oldUrl) {
      // The old cache belongs to a different source; don't show it as the new catalog.
      this.catalog = null;
      this.catalogError = null;
      this.catalogSourceUrl = null;
      this.lastCheckedAt = null;
      this.imageLoader.clear();
      try { rmSync(this.cachePath, { force: true }); } catch { /* ignore */ }
    }
    this.syncTimer();
    return this.state();
  }

  start(host) {
    this.host = host;
    // Fallback for a world enabled at runtime after the initial assembly.
    if (!this.petUi) this.installPetUi();
    this.logPetUi();
    void this.ensureInit().then(() => {
      this.host?.log?.info?.('2D 形象模型拓展库已启动');
      this.syncTimer();
      if (this.settings.updateMode !== 'manual') {
        // Let the host finish starting up before checking the remote catalog.
        setTimeout(() => { void this.refresh().catch(() => {}); }, 2500).unref?.();
      }
    });
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const task of this.tasks.values()) {
      if (task.state === 'running') task.controller?.abort();
    }
    this.host = null;
  }

  syncTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.settings.updateMode === 'manual') return;
    this.timer = setInterval(() => { void this.refresh().catch(() => {}); }, REFRESH_INTERVAL_MS);
    this.timer.unref?.();
  }

  // ---------------------------------------------------------------- catalog

  async refresh() {
    await this.ensureInit();
    if (this._refreshPromise) return this._refreshPromise;
    this._refreshPromise = (async () => {
      const candidates = this.resolveCatalogCandidates();
      let catalog = null;
      let usedUrl = null;
      let lastError = null;
      for (const url of candidates.urls) {
        try {
          if (!isSafeUrl(url)) throw makeError('EBADURL', '模型目录地址无效，请在设置里检查。');
          catalog = await fetchCatalog(url, { timeoutMs: CATALOG_TIMEOUT_MS });
          usedUrl = url;
          break;
        } catch (err) {
          lastError = err;
        }
      }
      if (catalog && usedUrl) {
        const previousUpdatedAt = this.catalog?.updatedAt;
        if (previousUpdatedAt && previousUpdatedAt !== catalog.updatedAt) this.imageLoader.clear();
        this.catalog = catalog;
        this.catalogError = null;
        this.catalogSourceUrl = usedUrl;
        this.lastCheckedAt = nowIso();
        try {
          await writeJsonFile(this.cachePath, {
            url: candidates.primary,
            sourceUrl: usedUrl,
            fetchedAt: this.lastCheckedAt,
            catalog,
          });
        } catch (err) {
          this.host?.log?.warn?.(`模型目录缓存写入失败：${errorText(err)}`);
        }
        if (usedUrl !== candidates.primary) {
          this.host?.log?.warn?.(`模型目录主地址不可用，已使用镜像：${usedUrl}`);
        }
        if (this.settings.updateMode === 'auto') {
          await this.startAutoUpdates(catalog);
        }
      } else {
        this.catalogError = {
          code: lastError?.code || 'ECATALOG',
          message: `读取模型目录失败（已尝试 ${candidates.urls.length} 个来源）：${errorText(lastError)}`,
        };
        this.lastCheckedAt = nowIso();
      }
      return this.state();
    })();
    try {
      return await this._refreshPromise;
    } finally {
      this._refreshPromise = null;
    }
  }

  getPersonas() {
    const discovered = discoverFigures([this.dataDir, this.rootDataDir]);
    return discovered.map((persona) => {
      const installed = listInstalled(persona.figuresDir).map((pack) => ({
        ...pack,
        active: Boolean(persona.activeFigure && persona.activeFigure === pack.figureId),
      }));
      return {
        persona: persona.persona,
        figuresDir: persona.figuresDir,
        homeDir: persona.homeDir,
        displayName: persona.displayName,
        activeFigure: persona.activeFigure,
        activeFigureError: persona.activeFigureError,
        installed,
      };
    });
  }

  async state() {
    await this.ensureInit();
    const candidates = this.resolveCatalogCandidates();
    return {
      extensionVersion: EXTENSION_VERSION,
      settings: { ...this.settings },
      catalog: this.catalog,
      catalogUrl: candidates.primary,
      catalogUrls: candidates.urls,
      catalogSourceUrl: this.catalogSourceUrl,
      catalogError: this.catalogError,
      lastCheckedAt: this.lastCheckedAt,
      personas: this.getPersonas(),
      petUi: this.petUi ? {
        status: this.petUi.status,
        appVersion: this.petUi.appVersion || null,
        desktopPetVersion: this.petUi.desktopPetVersion || null,
        patchVersion: this.petUi.patchVersion || null,
        reason: this.petUi.reason || null,
        backupDir: this.petUi.backupDir || null,
      } : null,
      tasks: [...this.tasks.values()].map(publicTask).sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || '')),
    };
  }

  // ---------------------------------------------------------------- installing

  findModelInCatalog(characterId, modelId) {
    const character = this.catalog?.characters?.find((c) => c.id === characterId);
    const model = character?.models?.find((m) => m.id === modelId);
    return character && model ? { character, model } : null;
  }

  findCatalogModelByFigureId(figureId) {
    for (const character of this.catalog?.characters || []) {
      for (const model of character.models || []) {
        if (model.figure.id === figureId) return { character, model };
      }
    }
    return null;
  }

  maybePruneTasks() {
    if (this.tasks.size <= 80) return;
    const done = [...this.tasks.values()]
      .filter((task) => task.state !== 'running')
      .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
    for (const task of done.slice(0, this.tasks.size - 80)) this.tasks.delete(task.id);
  }

  startInstallTask({ character, model, target, replaceExternal, auto = false }) {
    const duplicate = [...this.tasks.values()].find((task) => task.state === 'running'
      && task.figureId === model.figure.id
      && task.persona === target.persona);
    if (duplicate) throw makeError('ETASKBUSY', '这个模型已经有一个下载任务了。');
    const task = {
      id: randomUUID(),
      kind: 'install',
      state: 'running',
      stage: 'queued',
      characterId: character.id,
      modelId: model.id,
      figureId: model.figure.id,
      version: model.figure.version,
      persona: target.persona,
      bytesDone: 0,
      bytesTotal: Number(model.figure.bytes) || 0,
      error: null,
      errorCode: null,
      auto,
      startedAt: nowIso(),
      finishedAt: null,
      result: null,
      controller: new AbortController(),
    };
    this.tasks.set(task.id, task);
    this.maybePruneTasks();

    void installModel({
      figure: model.figure,
      character,
      model,
      target,
      persona: target.persona,
      dataDir: this.dataDir,
      activeFigure: target.activeFigure,
      replaceExternal: Boolean(replaceExternal),
      task,
      signal: task.controller.signal,
    }).then((result) => {
      task.state = 'done';
      task.stage = 'done';
      task.result = result;
      task.finishedAt = nowIso();
      if (task.bytesTotal) task.bytesDone = task.bytesTotal;
      this.host?.log?.info?.(`已安装 ${model.figure.id} ${model.figure.version} 到 ${target.persona}`);
    }).catch((err) => {
      task.state = err?.code === 'ECANCELED' ? 'canceled' : 'error';
      task.stage = task.state;
      task.error = errorText(err);
      task.errorCode = err?.code || 'EINSTALL';
      task.finishedAt = nowIso();
    });
    return task;
  }

  async install(args) {
    await this.ensureInit();
    if (!this.catalog) throw makeError('ENOCATALOG', '还没有读取模型目录，请先点「刷新」。');
    const input = args && typeof args === 'object' ? args : {};
    const characterId = typeof input.characterId === 'string' ? input.characterId : '';
    const modelId = typeof input.modelId === 'string' ? input.modelId : '';
    const found = this.findModelInCatalog(characterId, modelId);
    if (!found) throw makeError('ENOMODEL', '模型目录里找不到这个 2D 主包。');
    const personas = this.getPersonas();
    if (!personas.length) throw makeError('ENOFIGURES', '没有找到 Coopanion 的形象目录。');
    let target;
    if (typeof input.persona === 'string' && input.persona) {
      target = personas.find((p) => p.persona === input.persona);
      if (!target) throw makeError('EPERSONA', '找不到指定的 Coopanion 人格目录。');
    } else if (personas.length === 1) {
      target = personas[0];
    } else {
      throw makeError('EPERSONA', '检测到多个人格，请先选择要安装到哪一个。');
    }
    const task = this.startInstallTask({
      character: found.character,
      model: found.model,
      target,
      replaceExternal: Boolean(input.replaceExternal),
    });
    return { ...(await this.state()), task: publicTask(task) };
  }

  cancel(args) {
    const taskId = typeof args === 'string' ? args : (args && typeof args === 'object' ? args.taskId : null);
    const task = taskId ? this.tasks.get(taskId) : null;
    if (!task) throw makeError('ENOTASK', '找不到这个下载任务。');
    if (task.state === 'running') task.controller?.abort();
    return this.state();
  }

  async remove(args) {
    await this.ensureInit();
    const input = args && typeof args === 'object' ? args : {};
    const personaId = typeof input.persona === 'string' ? input.persona : '';
    const figureId = typeof input.figureId === 'string' ? input.figureId : '';
    if (!personaId || !figureId) throw makeError('EINPUT', '缺少人格或形象 id。');
    const persona = this.getPersonas().find((p) => p.persona === personaId);
    if (!persona) throw makeError('EPERSONA', '找不到指定人格。');
    const pack = persona.installed.find((item) => item.figureId === figureId);
    if (!pack) throw makeError('ENOINSTALLED', '没有安装这个形象。');
    if (!pack.managed) throw makeError('EEXTERNAL', '这个形象不是本模型库安装的，不能从这里卸载。');
    if (persona.activeFigure === figureId || pack.active) {
      throw makeError('EACTIVE', '这个形象正在被桌宠使用。请先在「装扮」里换到其他形象，再卸载。');
    }
    rmSync(pack.dir, { recursive: true, force: true });
    return this.state();
  }

  async startAutoUpdates(catalog) {
    if (this._autoUpdateInFlight || this.settings.updateMode !== 'auto') return;
    this._autoUpdateInFlight = true;
    try {
      await this.ensureInit();
      const personas = this.getPersonas();
      for (const persona of personas) {
        for (const pack of persona.installed) {
          if (!pack.managed) continue;
          if (persona.activeFigure === pack.figureId) continue;
          const found = this.findCatalogModelByFigureId(pack.figureId);
          if (!found) continue;
          if (compareVersions(found.model.figure.version, pack.version) <= 0) continue;
          const duplicate = [...this.tasks.values()].find((task) => task.state === 'running'
            && task.figureId === pack.figureId && task.persona === persona.persona);
          if (duplicate) continue;
          try {
            this.startInstallTask({
              character: found.character,
              model: found.model,
              target: persona,
              replaceExternal: false,
              auto: true,
            });
          } catch (err) {
            this.host?.log?.warn?.(`自动更新 ${pack.figureId} 失败：${errorText(err)}`);
          }
        }
      }
    } finally {
      this._autoUpdateInFlight = false;
    }
  }

  // ---------------------------------------------------------------- host contract

  tools() {
    return [];
  }

  envPromptVars() {
    return {};
  }

  webUi(language = 'zh') {
    const hasCatalog = Boolean(this.catalog);
    const lampState = this.catalogError ? 'error' : hasCatalog ? 'online' : 'offline';
    return {
      label: '2D 形象模型拓展库',
      lamps: [{
        label: '模型目录',
        state: lampState,
        hint: this.catalogError?.message || (hasCatalog ? '目录已读取' : '还没读取模型目录'),
      }],
      panels: [
        { id: 'library', title: '模型库', description: '浏览人物、2D 主包和服装分支，选择想下载的模型。', getMethods: ['state', 'refresh'] },
        { id: 'installed', title: '已安装', description: '管理本模型库安装的形象、更新和卸载。', getMethods: ['state'] },
        { id: 'downloads', title: '下载管理', description: '查看下载进度、取消任务和结果。', getMethods: ['state'] },
        { id: 'settings', title: '设置', description: '更新策略和模型目录地址。', getMethods: ['state'] },
        { id: 'about', title: '关于', description: '扩展信息、目录来源和使用说明。', getMethods: ['state'] },
      ],
      invoke: (panel, method, args) => this.invoke(panel, method, args),
    };
  }

  async invoke(panel, method, args) {
    switch (method) {
      case 'state':
        return this.state();
      case 'refresh':
        return this.refresh();
      case 'install':
        return this.install(args?.[0]);
      case 'cancel':
        return this.cancel(args?.[0]);
      case 'remove':
        return this.remove(args?.[0]);
      case 'saveSettings':
        return this.saveSettings(args?.[0]);
      case 'image':
        return this.imageLoader.load(args?.[0]);
      default:
        throw makeError('EMETHOD', `未知方法：${method}`);
    }
  }
}
