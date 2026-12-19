/** Static library configuration. */
export const DEFAULT_CATALOG_URL = 'https://github.com/rszman/cortico-2d-models/releases/latest/download/catalog.json';
export const CATALOG_URL_ENV = 'CORTICO_FIGURE_LIBRARY_CATALOG_URL';
export const UPDATE_MODES = ['manual', 'check', 'auto'];
export const DEFAULT_SETTINGS = {
  updateMode: 'check',
  catalogUrl: '',
};
export const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const PANEL_IDS = ['library', 'installed', 'downloads', 'settings', 'about'];
