/** Static library configuration. */
export const DEFAULT_CATALOG_URL = 'https://github.com/rszman/cortico-2d-models/releases/latest/download/catalog.json';
/** Mirrors used only when the GitHub Release catalog cannot be reached. */
export const DEFAULT_CATALOG_FALLBACKS = [
  'https://ghproxy.net/https://raw.githubusercontent.com/rszman/cortico-2d-models/main/catalog.json',
  'https://cdn.jsdelivr.net/gh/rszman/cortico-2d-models@main/catalog.json',
  'https://fastly.jsdelivr.net/gh/rszman/cortico-2d-models@main/catalog.json',
];
export const CATALOG_TIMEOUT_MS = 15_000;
export const CATALOG_URL_ENV = 'CORTICO_FIGURE_LIBRARY_CATALOG_URL';
export const UPDATE_MODES = ['manual', 'check', 'auto'];
export const DEFAULT_SETTINGS = {
  updateMode: 'check',
  catalogUrl: '',
};
export const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const PANEL_IDS = ['library', 'installed', 'downloads', 'settings', 'about'];
