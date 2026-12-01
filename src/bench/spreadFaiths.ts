import {
  ABILITY_COUNT,
  Ab,
  BLOCS,
  RIVALS,
  EndType,
  MAXR,
  TICKS_PER_YEAR,
  awaken,
  castAbility,
  endWar,
  hexDistance,
  livingCivilizations,
  placeHoly,
  pullPrice,
  rivalGod,
  stepSimulation,
  type Simulation,
} from '../sim';
import { updateCellSupply } from '../sim/society/economy';
import { makeVassal, mandateRealm } from '../sim/society/mandate';
import { startRebellionCells } from '../sim/society/rebellion';
import { MapModeId, type MapMode } from '../map/mapModes';

// The "faiths" benchmark scenario (Requirement Religion 11, Mandat 12): the
// most religions and Mandate unrest the map shows at once. On an aged world
// heresies are sown in settlements of every people (Sunder the Faith) and new
// faiths sparked (Spark of a New Faith) until all 16 religion slots are taken,
// so the year's religion steps (spread, schisms, merges) run with the most
// religions there can be. The largest religions awaken rival gods (3 live),
// each given charges of every ability and Faith, so every rival casts once a
// year during the swipes (Requirement Religion 12). The two largest realms lose their far settlements to
// vassals (a rebellion ended at once, the new peoples made vassals: double
// borders), and in the next realms the far half of the settlements turns
// restless at loyalty 20, so their countdowns run (the Mandate's own check
// starts them). During the swipes the map shows Faith · Religions, then
// Loyalty (countdown rings, restless frames), then Political (vassal borders,
// and a shrine in every settlement, a temple in every capital: Requirement Religion 18.5).

/** Loyalty the restless settlements are set to (well below the threshold 45; it rises at most 2 a year). */
const RESTLESS_LOYALTY = 20;
/** Realms whose far settlements become vassals, and realms after them with a countdown. */
const VASSAL_REALMS = 2;
const COUNTDOWN_REALMS = 4;
/** Charges of every ability, and pulls' worth of Faith, each rival god gets (it casts one charge a year). */
const RIVAL_CHARGES = 2;
const RIVAL_PULLS = 3;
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

/**
 * Rival gods (Requirement Religion 12): the largest religions without a god awaken one until RIVALS.maxRivals live,
 * and every rival gets RIVAL_CHARGES of each ability and Faith for RIVAL_PULLS pulls, so each casts once a year
 * (its own yearly step) and pulls during the swipes.
 */
function awakenRivals(sim: Simulation): void {
  const st = sim.religion;
  const g = sim.gods;
  const candidates: number[] = [];
  for (let r = 1; r < MAXR; r++) if (st.alive[r] && !rivalGod(sim, r)) candidates.push(r);
  candidates.sort((a, b) => st.total[b] - st.total[a] || a - b);
  let living = 0;
  for (let r = 1; r < MAXR; r++) if (rivalGod(sim, r)) living++;
  for (const r of candidates) {
    if (living >= RIVALS.maxRivals) break;
    awaken(sim, r);
    living++;
  }
  for (let r = 1; r < MAXR; r++) {
    if (!rivalGod(sim, r)) continue;
    for (let a = 0; a < ABILITY_COUNT; a++) g.charges[r * ABILITY_COUNT + a] += RIVAL_CHARGES;
    for (let k = 1; k <= RIVAL_PULLS; k++) g.faith[r] += pullPrice(g.pulls[r] + k);
  }
}

/** Many religions, rival gods, vassals and running countdowns (see above), then a quarter year (the map's snapshot). */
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
  awakenRivals(sim);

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
  // 4. Shrines and temples (Requirement Religion 18.5): a shrine in every settlement, a temple in every capital,
  // in a free slot or else the last one (its supply follows).
  placeShrinesEverywhere(sim);
  sim.mandate.version++;
  sim.snapshotVersion++;
  const quarter = TICKS_PER_YEAR / 4;
  for (let t = 0; t < quarter && !sim.gameOver; t++) stepSimulation(sim);
}

/** A standing shrine in every settlement and a temple in every capital (forced into the last slot if none is free). */
export function placeShrinesEverywhere(sim: Simulation): void {
  const w = sim.world;
  for (let c = 0; c < w.cellCount; c++) {
    if (sim.cellPop[c] <= 0 || w.owner[c] === 0) continue;
    if (placeHoly(sim, c, sim.civs[w.owner[c]]?.capital === c, true)) updateCellSupply(sim, c);
  }
}
