// The mandatory map performance benchmark: what it does and when it passes.
// Plain TypeScript so the rules are testable in Node. The app runs it (see
// useBenchmark) and CI fails when it doesn't pass (scripts/run-benchmark.sh).

/**
 * Scenarios: the same swipes over young worlds (a single tribe), over worlds
 * simulated for 300 years first (many peoples, territories, roads and
 * cities), over such worlds where every settled hex is a big city and free
 * land next to them has ruins, a shrine or temple in every city (the most
 * icons the map can show, see fillBuildings.ts), over such worlds where every settlement but the
 * capitals rose up (the most peoples and borders, see stirUnrest.ts), where
 * every settlement trades (openTrade.ts), where every people opened its
 * borders to every other and trades freely (dashed borders, merchants
 * abroad; openDiplomacy.ts), and where seats of government and government
 * buildings stand everywhere (flags, government traders, soldiers; empowerGovernment.ts),
 * where all peoples are at war in pairs, their armies out and the
 * attackers besieging their goal seats (army markers, siege frames, red
 * dashed war borders; declareWars.ts), and where the god cast charges of
 * all 25 abilities and keeps fires burning, biomes shifting and rivers
 * springing during the swipes (terrain tiles redrawn, fires; castGacha.ts),
 * where the autosave runs over and over during the swipes, and the
 * save is loaded back once per world while the map rests (benchSaves.ts),
 * and where the map mode goes through all modes and sub-modes during the
 * swipes (colors and numbers in the tiles; modeCycle.ts), and where all 16
 * religion slots are taken, the largest realms have vassals and countdowns
 * run and every settlement has a shrine, every capital a temple, shown in the
 * Faith, Loyalty and Political modes (spreadFaiths.ts).
 * All other scenarios run in the Political mode.
 */
export const SCENARIOS: Record<
  'young' | 'aged' | 'cities' | 'unrest' | 'trade' | 'diplomacy' | 'government' | 'war' | 'gacha' | 'save' | 'modes' | 'faiths',
  {
    years: number;
    buildings?: boolean;
    unrest?: boolean;
    trade?: boolean;
    diplomacy?: boolean;
    government?: boolean;
    war?: boolean;
    gacha?: boolean;
    save?: boolean;
    modes?: boolean;
    faiths?: boolean;
  }
> = {
  young: { years: 0 },
  aged: { years: 300 },
  cities: { years: 300, buildings: true },
  unrest: { years: 300, unrest: true },
  trade: { years: 300, trade: true },
  diplomacy: { years: 300, diplomacy: true },
  government: { years: 300, government: true },
  war: { years: 300, war: true },
  gacha: { years: 300, gacha: true },
  save: { years: 300, save: true },
  modes: { years: 300, modes: true },
  faiths: { years: 300, faiths: true },
};

/** The save scenario loads its last save back after this many swipes of each world (while the map rests). */
export const SAVE_LOAD_AT_SWIPE = 40;
export type ScenarioName = keyof typeof SCENARIOS;

export function scenarioFromUrl(url: string): ScenarioName {
  const match = /[?&]scenario=(\w+)/.exec(url);
  return match && match[1] in SCENARIOS ? (match[1] as ScenarioName) : 'young';
}

export const BENCHMARK = {
  worlds: 5,
  zoom: 2,
  /** Map speed during a swipe, in screen points per second. */
  speed: 1500,
  /** Length of one swipe in screen points (0.5 s at 1500 pt/s). */
  swipeLength: 750,
  swipesPerDirection: 10,
  /** Every single swipe must reach this frame rate... */
  minFps: 60,
  /** ...and no frame in it may take longer than this. */
  maxWorstMs: 25,
} as const;

/** The eight directions, as unit vectors in screen space (y down). */
const D = Math.SQRT1_2;
export const DIRECTIONS = [
  { name: 'N', x: 0, y: -1 },
  { name: 'NE', x: D, y: -D },
  { name: 'E', x: 1, y: 0 },
  { name: 'SE', x: D, y: D },
  { name: 'S', x: 0, y: 1 },
  { name: 'SW', x: -D, y: D },
  { name: 'W', x: -1, y: 0 },
  { name: 'NW', x: -D, y: -D },
] as const;

export type Swipe = { direction: string; dx: number; dy: number; durationMs: number };

/**
 * The swipes for one world. Each direction alternates with its opposite, so
 * the view moves back and forth instead of running into the map's top or
 * bottom edge.
 */
export function swipePlan(): Swipe[] {
  const { swipeLength, speed, swipesPerDirection } = BENCHMARK;
  const durationMs = (swipeLength / speed) * 1000;
  const swipes: Swipe[] = [];
  for (let d = 0; d < 4; d++) {
    const a = DIRECTIONS[d];
    const b = DIRECTIONS[d + 4];
    for (let i = 0; i < swipesPerDirection; i++) {
      for (const dir of [a, b]) {
        swipes.push({ direction: dir.name, dx: dir.x * swipeLength, dy: dir.y * swipeLength, durationMs });
      }
    }
  }
  return swipes;
}

/** Frames measured during one swipe. */
export type SwipeStats = {
  frames: number;
  timeMs: number;
  worstMs: number;
  /** When the worst frame began and ended, in ms after the swipe's first frame began (UI thread clock). */
  worstStartMs?: number;
  worstEndMs?: number;
  /** UI-thread work in the worst frame: tile pictures recorded, army pictures swapped in. */
  worstTileDraws?: number;
  worstArmySwaps?: number;
  /** Garbage collections of the UI runtime (the worklets' own heap; they stop the UI thread) in the swipe and in its worst frame, with their time. */
  uiGcCount?: number;
  uiGcMs?: number;
  worstUiGcCount?: number;
  worstUiGcMs?: number;
  /** How much later than the swipe's promptest frame the worst frame's UI callback ran after the frame's time (large: the UI thread was busy before it; small: the wait was in rendering, after it). */
  worstCallbackLateMs?: number;
};

export type SwipeResult = {
  world: number;
  seed: number;
  direction: string;
  fps: number;
  worstMs: number;
  pass: boolean;
  /** What else happened in the app during the swipe (see perfStats.perfEvents), to find what costs frames. */
  events?: Record<string, number>;
  /** What ran around the worst frame: JS work by label with its ms (perfStats.logWork) and the UI thread's tile and army pictures. */
  worstFrame?: string;
};

export function evaluateSwipe(stats: SwipeStats): { fps: number; worstMs: number; pass: boolean } {
  const fps = stats.timeMs > 0 ? (stats.frames * 1000) / stats.timeMs : 0;
  // Rounded to whole fps: a 60 Hz display reports 59.9 fps for a perfect swipe.
  const pass = Math.round(fps) >= BENCHMARK.minFps && stats.worstMs <= BENCHMARK.maxWorstMs;
  return { fps, worstMs: stats.worstMs, pass };
}

export type BenchmarkSummary = {
  scenario?: ScenarioName;
  pass: boolean;
  swipes: number;
  failed: number;
  minFps: number;
  medianFps: number;
  worstMs: number;
  seeds: number[];
};

export function summarizeBenchmark(results: SwipeResult[]): BenchmarkSummary {
  const fps = results.map((r) => r.fps).sort((a, b) => a - b);
  const failed = results.filter((r) => !r.pass).length;
  return {
    pass: results.length === BENCHMARK.worlds * DIRECTIONS.length * BENCHMARK.swipesPerDirection && failed === 0,
    swipes: results.length,
    failed,
    minFps: fps.length ? fps[0] : 0,
    medianFps: fps.length ? fps[Math.floor(fps.length / 2)] : 0,
    worstMs: results.reduce((m, r) => Math.max(m, r.worstMs), 0),
    seeds: [...new Set(results.map((r) => r.seed))],
  };
}
