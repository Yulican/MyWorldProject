import {
  Ab,
  BLOCS,
  EndType,
  MAXR,
  TICKS_PER_YEAR,
  castAbility,
  endWar,
  hexDistance,
  livingCivilizations,
  stepSimulation,
  type Simulation,
} from '../sim';
import { makeVassal, mandateRealm } from '../sim/society/mandate';
import { startRebellionCells } from '../sim/society/rebellion';
import { MapModeId, type MapMode } from '../map/mapModes';

// The "faiths" benchmark scenario (Requirement Religion 11, Mandat 12): the
// most religions and Mandate unrest the map shows at once. On an aged world
// heresies are sown in settlements of every people (Sunder the Faith) and new
// faiths sparked (Spark of a New Faith) until all 16 religion slots are taken,
// so the year's religion steps (spread, schisms, merges) run with the most
// religions there can be. The two largest realms lose their far settlements to
// vassals (a rebellion ended at once, the new peoples made vassals: double
// borders), and in the next realms the far half of the settlements turns
// restless at loyalty 20, so their countdowns run (the Mandate's own check
// starts them). During the swipes the map shows Faith · Religions, then
// Loyalty (countdown rings, restless frames), then Political (vassal borders).

/** Loyalty the restless settlements are set to (well below the threshold 45; it rises at most 2 a year). */
const RESTLESS_LOYALTY = 20;
/** Realms whose far settlements become vassals, and realms after them with a countdown. */
const VASSAL_REALMS = 2;
const COUNTDOWN_REALMS = 4;
/** Swipes per map mode of FAITH_MODES (3 x 27 = 81 >= the 80 swipes). */
export const FAITH_MODE_EVERY = 27;
export const FAITH_MODES: readonly MapMode[] = [
  { id: MapModeId.Faith, sub: 0 },
  { id: MapModeId.Loyalty, sub: 0 },
  { id: MapModeId.Political, sub: 0 },
];

/** The map mode of swipe `i` (0-based) in the faiths scenario. */
export function faithModeForSwipe(i: number): MapMode {
  return FAITH_MODES[Math.floor(i / FAITH_MODE_EVERY) % FAITH_MODES.length];
}

/** A charge of `ability` cast on `target` (given first, taken back when the target isn't valid). */
function cast(sim: Simulation, ability: number, target: number): boolean {
  sim.gacha.charges[ability]++;
  if (castAbility(sim, ability, target)) return true;
  sim.gacha.charges[ability]--;
  return false;
}

const aliveReligions = (sim: Simulation) => sim.religion.alive.reduce((n, a) => n + a, 0);

/** The settlements of `civ` but its capital, farthest from the capital first. */
function farSettlements(sim: Simulation, civ: number): number[] {
  const w = sim.world;
  const cap = sim.civs[civ]?.capital ?? -1;
  if (cap < 0) return [];
  const cells: number[] = [];
  for (let c = 0; c < w.cellCount; c++) if (w.owner[c] === civ && sim.cellPop[c] > 0 && c !== cap) cells.push(c);
  return cells.sort((a, b) => hexDistance(w, cap, b) - hexDistance(w, cap, a) || a - b);
}

/** Many religions, vassals and running countdowns (see above), then a quarter year (the map's snapshot). */
export function spreadFaiths(sim: Simulation): void {
  // 1. Heresies in every people's settlements, round by round, then new faiths, until the slots are full.
  const peoples = livingCivilizations(sim).sort((a, b) => b.population - a.population || a.id - b.id);
  const lists = peoples.map((p) => farSettlements(sim, p.id));
  for (let round = 0; aliveReligions(sim) < MAXR && round < 8; round++) {
    for (const cells of lists) {
      if (aliveReligions(sim) >= MAXR) break;
      for (let k = round; k < cells.length; k += 8) if (cast(sim, Ab.SunderTheFaith, cells[k])) break;
    }
  }
  for (const p of peoples) if (aliveReligions(sim) < MAXR) cast(sim, Ab.SparkOfANewFaith, p.id);

  // 2. Vassals: the far third of the two largest realms breaks away and becomes their vassals.
  const realms = livingCivilizations(sim)
    .filter((c) => sim.mandate.vassalOf[c.id] < 0 && farSettlements(sim, c.id).length >= 4)
    .sort((a, b) => b.population - a.population || a.id - b.id)
    .map((c) => c.id);
  let made = 0;
  for (const mother of realms) {
    if (made === VASSAL_REALMS) break;
    const far = farSettlements(sim, mother);
    const before = new Set(livingCivilizations(sim).map((c) => c.id));
    const s = startRebellionCells(sim, mother, far.slice(0, Math.ceil(far.length / 3)));
    if (s < 0) continue;
    endWar(sim, s, EndType.Exhausted);
    for (const civ of livingCivilizations(sim)) if (!before.has(civ.id) && civ.id !== mother) makeVassal(sim, civ.id, mother);
    made++;
  }

  // 3. Countdowns: in the next realms the far half of the settlements is restless; the Mandate's check starts the countdown.
  let counted = 0;
  for (const civ of realms) {
    if (counted === COUNTDOWN_REALMS || !sim.civs[civ] || sim.mandate.vassalOf[civ] >= 0) continue;
    if (livingCivilizations(sim).some((c) => sim.mandate.vassalOf[c.id] === civ)) continue;
    const far = farSettlements(sim, civ);
    for (const c of far.slice(0, Math.ceil(far.length / 2))) {
      sim.mandate.loyalty[c] = RESTLESS_LOYALTY;
      sim.mandate.restless[c] = 1;
    }
    mandateRealm(sim, civ);
    for (let k = 0; k < BLOCS; k++) {
      if (sim.mandate.blocActive[k] && sim.mandate.blocCiv[k] === civ) {
        counted++;
        break;
      }
    }
  }
  sim.mandate.version++;
  sim.snapshotVersion++;
  const quarter = TICKS_PER_YEAR / 4;
  for (let t = 0; t < quarter && !sim.gameOver; t++) stepSimulation(sim);
}
