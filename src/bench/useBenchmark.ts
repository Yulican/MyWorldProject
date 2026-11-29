import { useCallback, useRef, useState } from 'react';
import type { MapController } from '../map/WorldMap';
import { randomSeed } from '../sim';
import { gcTotals, logWork, perfEvents, setWorkLogging, workBetween } from '../state/perfStats';
import { setSaveBenchmark } from '../state/saveGame';
import { benchSlot } from '../state/saveSlot';
import { POLITICAL } from '../map/mapModes';
import { advanceYears, createNewWorld, setBenchTick, setChronicleDialogs, setExtraArmies, setMapMode } from '../state/worldStore';
import { armyDecoys } from './armyDecoys';
import { startBenchSaves, type BenchSaves } from './benchSaves';
import { castGacha, gachaDuringSwipes } from './castGacha';
import { fillWithBuildings } from './fillBuildings';
import { MODE_SWITCH_EVERY, modeForSwipe } from './modeCycle';
import { openTrade } from './openTrade';
import { declareWarsEverywhere } from './declareWars';
import { empowerGovernment } from './empowerGovernment';
import { openDiplomacy } from './openDiplomacy';
import { FAITH_MODE_EVERY, faithModeForSwipe, spreadFaiths } from './spreadFaiths';
import { stirUnrest } from './stirUnrest';
import {
  BENCHMARK,
  SAVE_LOAD_AT_SWIPE,
  SCENARIOS,
  evaluateSwipe,
  summarizeBenchmark,
  swipePlan,
  type BenchmarkSummary,
  type ScenarioName,
  type SwipeResult,
  type SwipeStats,
} from './benchmark';

/** Log prefix CI looks for in logcat (scripts/run-benchmark.sh). */
const LOG = 'MYWORLD_BENCH';
/** Time for a new world's map layers to be built and laid out, and the previous world collected (worldStore OLD_WORLD_GC_DELAY_MS). */
const WORLD_SETTLE_MS = 1500;
const ZOOM_SETTLE_MS = 500;
const PAUSE_MS = 250;

export type BenchmarkStatus =
  | { running: true; scenario: ScenarioName; world: number; swipe: number; failed: number }
  | { running: false; summary: BenchmarkSummary };

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs the map benchmark (see benchmark.ts) on the live map: for each of five
 * random worlds (simulated first for the scenario's years), zoom in, run one
 * unmeasured warm-up swipe, then the 80 measured swipes. Every swipe and the
 * summary go to the log.
 */
export function useBenchmark(controller: { current: MapController | null }) {
  const [status, setStatus] = useState<BenchmarkStatus | null>(null);
  const running = useRef(false);

  const run = useCallback(async (scenario: ScenarioName = 'young') => {
    if (running.current) return;
    running.current = true;
    // The benchmark never reads or writes the player's save and doesn't autosave.
    setSaveBenchmark(true);
    // Chronicle dialogs would pause the game; the benchmark keeps it running.
    setChronicleDialogs(false);
    const plan = swipePlan();
    const results: SwipeResult[] = [];
    console.log(`${LOG}_START ${JSON.stringify({ ...BENCHMARK, scenario })}`);
    const stopMonitor = monitorJsThread();
    for (let world = 0; world < BENCHMARK.worlds; world++) {
      const seed = randomSeed();
      createNewWorld(seed);
      const setup = SCENARIOS[scenario];
      // The war scenario draws the worst case: extra markers up to 32 armies on the map (armyDecoys.ts).
      setExtraArmies(setup.war ? armyDecoys() : null);
      // The gacha scenario keeps the land changing during the swipes (castGacha.ts).
      setBenchTick(setup.gacha ? gachaDuringSwipes() : null);
      const prepare = setup.buildings
        ? fillWithBuildings
        : setup.unrest
          ? stirUnrest
          : setup.trade
            ? openTrade
            : setup.diplomacy
              ? openDiplomacy
              : setup.government
                ? empowerGovernment
                : setup.war
                  ? declareWarsEverywhere
                  : setup.gacha
                    ? castGacha
                    : setup.faiths
                      ? spreadFaiths
                      : undefined;
      advanceYears(setup.years, prepare);
      setStatus({ running: true, scenario, world, swipe: 0, failed: results.filter((r) => !r.pass).length });
      await delay(WORLD_SETTLE_MS);
      let map = controller.current;
      if (!map) throw new Error('Benchmark: the map is not ready.');
      // The modes scenario starts in its first mode (a new world is in Political), before zooming in.
      if (setup.modes) setMapMode(modeForSwipe(0));
      // The faiths scenario starts in Faith · Religions (then Loyalty, then Political, spreadFaiths.ts).
      if (setup.faiths) setMapMode(faithModeForSwipe(0));
      map.zoomToCenter(BENCHMARK.zoom);
      await delay(ZOOM_SETTLE_MS);
      await map.swipe(plan[0]);
      // The save scenario: the autosave runs over and over during the swipes (benchSaves.ts).
      const saves: BenchSaves | null = setup.save ? startBenchSaves(benchSlot()) : null;
      for (let i = 0; i < plan.length; i++) {
        if (saves && i === SAVE_LOAD_AT_SWIPE) {
          // Once per world, while the map rests: the last save loaded back as "Load" does; the map is built anew.
          const t0 = performance.now();
          const load = await saves.loadLatest();
          logWork('bench save loaded', t0, performance.now() - t0);
          console.log(`${LOG}_SAVE ${JSON.stringify({ world, seed, ...load, ...saves.counts() })}`);
          await delay(WORLD_SETTLE_MS);
          const again = controller.current;
          if (!again) throw new Error('Benchmark: the map is not ready.');
          map = again;
          map.zoomToCenter(BENCHMARK.zoom);
          await delay(ZOOM_SETTLE_MS);
          await map.swipe(plan[0]);
        }
        // The modes scenario: the next mode between two swipes; its tiles are redrawn while the map rests.
        if (setup.modes && i > 0 && i % MODE_SWITCH_EVERY === 0) setMapMode(modeForSwipe(i));
        if (setup.faiths && i > 0 && i % FAITH_MODE_EVERY === 0) setMapMode(faithModeForSwipe(i));
        await delay(PAUSE_MS);
        const before = { ...perfEvents, ...gcStats() };
        const swipeStart = performance.now();
        const stats = await map.swipe(plan[i]);
        const events: Record<string, number> = {};
        for (const [k, v] of Object.entries({ ...perfEvents, ...gcStats() })) {
          events[k] = Math.round((v - before[k as keyof typeof before]) * 10) / 10;
        }
        // The UI runtime's own collections during the swipe (counted on the UI thread).
        events.uiGcCount = stats.uiGcCount ?? 0;
        events.uiGcMs = Math.round((stats.uiGcMs ?? 0) * 10) / 10;
        const evaluated = evaluateSwipe(stats);
        const result = {
          world,
          seed,
          direction: plan[i].direction,
          ...evaluated,
          events,
          ...(evaluated.pass ? {} : { worstFrame: worstFrameWork(swipeStart, stats) }),
        };
        results.push(result);
        console.log(`${LOG}_SWIPE ${JSON.stringify(result)}`);
        setStatus({ running: true, scenario, world, swipe: i + 1, failed: results.filter((r) => !r.pass).length });
      }
      if (saves) {
        saves.stop();
        console.log(`${LOG}_SAVE ${JSON.stringify({ world, seed, end: true, ...saves.counts() })}`);
      }
    }
    stopMonitor();
    const summary = { ...summarizeBenchmark(results), scenario };
    console.log(`${LOG}_DONE ${JSON.stringify(summary)}`);
    setStatus({ running: false, summary });
    setExtraArmies(null);
    setBenchTick(null);
    setMapMode(POLITICAL);
    setChronicleDialogs(true);
    setSaveBenchmark(false);
    running.current = false;
  }, [controller]);

  return { status, run };
}

/**
 * Garbage collections of the JS engine so far and their time in ms (Hermes;
 * zeros elsewhere). The collector also runs on other threads, so it can cost
 * frames without any app work.
 */
function gcStats(): { gcCount: number; gcMs: number } {
  const hermes = (globalThis as { HermesInternal?: { getInstrumentedStats?: () => Record<string, number> } })
    .HermesInternal;
  const stats = hermes?.getInstrumentedStats?.();
  // Hermes reports the GC time in seconds.
  return { gcCount: stats?.js_numGCs ?? 0, gcMs: (stats?.js_gcTime ?? 0) * 1000 };
}

/**
 * Watches the JS thread while the benchmark runs: a frame callback that comes
 * late means the thread was busy (work not logged elsewhere: React renders,
 * timers, garbage collection), and every collection is logged with its time.
 * Turns the work log on (perfStats.logWork) and returns the function that stops both.
 */
function monitorJsThread(): () => void {
  setWorkLogging(true);
  let prev = performance.now();
  let gc = gcTotals();
  let id = requestAnimationFrame(function onFrame(now) {
    const gap = now - prev;
    // Frames come every 16.7 ms; one that is 8 ms late or more is worth naming.
    if (gap > 25) logWork('JS thread busy (frame callback late)', prev, gap);
    const next = gcTotals();
    if (next.count !== gc.count) logWork(`GC ${next.count - gc.count}×`, prev, next.ms - gc.ms);
    gc = next;
    prev = now;
    id = requestAnimationFrame(onFrame);
  });
  return () => {
    cancelAnimationFrame(id);
    setWorkLogging(false);
  };
}

/**
 * What ran around the worst frame of a swipe: the JS work logged from 8 ms
 * before it began to 24 ms after it ended (the UI thread's clock is mapped
 * through the swipe's start, which is known only to a frame or so), and the
 * UI thread's tile and army pictures in that frame.
 */
function worstFrameWork(swipeStart: number, stats: SwipeStats): string {
  const parts: string[] = [];
  if (stats.worstStartMs !== undefined && stats.worstEndMs !== undefined) {
    parts.push(...workBetween(swipeStart + stats.worstStartMs - 8, swipeStart + stats.worstEndMs + 24));
    parts.push(`at ${stats.worstStartMs.toFixed(0)}-${stats.worstEndMs.toFixed(0)} ms of the swipe`);
  }
  parts.push(
    `UI: ${stats.worstTileDraws ?? 0} tile pictures, ${stats.worstArmySwaps ?? 0} army pictures, ` +
      `${stats.worstUiGcCount ?? 0} UI-runtime GC ${(stats.worstUiGcMs ?? 0).toFixed(1)}ms (since the last long frame), ` +
      `UI callback ${(stats.worstCallbackLateMs ?? 0).toFixed(0)}ms later than the swipe's promptest`,
  );
  return parts.join('; ');
}
