/** 2D Figure Expansion Library — a Coopanion World extension. */
import { FigureLibraryWorld } from './world.js';

export { FigureLibraryWorld };

export default {
  id: 'figure-library',
  label: '2D 形象模型拓展库',
  defaults: () => ({}),
  configOptions: () => [],
  describe: { tools: [], events: [] },
  create: (ctx) => new FigureLibraryWorld(ctx),
};
