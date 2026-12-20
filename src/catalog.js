/** Fetch and validate the remote model library catalog. */
import { isSafeId, isSafeUrl, localized, makeError } from './util.js';

export const CATALOG_SCHEMA = 1;

function requireString(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw makeError('EBADCATALOG', `目录缺少 ${label}。`);
  return value.trim();
}

function optionalString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function validateName(value, label) {
  if (typeof value !== 'string' && !(value && typeof value === 'object' && Object.values(value).some((v) => typeof v === 'string' && v.trim()))) {
    throw makeError('EBADCATALOG', `目录缺少 ${label} 名称。`);
  }
  return value;
}

function validateUrls(value, label) {
  if (value === undefined || value === null) return [];
  const list = Array.isArray(value) ? value : [value];
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string' || !item.trim()) continue;
    if (!isSafeUrl(item)) throw makeError('EBADCATALOG', `${label} 不是安全的 HTTPS 地址：${item}`);
    out.push(item.trim());
  }
  return [...new Set(out)];
}

function validateFigure(raw, modelLabel) {
  if (!raw || typeof raw !== 'object') throw makeError('EBADCATALOG', `${modelLabel} 缺少 figure 信息。`);
  const id = requireString(raw.id, `${modelLabel} 的 figure.id`);
  if (!isSafeId(id)) throw makeError('EBADCATALOG', `${modelLabel} 的 figure.id 不合法：${id}`);
  const version = requireString(raw.version, `${modelLabel} 的 figure.version`);
  const archive = requireString(raw.archive, `${modelLabel} 的 figure.archive`);
  if (!isSafeUrl(archive)) throw makeError('EBADCATALOG', `${modelLabel} 的下载地址不安全：${archive}`);
  // Mirrors are fetched into the same mirror list below.
  const sha = requireString(raw.sha256, `${modelLabel} 的 figure.sha256`).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha)) throw makeError('EBADCATALOG', `${modelLabel} 的 SHA-256 格式不对。`);
  const bytes = Number(raw.bytes);
  if (!Number.isFinite(bytes) || bytes < 0) throw makeError('EBADCATALOG', `${modelLabel} 的 figure.bytes 无效。`);
  const mirrors = validateUrls(raw.mirrors, `${modelLabel} 的镜像地址`);
  const changelog = Array.isArray(raw.changelog)
    ? raw.changelog.filter((x) => x && typeof x === 'object' && typeof x.version === 'string').map((x) => ({
      version: x.version,
      date: optionalString(x.date),
      notes: x.notes ?? null,
    }))
    : [];
  const credits = Array.isArray(raw.credits)
    ? raw.credits.filter((x) => x && typeof x === 'object').map((x) => ({
      role: optionalString(x.role) || '',
      name: optionalString(x.name) || '',
    }))
    : [];
  return {
    id,
    version,
    archive,
    mirrors,
    sha256: sha,
    bytes,
    changelog,
    author: optionalString(raw.author),
    source: optionalString(raw.source),
    license: optionalString(raw.license),
    credits,
    name: raw.name ?? null,
    description: raw.description ?? null,
  };
}

function validateImageMirrors(raw, label) {
  return validateUrls(raw, label);
}

function validateCategories(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw makeError('EBADCATALOG', '目录 categories 应是数组。');
  const out = [];
  const ids = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = requireString(item.id, '大类 id');
    if (!isSafeId(id)) throw makeError('EBADCATALOG', `大类 id 不合法：${id}`);
    if (ids.has(id)) throw makeError('EBADCATALOG', `大类 id 重复：${id}`);
    ids.add(id);
    validateName(item.name, `大类 ${id}`);
    out.push({ id, name: item.name });
  }
  return out;
}

function validateBranches(raw, modelLabel) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw makeError('EBADCATALOG', `${modelLabel} 的 branches 应是数组。`);
  const out = [];
  const ids = new Set();
  for (const b of raw) {
    if (!b || typeof b !== 'object') continue;
    const id = requireString(b.id, `${modelLabel} 的分支 id`);
    if (!isSafeId(id)) throw makeError('EBADCATALOG', `${modelLabel} 的分支 id 不合法：${id}`);
    if (ids.has(id)) throw makeError('EBADCATALOG', `${modelLabel} 的分支 id 重复：${id}`);
    ids.add(id);
    validateName(b.name, `${modelLabel} 的分支 ${id}`);
    const preview = optionalString(b.preview);
    if (preview && !isSafeUrl(preview)) throw makeError('EBADCATALOG', `${modelLabel} 的分支预览地址不安全：${preview}`);
    out.push({
      id,
      name: b.name,
      description: b.description ?? null,
      preview,
      previewMirrors: validateImageMirrors(b.previewMirrors, `${modelLabel} 的分支 ${id} 预览镜像`),
      axis: optionalString(b.axis),
      option: optionalString(b.option),
    });
  }
  return out;
}

/** Validate the catalog JSON and return a normalized copy. */
export function normalizeCatalog(raw) {
  if (!raw || typeof raw !== 'object') throw makeError('EBADCATALOG', '模型目录不是 JSON 对象。');
  if (raw.schema !== CATALOG_SCHEMA) throw makeError('EBADCATALOG', `不支持的模型目录版本：${raw.schema}`);
  const charactersRaw = raw.characters;
  if (!Array.isArray(charactersRaw)) throw makeError('EBADCATALOG', '模型目录缺少 characters 数组。');
  const categories = validateCategories(raw.categories);
  const categoryIds = new Set(categories.map((category) => category.id));
  const characters = [];
  const characterIds = new Set();
  const figureIds = new Set();
  for (const cRaw of charactersRaw) {
    if (!cRaw || typeof cRaw !== 'object') continue;
    const cid = requireString(cRaw.id, '人物 id');
    if (!isSafeId(cid)) throw makeError('EBADCATALOG', `人物 id 不合法：${cid}`);
    if (characterIds.has(cid)) throw makeError('EBADCATALOG', `人物 id 重复：${cid}`);
    characterIds.add(cid);
    validateName(cRaw.name, `人物 ${cid}`);
    const category = optionalString(cRaw.category);
    if (category && !categoryIds.has(category)) {
      throw makeError('EBADCATALOG', `人物 ${cid} 的大类未定义：${category}`);
    }
    const cover = optionalString(cRaw.cover);
    if (cover && !isSafeUrl(cover)) throw makeError('EBADCATALOG', `人物 ${cid} 的封面地址不安全：${cover}`);
    const poster = optionalString(cRaw.poster);
    if (poster && !isSafeUrl(poster)) throw makeError('EBADCATALOG', `人物 ${cid} 的海报地址不安全：${poster}`);
    const modelsRaw = cRaw.models;
    if (!Array.isArray(modelsRaw)) throw makeError('EBADCATALOG', `人物 ${cid} 缺少 models 数组。`);
    const modelIds = new Set();
    const models = [];
    for (const mRaw of modelsRaw) {
      if (!mRaw || typeof mRaw !== 'object') continue;
      const mid = requireString(mRaw.id, `人物 ${cid} 的模型 id`);
      if (!isSafeId(mid)) throw makeError('EBADCATALOG', `人物 ${cid} 的模型 id 不合法：${mid}`);
      if (modelIds.has(mid)) throw makeError('EBADCATALOG', `人物 ${cid} 的模型 id 重复：${mid}`);
      modelIds.add(mid);
      validateName(mRaw.name, `模型 ${cid}/${mid}`);
      const figure = validateFigure(mRaw.figure, `模型 ${cid}/${mid}`);
      if (figureIds.has(figure.id)) throw makeError('EBADCATALOG', `figure.id 重复：${figure.id}`);
      figureIds.add(figure.id);
      models.push({
        id: mid,
        name: mRaw.name,
        description: mRaw.description ?? null,
        figure,
        branches: validateBranches(mRaw.branches, `模型 ${cid}/${mid}`),
      });
    }
    characters.push({
      id: cid,
      name: cRaw.name,
      description: cRaw.description ?? null,
      category,
      cover,
      coverMirrors: validateImageMirrors(cRaw.coverMirrors, `人物 ${cid} 的封面镜像`),
      poster,
      posterMirrors: validateImageMirrors(cRaw.posterMirrors, `人物 ${cid} 的海报镜像`),
      models,
    });
  }
  return {
    schema: CATALOG_SCHEMA,
    title: optionalString(raw.title) || '2D 形象模型拓展库',
    updatedAt: optionalString(raw.updatedAt),
    categories,
    characters,
  };
}

export async function fetchCatalog(url, { signal, timeoutMs = 30_000 } = {}) {
  const target = String(url || '').trim();
  if (!isSafeUrl(target)) throw makeError('EBADURL', '模型目录地址必须是 HTTPS 地址（本地测试可用 localhost）。');
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res;
  try {
    res = await fetch(target, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'accept': 'application/json', 'user-agent': 'cortico-world-figure-library' },
      signal: combined,
    });
  } catch (err) {
    const cause = err?.cause?.code || err?.cause?.message || err?.code;
    throw makeError('ENETWORK', `读取模型目录失败：${err?.message || err}${cause ? `（${cause}）` : ''}`);
  }
  if (!res.ok) throw makeError('EHTTP', `读取模型目录失败（HTTP ${res.status}）。`);
  let raw;
  try {
    raw = await res.json();
  } catch {
    throw makeError('EBADJSON', '模型目录不是有效的 JSON。');
  }
  return normalizeCatalog(raw);
}

/** Find a model by character and model ids. */
export function findModel(catalog, characterId, modelId) {
  const character = catalog?.characters?.find((c) => c.id === characterId);
  const model = character?.models?.find((m) => m.id === modelId);
  if (!character || !model) return null;
  return { character, model };
}

export function flattenModels(catalog) {
  const out = [];
  for (const character of catalog?.characters || []) {
    for (const model of character.models || []) {
      out.push({ character, model });
    }
  }
  return out;
}

export function latestNotes(model, language = 'zh') {
  const figure = model?.figure;
  const entries = Array.isArray(figure?.changelog) ? figure.changelog : [];
  const current = entries.find((entry) => entry.version === figure?.version);
  return current?.notes ? localized(current.notes, language) : '';
}

export function modelLabel(model, language = 'zh') {
  return localized(model?.name, language) || model?.id || '';
}

export function characterLabel(character, language = 'zh') {
  return localized(character?.name, language) || character?.id || '';
}
