import { PAIRS } from './diplomacy';
import { ABILITIES, Ab, GACHA, TargetKind, canCast, castAs, drawAbility, pullPrice, religionAt } from './gacha';
import { LEADER_CIVS } from './leaders';
import { MAXR, SLOTS, TRAITS, lf } from './religion';
import { record, type Simulation } from './simulation';
import { ABILITIES_N as ABILITY_COUNT, GODS_N, STEP2, nowMs, proto } from './step2';

// Rival gods (religion step 2, Requirement Religion 12) PROTOTYPE, switched on with STEP2.c. A religion without a god
// that has had at least STEP2.awakeBelievers believers for STEP2.awakeYears years in a row awakens one (the largest
// first, a tie: the older) while fewer than STEP2.maxRivals live. A rival gathers Faith like the player (0.001 per
// believer and tick), pulls at the same price from the same pool (own counter `pulls`, from 0), casts at most
// STEP2.castsPerYear charges a year (yearly, at the start of the tick after the religion year) and chooses the
// ability by the traits of its religion (GOD_WEIGHTS) and the target by 12.3. Random numbers: "gods".
// Death: the religion died (cause 2) or merged into a larger one (cause 1, religion.ts sets `cause`).
// The player's god does not cast in the simulation tools.

/** Weights of a preferred ability per theme (Requirement 12.3: x2..x4 at level 2); everything else weighs 1. Themes: War, Fertility, Order, Mission, Openness, Asceticism, Ancestors, Sea, Lore, Guilds. */
export const GOD_WEIGHTS: readonly (readonly (readonly [number, number])[])[] = [
  [[7, 3], [12, 3], [18, 3], [15, 2], [17, 2]],
  [[0, 3], [9, 3], [10, 2], [1, 2]],
  [[11, 3], [23, 2], [22, 2], [2, 2]],
  [[14, 3], [15, 2], [28, 3], [25, 2], [27, 3]],
  [[16, 3], [13, 3], [29, 3]],
  [[14, 3], [26, 3]],
  [[19, 3], [24, 3], [20, 3]],
  [[6, 3], [13, 2], [8, 3], [5, 2]],
  [[14, 3], [23, 2]],
  [[16, 3], [5, 3]],
];

/** Where an ability goes (Requirement 12.3): the god's own or its enemies' peoples, hexes, leaders, religions. */
const Dom = { OwnSettled: 0, EnemySettled: 1, OwnLand: 2, EnemyLand: 3, OwnPeople: 4, EnemyPeople: 5, OwnLeader: 6, EnemyLeader: 7, OwnReligion: 8, OtherReligion: 9, Covenant: 10 } as const;
const DOMAIN: readonly number[] = [
  Dom.OwnSettled, Dom.EnemySettled, Dom.OwnSettled, Dom.EnemySettled, Dom.EnemySettled, Dom.OwnLand, Dom.OwnLand, Dom.EnemyLand, Dom.OwnSettled,
  Dom.OwnPeople, Dom.EnemyPeople, Dom.OwnPeople, Dom.EnemyPeople, Dom.OwnPeople, Dom.OwnPeople, Dom.EnemyPeople, Dom.OwnPeople,
  Dom.OwnLeader, Dom.EnemyLeader, Dom.OwnLeader, Dom.EnemyLeader, Dom.EnemyLeader, Dom.OwnLeader, Dom.OwnLeader, Dom.OwnLeader,
  Dom.OwnReligion, Dom.OtherReligion, Dom.EnemySettled, Dom.EnemyPeople, Dom.Covenant, Dom.OwnPeople,
];
const harmful = (a: number): boolean => {
  const d = DOMAIN[a];
  return d === Dom.EnemySettled || d === Dom.EnemyLand || d === Dom.EnemyPeople || d === Dom.EnemyLeader || d === Dom.OtherReligion;
};

const CIVS = LEADER_CIVS;
const ownList: number[] = [];
const enemyList: number[] = [];
const ownMark = new Uint8Array(CIVS);
const enemyMark = new Uint8Array(CIVS);
const weights = new Float64Array(ABILITY_COUNT);
const hexLists: number[][] = [[], [], [], []];
const religionList: number[] = [];

/** Faith per tick: every rival god gathers from the believers of its religion (the last count). */
export function advanceRivals(sim: Simulation): void {
  const P = proto(sim);
  const t0 = STEP2.timing ? nowMs() : 0;
  const total = sim.religion.total;
  for (let r = 1; r < GODS_N; r++) {
    if (!P.godAlive[r]) continue;
    const add = GACHA.faithPerBeliever * total[r];
    P.godFaith[r] += add;
    P.stats.faithGathered += add;
  }
  if (STEP2.timing) P.stats.msTick += nowMs() - t0;
}

function livingGods(P: ReturnType<typeof proto>): number {
  let n = 0;
  for (let r = 1; r < GODS_N; r++) n += P.godAlive[r];
  return n;
}

/** Yearly: gods die with their religion, new ones awaken, Faith turns into charges, one cast per god. */
export function rivalYear(sim: Simulation): void {
  const t0 = STEP2.timing ? nowMs() : 0;
  const P = proto(sim);
  const st = sim.religion;
  const y = Math.floor(sim.tick / 52);
  const ps = P.stats;
  // Deaths: the religion is gone or was replaced (a new religion in its slot).
  for (let r = 1; r < GODS_N; r++) {
    if (!P.godAlive[r] || (st.alive[r] && st.serial[r] === P.godSerial[r])) continue;
    P.godAlive[r] = 0;
    ps.godLife.push(y - P.godBorn[r]);
    if (P.cause[r] === 1) ps.deathMerged++;
    else ps.deathReligion++;
    ps.castsPerGod.push(P.godCasts[r]);
    P.godFaith[r] = 0;
    P.godPulls[r] = 0;
    P.godCharges.fill(0, r * ABILITY_COUNT, (r + 1) * ABILITY_COUNT);
    record(sim, `The god of the ${st.name[r]} has died.`, -1, true);
  }
  // Awakening: the streaks of religions without a god, the largest qualifying first.
  for (let r = 1; r < GODS_N; r++) {
    if (!st.alive[r] || P.godAlive[r]) {
      P.streak[r] = 0;
      continue;
    }
    if (st.total[r] >= STEP2.awakeBelievers) P.streak[r] = Math.min(255, P.streak[r] + 1);
    else P.streak[r] = 0;
  }
  while (livingGods(P) < STEP2.maxRivals) {
    let best = -1;
    for (let r = 1; r < GODS_N; r++) {
      if (!st.alive[r] || P.godAlive[r] || P.streak[r] < STEP2.awakeYears) continue;
      if (best < 0 || st.total[r] > st.total[best] || (st.total[r] === st.total[best] && st.founded[r] < st.founded[best])) best = r;
    }
    if (best < 0) break;
    P.godAlive[best] = 1;
    P.godSerial[best] = st.serial[best];
    P.godBorn[best] = y;
    P.godFaith[best] = 0;
    P.godPulls[best] = 0;
    P.godCasts[best] = 0;
    P.cause[best] = 0;
    P.streak[best] = 0;
    ps.awakened++;
    if (ps.firstAwake === 0) ps.firstAwake = y;
    record(sim, `A rival god awoke in the ${st.name[best]}.`, -1, true);
  }
  ps.godCount[Math.min(3, livingGods(P))]++;
  if (livingGods(P) > 0) ps.yearsWithGods++;
  for (let r = 1; r < GODS_N; r++) if (P.godAlive[r]) godYear(sim, r);
  if (STEP2.timing) ps.msYear += nowMs() - t0;
}

/** One rival god's year: pulls it can afford, then at most STEP2.castsPerYear casts. */
function godYear(sim: Simulation, r: number): void {
  const P = proto(sim);
  let guard = 0;
  while (guard++ < 50 && P.godFaith[r] >= pullPrice(P.godPulls[r] + 1)) {
    P.godFaith[r] -= pullPrice(P.godPulls[r] + 1);
    P.godPulls[r]++;
    P.stats.pulls++;
    for (let i = 0; i < GACHA.perPull; i++) P.godCharges[r * ABILITY_COUNT + drawAbility(P.rng)]++;
  }
  for (let n = 0; n < STEP2.castsPerYear; n++) if (!castOnce(sim, r)) break;
}

function peoplesOf(sim: Simulation, r: number): void {
  const st = sim.religion;
  const w = sim.war;
  const dip = sim.diplomacy;
  ownList.length = 0;
  enemyList.length = 0;
  ownMark.fill(0);
  enemyMark.fill(0);
  for (let c = 1; c < CIVS && c < sim.civSlots; c++) if (sim.civs[c] && st.share[c * MAXR + r] >= STEP2.ownShare) {
    ownList.push(c);
    ownMark[c] = 1;
  }
  if (ownList.length === 0) return;
  // Enemies: peoples at war with its own, else the three with the lowest Faith trust towards its own.
  for (let e = 1; e < CIVS && e < sim.civSlots; e++) {
    if (ownMark[e] || !sim.civs[e]) continue;
    for (const o of ownList) if (w.foe[o * PAIRS + e] > 0 || w.foe[e * PAIRS + o] > 0) {
      enemyList.push(e);
      enemyMark[e] = 1;
      break;
    }
  }
  if (enemyList.length > 0) return;
  const lowest: number[] = [];
  const score: number[] = [];
  for (let e = 1; e < CIVS && e < sim.civSlots; e++) {
    if (ownMark[e] || !sim.civs[e]) continue;
    let m = Infinity;
    let known = false;
    for (const o of ownList) if (dip.known[o * PAIRS + e]) {
      known = true;
      m = Math.min(m, st.trust[o * PAIRS + e]);
    }
    if (!known) continue;
    let at = lowest.length;
    while (at > 0 && score[at - 1] > m) at--;
    lowest.splice(at, 0, e);
    score.splice(at, 0, m);
  }
  for (let i = 0; i < Math.min(3, lowest.length); i++) {
    enemyList.push(lowest[i]);
    enemyMark[lowest[i]] = 1;
  }
}

function hexesOf(sim: Simulation): void {
  const w = sim.world;
  for (const l of hexLists) l.length = 0;
  for (let c = 0; c < w.cellCount; c++) {
    const o = w.owner[c];
    if (o <= 0) continue;
    const own = ownMark[o] === 1;
    if (!own && enemyMark[o] !== 1) continue;
    if (own) hexLists[2].push(c);
    else hexLists[3].push(c);
    if (sim.cellPop[c] > 0) (own ? hexLists[0] : hexLists[1]).push(c);
  }
}

/** A random valid target of `ability` for religion/god `r`; sets `out[0]`, `out[1]` (the option). False if none. */
const out = [0, 0];
function findTarget(sim: Simulation, r: number, ability: number): boolean {
  const P = proto(sim);
  const st = sim.religion;
  const rng = P.rng;
  const dom = DOMAIN[ability];
  const option = ability === Ab.BiomeShift ? (rng() < 0.5 ? 0 : 1) : 0;
  out[1] = option;
  if (dom <= Dom.EnemyLand) {
    const list = hexLists[dom];
    for (let t = 0; t < 12 && list.length > 0; t++) {
      const c = list[Math.floor(rng() * list.length)];
      if (ability === Ab.SunderTheFaith && religionAt(sim, c) === r) continue;
      if (canCast(sim, ability, c, option)) {
        out[0] = c;
        return true;
      }
    }
    return false;
  }
  if (dom === Dom.OwnPeople || dom === Dom.EnemyPeople || dom === Dom.OwnLeader || dom === Dom.EnemyLeader) {
    const list = dom === Dom.OwnPeople || dom === Dom.OwnLeader ? ownList : enemyList;
    if (list.length === 0) return false;
    const start = Math.floor(rng() * list.length);
    for (let i = 0; i < list.length; i++) {
      const c = list[(start + i) % list.length];
      if (canCast(sim, ability, c, option)) {
        out[0] = c;
        return true;
      }
    }
    return false;
  }
  if (dom === Dom.OwnReligion) {
    if (!canCast(sim, ability, r)) return false;
    out[0] = r;
    return true;
  }
  if (dom === Dom.OtherReligion || dom === Dom.Covenant) {
    religionList.length = 0;
    for (let q = 0; q < MAXR; q++) {
      if (q === r || !st.alive[q]) continue;
      if (dom === Dom.Covenant) {
        // Merge only with a smaller religion that shares a people with it (so the god's religion stays the larger).
        if (st.total[q] >= st.total[r] || q === 0) continue;
        let shares = false;
        for (const c of ownList) if (st.share[c * MAXR + q] >= 0.25) shares = true;
        if (!shares) continue;
      } else {
        let inEnemy = false;
        for (const e of enemyList) if (st.share[e * MAXR + q] > 0.1) inEnemy = true;
        if (!inEnemy) continue;
      }
      religionList.push(q);
    }
    if (religionList.length === 0) return false;
    const q = religionList[Math.floor(rng() * religionList.length)];
    if (dom === Dom.Covenant) {
      if (!canCast(sim, ability, r, q)) return false;
      out[0] = r;
      out[1] = q;
      return true;
    }
    if (!canCast(sim, ability, q)) return false;
    out[0] = q;
    return true;
  }
  return false;
}

/** The weight of `ability` for religion `r`: the product over its traits (the deviation scaled by the level). */
function abilityWeight(sim: Simulation, r: number, ability: number): number {
  const st = sim.religion;
  let wt = 1;
  for (let k = 0; k < SLOTS; k++) {
    const t = st.traitId[r * SLOTS + k];
    if (t === 0) continue;
    const list = GOD_WEIGHTS[TRAITS[t].theme];
    for (let i = 0; i < list.length; i++) if (list[i][0] === ability) wt *= 1 + (list[i][1] - 1) * STEP2.weightScale * lf(st.traitLvl[r * SLOTS + k]);
  }
  return wt;
}

/** One cast of god `r`; false if it has no charge or found no target (it keeps the charge). */
function castOnce(sim: Simulation, r: number): boolean {
  const P = proto(sim);
  const ps = P.stats;
  let any = false;
  for (let a = 0; a < ABILITY_COUNT; a++) {
    const have = P.godCharges[r * ABILITY_COUNT + a] > 0;
    weights[a] = have ? abilityWeight(sim, r, a) : 0;
    if (have) any = true;
  }
  if (!any) return false;
  peoplesOf(sim, r);
  hexesOf(sim);
  ps.castYears++;
  if (ownList.length === 0) ps.noOwn++;
  else if (enemyList.length === 0) ps.noEnemy++;
  for (let tries = 0; tries < ABILITY_COUNT; tries++) {
    let sum = 0;
    for (let a = 0; a < ABILITY_COUNT; a++) sum += weights[a];
    if (sum <= 0) break;
    let pick = P.rng() * sum;
    let ability = -1;
    for (let a = 0; a < ABILITY_COUNT; a++) {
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
    const target = out[0];
    const option = out[1];
    if (!castAs(sim, r, ability, target, option)) {
      weights[ability] = 0;
      continue;
    }
    P.godCharges[r * ABILITY_COUNT + ability]--;
    P.godCasts[r]++;
    ps.casts[ability]++;
    if (harmful(ability)) {
      // Whose people did it hit? A people of the player (religion 0 with >= 40 %), or of anyone else.
      const hit = ownerOf(sim, ability, target);
      if (hit === 0 || (hit > 0 && sim.religion.share[hit * MAXR] >= STEP2.ownShare)) {
        ps.hitsPlayer[ability]++;
        ps.hitsPlayerPeople++;
        ps.hitLog.push(Math.floor(sim.tick / 52) * 100 + ability);
      } else ps.hitsOther++;
    }
    return true;
  }
  ps.noTarget++;
  return false;
}

/** The people an ability cast on `target` hit (0 = the player's religion itself, -1 none). */
function ownerOf(sim: Simulation, ability: number, target: number): number {
  const a = ABILITIES[ability];
  if (a.target === TargetKind.Religion) return target === 0 ? 0 : -1;
  if (ability === Ab.SunderTheFaith) return religionAt(sim, target) === 0 ? 0 : sim.world.owner[target];
  if (a.target === TargetKind.Hex) return sim.world.owner[target];
  return target;
}
