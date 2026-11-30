import { createRng, deriveSeed, type Rng } from '../rng';
import type { World } from '../world/world';
import { PAIRS } from './diplomacy';
import { ABILITIES, Ab, GACHA, TargetKind, canCast, castAs, drawAbility, endGodEffects, pullPrice, religionAt } from './gacha';
import { MAXR, SLOTS, TRAITS, faithCell, lf } from './religion';
import { probe } from './religionProbe';
import { record, type Simulation } from './simulation';

// Rival gods (religion step 2, "Design Documents/Requirement Religion.md" 12, final numbers 17). A religion without a
// god that has had at least RIVALS.awakeBelievers believers for RIVALS.awakeYears years in a row awakens one (the largest
// first, a tie: the older) while fewer than RIVALS.maxRivals live. A rival gathers Faith like the player (0.001 per
// believer and tick), pulls at the same price from the same pool (its own counter `pulls`, from 0), casts at most
// RIVALS.castsPerYear charges a year (yearly, at the start of the tick after the religion year) and chooses the ability
// by the traits of its religion (GOD_WEIGHTS) and the target by 12.3. It dies at once with its religion (death, or
// merged into another), its charges are lost. Random numbers: "gods" (`sim.gods.rng`).
//
// State: flat typed arrays per religion slot (16, index = religion; religion 0 is the player's and has no entry
// here) in `sim.gods`, saved with the game. Running cost: per tick a loop over 16 slots (Faith); per year in one
// tick part the awakening check (16 slots), the pulls, and per living god with a charge at most one cast: a pass over
// the peoples (own and enemy peoples) and, only for a land ability, one pass over the hexes.

export const RIVALS = {
  /** Believers a religion needs, years in a row, living rival gods at most, casts per god and year. */
  awakeBelievers: 150,
  awakeYears: 15,
  maxRivals: 3,
  castsPerYear: 1,
  /** Share of a people a religion needs for the people to count as the god's own (12.3). */
  ownShare: 0.4,
};

/** Religion slots (= religion.ts MAXR), abilities in the pool (= gacha.ts ABILITY_COUNT), people ids (= leaders.ts LEADER_CIVS); literal so the module needs the others only at run time (gods.test.ts checks them). */
const SLOTS_N = 16;
const POOL = 31;
const CIVS = 256;

export type Gods = {
  rng: Rng;
  /** 1 while religion r has a rival god (r >= 1); the religion's serial when it awoke. */
  alive: Uint8Array;
  serial: Int32Array;
  /** Faith (no cap), pulls so far (the price of the next), charges per ability: god * POOL + ability. */
  faith: Float64Array;
  pulls: Int32Array;
  charges: Int32Array;
  /** Year it awoke, casts so far. */
  born: Int32Array;
  casts: Int32Array;
  /** Years in a row religion r had >= RIVALS.awakeBelievers believers without a god (the awakening counter). */
  streak: Uint8Array;
  /** Prophet's Light of rival god r on people c: faith a year (people * 16 + religion), from the god layer (gacha.ts recomputeGod). */
  light: Float32Array;
};

export function createGods(world: World): Gods {
  return {
    rng: createRng(deriveSeed(world.seed, 'gods')),
    alive: new Uint8Array(SLOTS_N),
    serial: new Int32Array(SLOTS_N),
    faith: new Float64Array(SLOTS_N),
    pulls: new Int32Array(SLOTS_N),
    charges: new Int32Array(SLOTS_N * POOL),
    born: new Int32Array(SLOTS_N),
    casts: new Int32Array(SLOTS_N),
    streak: new Uint8Array(SLOTS_N),
    light: new Float32Array(CIVS * SLOTS_N),
  };
}

/**
 * Whether religion `r` has a god (Requirement Religion 9, 12.4): the player's (religion 0) or a rival. Only then are
 * its chronicle entries (founding, schism, a daughter's fade or win, merge, death, a ruler adopting it) important.
 */
export function hasGod(sim: Simulation, r: number): boolean {
  return r === 0 || (r > 0 && r < SLOTS_N && sim.gods.alive[r] === 1);
}

const year = (sim: Simulation) => Math.floor(sim.tick / 52);

/**
 * The rival god of religion `r` dies at once (12.1: its religion died, or merged into another: `merged`; `cell`: the
 * entry's hex when the caller took it before the believers went): its Faith
 * and charges are lost, its Prophet's Light ends, the place among RIVALS.maxRivals is free. An important entry.
 */
export function godDies(sim: Simulation, r: number, merged: boolean, cell = -2): void {
  const g = sim.gods;
  if (r <= 0 || r >= SLOTS_N || !g.alive[r]) return;
  g.alive[r] = 0;
  g.faith[r] = 0;
  g.pulls[r] = 0;
  g.charges.fill(0, r * POOL, (r + 1) * POOL);
  g.streak[r] = 0;
  const p = probe.on;
  if (p !== null) {
    p.godLife.push(year(sim) - g.born[r]);
    p.castsPerGod.push(g.casts[r]);
    if (merged) p.deathMerged++;
    else p.deathReligion++;
  }
  endGodEffects(sim, r);
  const st = sim.religion;
  record(sim, `The god of the ${st.name[r]} has died.`, cell !== -2 ? cell : faithCell(sim, r, st.founderCiv[r]), true);
}

/** Faith per tick: every rival god gathers from the believers of its religion (the last yearly count). */
export function advanceRivals(sim: Simulation): void {
  const g = sim.gods;
  const total = sim.religion.total;
  const p = probe.on;
  for (let r = 1; r < SLOTS_N; r++) {
    if (!g.alive[r]) continue;
    const add = GACHA.faithPerBeliever * total[r];
    g.faith[r] += add;
    if (p !== null) p.faithGathered += add;
  }
}

function livingGods(g: Gods): number {
  let n = 0;
  for (let r = 1; r < SLOTS_N; r++) n += g.alive[r];
  return n;
}

/** Yearly (simulation.ts, the start of the tick after the religion year): awakening, pulls, one cast per god. */
export function rivalYear(sim: Simulation): void {
  const p = probe.on;
  const t0 = p !== null && p.clock !== null ? p.clock() : 0;
  const g = sim.gods;
  const st = sim.religion;
  const y = year(sim);
  // Awakening counters of the religions without a god; the largest qualifying first (a tie: the older).
  for (let r = 1; r < SLOTS_N; r++) {
    if (!st.alive[r] || g.alive[r]) {
      g.streak[r] = 0;
      continue;
    }
    if (st.total[r] >= RIVALS.awakeBelievers) g.streak[r] = Math.min(255, g.streak[r] + 1);
    else g.streak[r] = 0;
  }
  while (livingGods(g) < RIVALS.maxRivals) {
    let best = -1;
    for (let r = 1; r < SLOTS_N; r++) {
      if (!st.alive[r] || g.alive[r] || g.streak[r] < RIVALS.awakeYears) continue;
      if (best < 0 || st.total[r] > st.total[best] || (st.total[r] === st.total[best] && st.founded[r] < st.founded[best])) best = r;
    }
    if (best < 0) break;
    awaken(sim, best);
  }
  if (p !== null) {
    const n = livingGods(g);
    p.godCount[Math.min(3, n)]++;
    if (n > 0) p.yearsWithGods++;
  }
  for (let r = 1; r < SLOTS_N; r++) if (g.alive[r]) godYear(sim, r);
  if (p !== null && p.clock !== null) p.msYear += p.clock() - t0;
}

/** Religion `r` awakens a rival god (also used by tests and the benchmark setups). */
export function awaken(sim: Simulation, r: number): void {
  const g = sim.gods;
  const st = sim.religion;
  g.alive[r] = 1;
  g.serial[r] = st.serial[r];
  g.born[r] = year(sim);
  g.faith[r] = 0;
  g.pulls[r] = 0;
  g.casts[r] = 0;
  g.streak[r] = 0;
  g.charges.fill(0, r * POOL, (r + 1) * POOL);
  const p = probe.on;
  if (p !== null) {
    p.awakened++;
    if (p.firstAwake === 0) p.firstAwake = year(sim);
  }
  record(sim, `A rival god awoke in the ${st.name[r]}.`, faithCell(sim, r, st.founderCiv[r]), true);
}

/** One rival god's year: the pulls it can afford, then at most RIVALS.castsPerYear casts. */
function godYear(sim: Simulation, r: number): void {
  const g = sim.gods;
  const p = probe.on;
  let guard = 0;
  while (guard++ < 50 && g.faith[r] >= pullPrice(g.pulls[r] + 1)) {
    g.faith[r] -= pullPrice(g.pulls[r] + 1);
    g.pulls[r]++;
    if (p !== null) p.pulls++;
    for (let i = 0; i < GACHA.perPull; i++) g.charges[r * POOL + drawAbility(g.rng)]++;
  }
  for (let n = 0; n < RIVALS.castsPerYear; n++) if (!castOnce(sim, r)) break;
}

// ---------------------------------------------------------------------------
// Choice of ability and target (12.3)

/**
 * Weights of a preferred ability per theme (12.3: x2..x4 at level 2; the deviation scales with the level like a
 * trait's, 4.1); every other ability weighs 1, the weights of several traits multiply. Themes (religion.ts THEMES):
 * War, Fertility, Order, Mission, Openness, Asceticism, Ancestors, Sea & Wandering, Lore, Guilds & Craft.
 */
export const GOD_WEIGHTS: readonly (readonly (readonly [ability: number, weight: number])[])[] = [
  // Numbers are ability ids (gacha.ts Ab; a literal table, so this module needs gacha.ts only at run time).
  /* War: Wild Fire, Restless Spirits, Mark of Weakness, Doubt, Gift of Trait */ [[7, 3], [12, 3], [18, 3], [15, 2], [17, 2]],
  /* Fertility: Fertile Blessing, Fruitful Waters, Lean Years, Exhausted Soil */ [[0, 3], [9, 3], [10, 2], [1, 2]],
  /* Order: Grateful Hearts, Honed Mind, Young Heir, Wide Foundations */ [[11, 3], [23, 2], [22, 2], [2, 2]],
  /* Mission: Prophet's Light, Doubt, Spark of a New Faith, Blessed Doctrine, Sunder the Faith */ [[14, 3], [15, 2], [28, 3], [25, 2], [27, 3]],
  /* Openness: Golden Harvest, Wanderlust, Covenant of One */ [[16, 3], [13, 3], [29, 3]],
  /* Asceticism: Prophet's Light, Lost Doctrine */ [[14, 3], [26, 3]],
  /* Ancestors: Long Life, Dynasty's Heir, Brittle Crown */ [[19, 3], [24, 3], [20, 3]],
  /* Sea & Wandering: Great River, Wanderlust, Biome Shift, Rich Vein */ [[6, 3], [13, 2], [8, 3], [5, 2]],
  /* Lore: Prophet's Light, Honed Mind */ [[14, 3], [23, 2]],
  /* Guilds & Craft: Golden Harvest, Rich Vein */ [[16, 3], [5, 3]],
];

/** Where an ability goes (12.3): the god's own or its enemies' settled hexes, land, peoples, leaders, religions. */
export const Dom = { OwnSettled: 0, EnemySettled: 1, OwnLand: 2, EnemyLand: 3, OwnPeople: 4, EnemyPeople: 5, OwnLeader: 6, EnemyLeader: 7, OwnReligion: 8, OtherReligion: 9, Covenant: 10 } as const;
/** The domain of each ability (index Ab). */
export const DOMAIN: readonly number[] = [
  Dom.OwnSettled, Dom.EnemySettled, Dom.OwnSettled, Dom.EnemySettled, Dom.EnemySettled, Dom.OwnLand, Dom.OwnLand, Dom.EnemyLand, Dom.OwnSettled,
  Dom.OwnPeople, Dom.EnemyPeople, Dom.OwnPeople, Dom.EnemyPeople, Dom.OwnPeople, Dom.OwnPeople, Dom.EnemyPeople, Dom.OwnPeople,
  Dom.OwnLeader, Dom.EnemyLeader, Dom.OwnLeader, Dom.EnemyLeader, Dom.EnemyLeader, Dom.OwnLeader, Dom.OwnLeader, Dom.OwnLeader,
  Dom.OwnReligion, Dom.OtherReligion, Dom.EnemySettled, Dom.EnemyPeople, Dom.Covenant, Dom.OwnPeople,
];
const harmful = (a: number): boolean => {
  const d = DOMAIN[a];
  return d === Dom.EnemySettled || d === Dom.EnemyLand || d === Dom.EnemyPeople || d === Dom.EnemyLeader || d === Dom.OtherReligion;
};

// Scratch (fixed sizes; the hex lists grow once to the world's size).
const ownList = new Int32Array(CIVS);
const enemyList = new Int32Array(CIVS);
const ownMark = new Uint8Array(CIVS);
const enemyMark = new Uint8Array(CIVS);
let ownN = 0;
let enemyN = 0;
const lowId = new Int32Array(3);
const lowScore = new Float64Array(3);
const weights = new Float64Array(POOL);
const religionList = new Int32Array(SLOTS_N);
let hexLists: Int32Array[] = [];
const hexN = new Int32Array(4);
let hexesReady = false;
/** The target found by findTarget and its option. */
let outTarget = 0;
let outOption = 0;

/** The god's own peoples (share >= RIVALS.ownShare) and its enemies: at war with an own people, else the 3 with the lowest Faith trust. */
function peoplesOf(sim: Simulation, r: number): void {
  const st = sim.religion;
  const w = sim.war;
  const dip = sim.diplomacy;
  ownN = 0;
  enemyN = 0;
  ownMark.fill(0);
  enemyMark.fill(0);
  const top = Math.min(CIVS, sim.civSlots);
  for (let c = 1; c < top; c++) if (sim.civs[c] && st.share[c * MAXR + r] >= RIVALS.ownShare) {
    ownList[ownN++] = c;
    ownMark[c] = 1;
  }
  if (ownN === 0) return;
  for (let e = 1; e < top; e++) {
    if (ownMark[e] || !sim.civs[e]) continue;
    for (let i = 0; i < ownN; i++) {
      const o = ownList[i];
      if (w.foe[o * PAIRS + e] > 0 || w.foe[e * PAIRS + o] > 0) {
        enemyList[enemyN++] = e;
        enemyMark[e] = 1;
        break;
      }
    }
  }
  if (enemyN > 0) return;
  // The three known peoples with the lowest Faith trust towards the god's own (a tie: the lower id).
  let lowN = 0;
  for (let e = 1; e < top; e++) {
    if (ownMark[e] || !sim.civs[e]) continue;
    let m = Infinity;
    let known = false;
    for (let i = 0; i < ownN; i++) {
      const o = ownList[i];
      if (!dip.known[o * PAIRS + e]) continue;
      known = true;
      m = Math.min(m, st.trust[o * PAIRS + e]);
    }
    if (!known) continue;
    let at = lowN;
    while (at > 0 && lowScore[at - 1] > m) at--;
    if (at >= 3) continue;
    for (let k = Math.min(lowN, 2); k > at; k--) {
      lowId[k] = lowId[k - 1];
      lowScore[k] = lowScore[k - 1];
    }
    lowId[at] = e;
    lowScore[at] = m;
    if (lowN < 3) lowN++;
  }
  for (let i = 0; i < lowN; i++) {
    enemyList[enemyN++] = lowId[i];
    enemyMark[lowId[i]] = 1;
  }
}

/** The settled and all hexes of the god's own and its enemies' peoples (built once per cast, only for land abilities). */
function hexesOf(sim: Simulation): void {
  const w = sim.world;
  if (hexLists.length === 0 || hexLists[0].length < w.cellCount) hexLists = [0, 1, 2, 3].map(() => new Int32Array(w.cellCount));
  hexN.fill(0);
  for (let c = 0; c < w.cellCount; c++) {
    const o = w.owner[c];
    if (o <= 0) continue;
    const own = ownMark[o] === 1;
    if (!own && enemyMark[o] !== 1) continue;
    const land = own ? Dom.OwnLand : Dom.EnemyLand;
    hexLists[land][hexN[land]++] = c;
    if (sim.cellPop[c] > 0) {
      const settled = own ? Dom.OwnSettled : Dom.EnemySettled;
      hexLists[settled][hexN[settled]++] = c;
    }
  }
  hexesReady = true;
}

/** A random valid target of `ability` for god `r` (outTarget, outOption); false if none. */
function findTarget(sim: Simulation, r: number, ability: number): boolean {
  const st = sim.religion;
  const rng = sim.gods.rng;
  const dom = DOMAIN[ability];
  const option = ability === Ab.BiomeShift ? (rng() < 0.5 ? 0 : 1) : 0;
  outOption = option;
  if (dom <= Dom.EnemyLand) {
    if (!hexesReady) hexesOf(sim);
    const list = hexLists[dom];
    const n = hexN[dom];
    for (let t = 0; t < 12 && n > 0; t++) {
      const c = list[Math.floor(rng() * n)];
      if (ability === Ab.SunderTheFaith && religionAt(sim, c) === r) continue;
      if (canCast(sim, ability, c, option)) {
        outTarget = c;
        return true;
      }
    }
    return false;
  }
  if (dom === Dom.OwnPeople || dom === Dom.EnemyPeople || dom === Dom.OwnLeader || dom === Dom.EnemyLeader) {
    const own = dom === Dom.OwnPeople || dom === Dom.OwnLeader;
    const list = own ? ownList : enemyList;
    const n = own ? ownN : enemyN;
    if (n === 0) return false;
    const start = Math.floor(rng() * n);
    for (let i = 0; i < n; i++) {
      const c = list[(start + i) % n];
      if (canCast(sim, ability, c, option)) {
        outTarget = c;
        return true;
      }
    }
    return false;
  }
  if (dom === Dom.OwnReligion) {
    if (!canCast(sim, ability, r)) return false;
    outTarget = r;
    return true;
  }
  // Another religion: Lost Doctrine on one of the enemies' faiths (> 10 % in an enemy people); Covenant of One with a
  // smaller religion (not the player's) that shares an own people (>= 25 %), so the god's religion stays the larger.
  let n = 0;
  for (let q = 0; q < MAXR; q++) {
    if (q === r || !st.alive[q]) continue;
    let ok = false;
    if (dom === Dom.Covenant) {
      if (st.total[q] >= st.total[r] || q === 0) continue;
      for (let i = 0; i < ownN && !ok; i++) ok = st.share[ownList[i] * MAXR + q] >= 0.25;
    } else for (let i = 0; i < enemyN && !ok; i++) ok = st.share[enemyList[i] * MAXR + q] > 0.1;
    if (ok) religionList[n++] = q;
  }
  if (n === 0) return false;
  const q = religionList[Math.floor(rng() * n)];
  if (dom === Dom.Covenant) {
    if (!canCast(sim, ability, r, q)) return false;
    outTarget = r;
    outOption = q;
    return true;
  }
  if (!canCast(sim, ability, q)) return false;
  outTarget = q;
  return true;
}

/** The weight of `ability` for god `r`: the product over its religion's traits (the deviation scaled by the level). */
function abilityWeight(sim: Simulation, r: number, ability: number): number {
  const st = sim.religion;
  let wt = 1;
  for (let k = 0; k < SLOTS; k++) {
    const t = st.traitId[r * SLOTS + k];
    if (t === 0) continue;
    const list = GOD_WEIGHTS[TRAITS[t].theme];
    for (let i = 0; i < list.length; i++) if (list[i][0] === ability) wt *= 1 + (list[i][1] - 1) * lf(st.traitLvl[r * SLOTS + k]);
  }
  return wt;
}

/** One cast of god `r`; false if it has no charge or found no target (it keeps its charges). Casts are silent (12.4). */
function castOnce(sim: Simulation, r: number): boolean {
  const g = sim.gods;
  const p = probe.on;
  let any = false;
  for (let a = 0; a < POOL; a++) {
    const have = g.charges[r * POOL + a] > 0;
    weights[a] = have ? abilityWeight(sim, r, a) : 0;
    if (have) any = true;
  }
  if (!any) return false;
  peoplesOf(sim, r);
  hexesReady = false;
  if (p !== null) {
    p.castYears++;
    if (ownN === 0) p.noOwn++;
    else if (enemyN === 0) p.noEnemy++;
  }
  for (let tries = 0; tries < POOL; tries++) {
    let sum = 0;
    for (let a = 0; a < POOL; a++) sum += weights[a];
    if (sum <= 0) break;
    let pick = g.rng() * sum;
    let ability = -1;
    for (let a = 0; a < POOL; a++) {
      if (weights[a] <= 0) continue;
      pick -= weights[a];
      if (pick <= 0) {
        ability = a;
        break;
      }
    }
    if (ability < 0) break;
    if (!findTarget(sim, r, ability)) {
      weights[ability] = 0;
      continue;
    }
    const target = outTarget;
    const option = outOption;
    if (p !== null && harmful(ability)) probeHit(sim, p, ability, target);
    if (!castAs(sim, r, ability, target, option)) {
      weights[ability] = 0;
      continue;
    }
    g.charges[r * POOL + ability]--;
    g.casts[r]++;
    if (p !== null) p.casts[ability]++;
    return true;
  }
  if (p !== null) p.noTarget++;
  return false;
}

/** Tools: whom a harmful cast hits (the player's people or faith, or another), measured before the cast changes it. */
function probeHit(sim: Simulation, p: NonNullable<typeof probe.on>, ability: number, target: number): void {
  const a = ABILITIES[ability];
  let hit: number;
  if (a.target === TargetKind.Religion) hit = target === 0 ? 0 : -1;
  else if (ability === Ab.SunderTheFaith) hit = religionAt(sim, target) === 0 ? 0 : sim.world.owner[target];
  else if (a.target === TargetKind.Hex) hit = sim.world.owner[target];
  else hit = target;
  if (hit === 0 || (hit > 0 && sim.religion.share[hit * MAXR] >= RIVALS.ownShare)) {
    p.hitsPlayer[ability]++;
    p.hitsPlayerPeople++;
    p.hitLog.push(year(sim) * 100 + ability);
  } else p.hitsOther++;
}

/** A rival god per religion for the app (Faiths panel "Rival god"; Requirement 12.4: no Faith or charges shown). */
export function rivalGod(sim: Simulation, r: number): boolean {
  return r > 0 && r < SLOTS_N && sim.gods.alive[r] === 1;
}

/** Checks of the fixed sizes (tests). */
export const GOD_SIZES = { slots: SLOTS_N, pool: POOL, civs: CIVS };
