import {
  ABILITIES,
  ABILITY_COUNT,
  Ab,
  Biome,
  SHIFT_DRIER,
  SHIFT_WETTER,
  TargetKind,
  canCast,
  castAbility,
  checkBiomesFast,
  MAXR,
  PLAYER_GOD,
  livingCivilizations,
  shiftedBiome,
  type Simulation,
} from '../sim';
import { hexDistance } from '../sim/hex';
import type { BenchTick } from '../state/worldStore';

// The "gacha" benchmark scenario (Requirement Gacha 10): the most the god's
// abilities change on the map at once. On an aged world the setup casts
// charges of all 31 abilities on targets spread around the map's center,
// where the benchmark's view swipes: wild fires in forests, great rivers
// and their lakes, biome shifts both ways, more and fewer building slots
// (the slot arrays grow), fertile and exhausted soil, droughts and new
// deposits, every people ability on every people and the leader abilities
// on every leader, and the faith abilities (Requirement Religion 8, Mandat 9):
// heresies sown near the center, a new faith in the largest peoples, a trait
// given to and taken from every religion, two religions merged, and Decree of
// Grace on every people with unrest. During the swipes, `gachaDuringSwipes` keeps the land
// changing: new fires while fewer than MIN_BURNING hexes burn, a biome
// shift back and forth and now and then a new river, so terrain tiles,
// fires and ruins are redrawn throughout (only while the map rests, as in the game),
// and now and then a running Fertile Blessing or Grateful Hearts is cast on again
// (its stack grows; the setup already stacks them and the other people effects 4 deep).
// The natural biome changes (Requirement Dynamische Biome 11) run accelerated
// too: every land hex is checked every BIOME_EVERY ticks instead of every 5
// years, split into BIOME_SLICES slices between ticks so no frame carries all.

/** Hexes around the map's center the benchmark's view covers while it swipes (zoom 2, 750 pt swipes). */
const NEAR = 12;
/** Targets of the setup near the center, and the spacing between targets of one ability (hexes). */
const SETUP = {
  fires: 8,
  rivers: 6,
  shifts: 16,
  blessings: 6,
  droughts: 3,
  exhausted: 6,
  veins: 6,
  sunders: 3,
  sparks: 2,
  spacing: 3,
  /** Casts of the same ability on the same target (a stack of 4 = strength f(4) = 2): Fertile Blessing, people effects, Honed Mind, heirs. */
  stack: 4,
};
/**
 * During the swipes: weeks between new fires (up to FIRES_AT_ONCE while fewer than MIN_BURNING hexes burn),
 * biome shifts back and forth, burnt plains turned back into forest (so there is always something to burn)
 * and new rivers.
 */
const FIRE_EVERY = 3;
const FIRES_AT_ONCE = 3;
const MIN_BURNING = 24;
const SHIFT_EVERY = 13;
const REGROW_EVERY = 5;
const RIVER_EVERY = 52;
/** Weeks between casts that raise a running stack during the swipes (Fertile Blessing and Grateful Hearts in turn). */
const STACK_EVERY = 17;
/** Hexes the biome shift during the swipes flips back and forth (a step wetter, then a step drier). */
const FLIP_TARGETS = 4;
/** The accelerated biome check during the swipes: every hex every BIOME_EVERY ticks, in BIOME_SLICES slices per tick. */
const BIOME_EVERY = 5;
const BIOME_SLICES = 8;

/** The world's cells by distance from the map's center (the view the benchmark zooms to). */
function byCenter(sim: Simulation): Int32Array {
  const w = sim.world;
  const center = Math.floor(w.height / 2) * w.width + Math.floor(w.width / 2);
  const dist = new Float64Array(w.cellCount);
  const cells: number[] = [];
  for (let c = 0; c < w.cellCount; c++) {
    dist[c] = hexDistance(w, center, c);
    cells.push(c);
  }
  cells.sort((a, b) => dist[a] - dist[b] || a - b);
  const out = Int32Array.from(cells);
  nearCount = cells.findIndex((c) => dist[c] > NEAR);
  if (nearCount < 0) nearCount = cells.length;
  return out;
}
let nearCount = 0;

/** A charge of `ability` cast on `target` (the charge is given first; taken back when the target isn't valid). */
function cast(sim: Simulation, ability: number, target: number, option = 0): boolean {
  sim.gacha.charges[ability]++;
  if (castAbility(sim, ability, target, option)) return true;
  sim.gacha.charges[ability]--;
  return false;
}

/** Casts `ability` on up to `count` valid hexes nearest the center, `spacing` apart; returns them. */
function castNear(sim: Simulation, order: Int32Array, ability: number, count: number, spacing: number, option = 0): number[] {
  const done: number[] = [];
  for (let i = 0; i < order.length && done.length < count; i++) {
    const c = order[i];
    if (done.some((d) => hexDistance(sim.world, d, c) < spacing)) continue;
    if (cast(sim, ability, c, option)) done.push(c);
  }
  return done;
}

/** The setup: charges of all 31 abilities cast on spread targets (see above). */
export function castGacha(sim: Simulation): void {
  const order = byCenter(sim);
  castNear(sim, order, Ab.WildFire, SETUP.fires, SETUP.spacing + 1);
  castNear(sim, order, Ab.GreatRiver, SETUP.rivers, SETUP.spacing + 1);
  castNear(sim, order, Ab.BiomeShift, SETUP.shifts / 2, SETUP.spacing, SHIFT_WETTER);
  castNear(sim, order, Ab.BiomeShift, SETUP.shifts / 2, SETUP.spacing, SHIFT_DRIER);
  const blessed = castNear(sim, order, Ab.FertileBlessing, SETUP.blessings, SETUP.spacing);
  const dry = castNear(sim, order, Ab.Drought, SETUP.droughts, 7);
  // Stacks (Requirement Gacha 7.1a): the same ability on the same target again raises the running effect's stack.
  for (let k = 1; k < SETUP.stack; k++) for (const c of blessed) cast(sim, Ab.FertileBlessing, c);
  for (const c of dry) cast(sim, Ab.Drought, c);
  castNear(sim, order, Ab.ExhaustedSoil, SETUP.exhausted, SETUP.spacing);
  castNear(sim, order, Ab.RichVein, SETUP.veins, SETUP.spacing);
  // Slots: one more on every settlement (the slot arrays grow), one fewer on every third where one is free.
  let settled = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] === 0) continue;
    cast(sim, Ab.WideFoundations, c);
    if (settled++ % 3 === 0) cast(sim, Ab.CrampedGround, c);
  }
  // Faiths: heresies near the center, a new faith in the largest peoples (as long as there is a free religion slot).
  castNear(sim, order, Ab.SunderTheFaith, SETUP.sunders, SETUP.spacing + 1);
  const peoples = livingCivilizations(sim).sort((a, b) => b.population - a.population);
  for (let i = 0, sparked = 0; i < peoples.length && sparked < SETUP.sparks; i++) if (cast(sim, Ab.SparkOfANewFaith, peoples[i].id)) sparked++;
  castOnReligions(sim);
  // Every people and leader ability on every people (as far as the effect list and the leaders allow).
  for (const civ of livingCivilizations(sim)) {
    for (let a = 0; a < ABILITY_COUNT; a++) {
      const kind = ABILITIES[a].target;
      if (kind === TargetKind.Hex || kind === TargetKind.Religion || a === Ab.BrittleCrown || a === Ab.SparkOfANewFaith) continue;
      cast(sim, a, civ.id);
      // A second trait from the god on top.
      if (a === Ab.GiftOfTrait) cast(sim, a, civ.id);
      // Stacked: the timed people effects, Honed Mind and the heirs' counters cast SETUP.stack times in all.
      if (kind === TargetKind.People || a === Ab.HonedMind || a === Ab.YoungHeir || a === Ab.DynastysHeir) {
        // Not Doubt: its one-time part (faith −0.15 per cast) would cost the god its believers.
        if (a === Ab.Doubt) continue;
        for (let k = 1; k < SETUP.stack; k++) cast(sim, a, civ.id);
      }
    }
  }
  sim.snapshotVersion++;
}

/** Lost Doctrine and Blessed Doctrine on every religion, then Covenant of One on the two smallest besides yours. */
export function castOnReligions(sim: Simulation): void {
  const st = sim.religion;
  for (let r = 0; r < MAXR; r++) {
    if (!st.alive[r]) continue;
    // Taken first, so the trait the god gives stays.
    cast(sim, Ab.LostDoctrine, r);
    cast(sim, Ab.BlessedDoctrine, r);
  }
  const small: number[] = [];
  for (let r = 1; r < MAXR; r++) if (st.alive[r]) small.push(r);
  small.sort((a, b) => st.total[a] - st.total[b] || a - b);
  if (small.length >= 2) cast(sim, Ab.CovenantOfOne, small[1], small[0]);
}

/**
 * The game clock's work between ticks during the gacha benchmark
 * (worldStore.setBenchTick): after every tick it keeps fires burning, flips a
 * few biomes near the center back and forth and lays a river now and then,
 * and in slices before the next tick it runs the accelerated biome check, so
 * the land keeps changing during the swipes. One per world.
 */
export function gachaDuringSwipes(): BenchTick {
  return {
    afterTick: castDuringSwipes(),
    slices: BIOME_SLICES,
    slice: (sim, slice) => checkBiomesFast(sim, BIOME_EVERY, slice, BIOME_SLICES),
  };
}

/** The casts after every tick (see gachaDuringSwipes). */
function castDuringSwipes(): (sim: Simulation) => void {
  let order: Int32Array | null = null;
  let world: Simulation['world'] | null = null;
  let weeks = 0;
  let flips: number[] = [];
  let flip = 0;
  let next = 0;
  let regrow = 0;
  return (sim) => {
    if (world !== sim.world) {
      world = sim.world;
      order = byCenter(sim);
      weeks = 0;
      flip = 0;
      next = 0;
      regrow = 0;
      flips = [];
      // Land hexes near the center that a shift can turn either way.
      for (let i = 0; i < nearCount && flips.length < FLIP_TARGETS; i++) {
        const c = order[i];
        if (flips.some((d) => hexDistance(sim.world, d, c) < 3)) continue;
        if (canFlip(sim, c)) flips.push(c);
      }
    }
    const near = order!;
    weeks++;
    // One kind of cast per week at most, so no tick carries several (rivers first, then shifts, regrowth, fires).
    if (weeks % RIVER_EVERY === 0) {
      for (let k = 0; k < nearCount; k++) {
        const c = near[(weeks * 7 + k) % nearCount];
        if (sim.world.riverFlow[c] <= 0 && cast(sim, Ab.GreatRiver, c)) break;
      }
    } else if (weeks % STACK_EVERY === 0) {
      // A running stack grows (Requirement Gacha 7.1a): the land effect is taken off and put on again stronger.
      restack(sim, Math.floor(weeks / STACK_EVERY) % 2 === 0 ? Ab.FertileBlessing : Ab.GratefulHearts);
    } else if (weeks % SHIFT_EVERY === 0 && flips.length > 0) {
      const c = flips[flip % flips.length];
      // Each target a step wetter, then back drier on its next turn.
      const option = Math.floor(flip / flips.length) % 2 === 0 ? SHIFT_WETTER : SHIFT_DRIER;
      cast(sim, Ab.BiomeShift, c, option);
      flip++;
    } else if (weeks % REGROW_EVERY === 0) {
      // Burnt land near the center grows back into forest: a shift wetter on the nearest plains.
      for (let k = 0; k < nearCount; k++) {
        const c = near[(regrow + k) % nearCount];
        if (sim.world.biome[c] === Biome.Plains && sim.gacha.burning[c] === 0 && cast(sim, Ab.BiomeShift, c, SHIFT_WETTER)) {
          regrow = (regrow + k + 1) % nearCount;
          break;
        }
      }
    } else if (weeks % FIRE_EVERY === 0) {
      // The next burnable hexes near the center (farther out once those are burnt), round the list.
      const range = Math.min(near.length, 2 * nearCount);
      for (let k = 0, lit = 0; k < range && lit < FIRES_AT_ONCE && burningCount(sim) < MIN_BURNING; k++) {
        const c = near[(next + k) % range];
        if (cast(sim, Ab.WildFire, c)) {
          next = (next + k + 1) % range;
          lit++;
        }
      }
    }
  };
}

/** Casts `ability` once more on the target of its first running effect (the stack rises by one). */
function restack(sim: Simulation, ability: number): void {
  const g = sim.gacha;
  for (let i = 0; i < g.effAbility.length; i++) {
    if (g.effAbility[i] === ability && g.effGod[i] === PLAYER_GOD) {
      cast(sim, ability, g.effTarget[i]);
      return;
    }
  }
}

/** Whether a shift of `c` wetter is valid now and its biome comes back with a shift drier (Plains, Forest, Jungle, Savanna...). */
function canFlip(sim: Simulation, c: number): boolean {
  const b = sim.world.biome[c];
  const wetter = shiftedBiome(b, SHIFT_WETTER);
  return wetter >= 0 && shiftedBiome(wetter, SHIFT_DRIER) === b && canCast(sim, Ab.BiomeShift, c, SHIFT_WETTER);
}

/** Hexes burning now. */
export function burningCount(sim: Simulation): number {
  return sim.gacha.fireCount;
}
