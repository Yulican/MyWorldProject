import { createRng, deriveSeed, type Rng } from '../rng';
import type { Simulation } from './simulation';

// Shrines and temples and the trait Idol Breakers (Requirement Religion 18): numbers and state. A leaf module (no
// imports from the simulation): religion.ts (yearly step, effects), worship.ts (the settlement AI's planWorship) and
// the tools read it. The numbers are starting values to be tuned in tools/religionStats.ts (`holy.key=value`).

export const HOLY = {
  /** 1 = shrines and temples are part of the game (the settlement AI builds them, they act on the faith); 0 = the game as before (bit-identical). */
  on: 0,
  /** 1 = trait 39 Idol Breakers is in the pool (needs `on`); 0 = pool of 38 as before. */
  idol: 0,
  /** 1 = every finished building is a "new building" event (K.Built) that feeds Sacred Tithe and Artisans' Patron (18.3); 0 = no such events (those two traits as before). */
  builtEvents: 1,
  /** Finished buildings of a people in a year that make one K.Built event (every finished building = 1). */
  builtPer: 5,
  /** Shrine: inhabitants of the settlement; majority share of the hex (a building needs it, 18.1). */
  shrineMinPop: 40,
  buildShare: 0.5,
  /** Settlements without strong pressure of other faiths (18.1 "starker Druck zuerst") wait until they have this many inhabitants. */
  calmPop: 40,
  /** Pressure of the other religions on a hex (sum of their `press`) from which it counts as pressed. */
  pressureShare: 0.2,
  /** Free slots a shrine leaves (so a settlement keeps room for growth): it is built only with more than this many free. */
  keepFree: 1,
  /** The same for a settlement of templeMinPop or more (the big ones that could become a temple): 1 = as keepFree, 0 = may take the last slot. */
  keepFreeBig: 0,
  /** A new shrine needs wood and stone in stock of this many times its cost (1 = just the cost): leaves a reserve for growth buildings. */
  surplus: 2,
  /** Temple: inhabitants; one per `templeEvery` settlements of the people (the capital's does not count). */
  templeMinPop: 100,
  templeEvery: 3,
  /** The hex is "attended" from this majority share, and stops below attendEnd (hysteresis). */
  attendStart: 0.55,
  attendEnd: 0.45,
  /** Effects: hold (resistance to conversion), pull (pressure on the hex; temple also on the 6 neighbours), forgetting x templeFade (temple), Creed. */
  holdShrine: 1.15,
  holdTemple: 1.3,
  pullShrine: 1.1,
  pullTemple: 1.25,
  templeFade: 0.5,
  creedShrine: 0.5,
  creedTemple: 1,
  /** Temple Splendor: temple cost factor at level 1, 2, 3. */
  splendor1: 0.925,
  splendor2: 0.85,
  splendor3: 0.7,
  /** Sacred Tithe: income lever per temple (0.01 = 0.5 points), at most `titheMax`. */
  tithe: 0.01,
  titheMax: 0.04,
  /** Idol Breakers: people's share of followers from which it acts; yearly chance per foreign building at level 1, 2, 3; temples x idolTemple; x idolConquest in the year of a conquest. */
  idolShare: 0.5,
  idol1: 0.2,
  idol2: 0.4,
  idol3: 0.6,
  idolTemple: 0.5,
  idolConquest: 3,
  /** 1 = a building smashed by Idol Breakers disappears (the slot is free again, no ruin); 0 = it becomes a ruin. */
  idolNoRuin: 1,
  /** Idol Breakers grow-in: weight of the trait in a random draw (1 = like any other trait) and extra event kinds (bit mask of K) that feed it besides Foreign and WarWon. */
  idolWeight: 4,
  idolSrcMask: 1,
};

export type HolyStats = {
  /** Shrines and temples begun / finished, temples begun, repairs begun. */
  shrinesBegun: number;
  shrinesBuilt: number;
  upgradesBegun: number;
  templesBuilt: number;
  repairs: number;
  /** Ruins from unpaid upkeep, destroyed by Idol Breakers (shrines, temples). */
  ruinsUpkeep: number;
  ruinsIdolShrine: number;
  ruinsIdolTemple: number;
  /** Upgrades lost with their shrine. */
  upgradesLost: number;
  /** Quarter-hex checks where a temple was possible but the cap bound. */
  capBound: number;
  /** Attendance changes (attended -> unattended). */
  lostAttendance: number;
  /** Time in planWorship (ms, when the probe's clock runs) and calls. */
  msPlan: number;
  planCalls: number;
  msYear: number;
};

export type HolyState = {
  rng: Rng;
  /** Per hex: the building's slot (offset within the settlement slots) + 1, 0 = none; 1 if its ruin came from Idol Breakers. */
  slot: Uint8Array;
  idolRuin: Uint8Array;
  /** Per hex: the religion the building serves (255 = unattended / none), with hysteresis. */
  att: Uint8Array;
  /** Per hex: years of temple work left on the shrine's upgrade (0 none). */
  up: Float32Array;
  /** Per hex: effect factors of the attended building on hold / forgetting / pull (1 = none) and the religion pull acts for (255 none). */
  holdF: Float32Array;
  fadeF: Float32Array;
  pullF: Float32Array;
  pullR: Uint8Array;
  /** Per people: Creed from its attended buildings, temples counted against the cap, settlements, Idol Breakers followers' share and religion. */
  creedAdd: Float32Array;
  /** Per people: buildings finished this year (for K.Built). */
  builtYear: Int32Array;
  temples: Int16Array;
  settlements: Int16Array;
  ibShare: Float32Array;
  ibRel: Int8Array;
  /** Per religion: buildings it lost to Idol Breakers since the last event count (feeds Pressure). */
  hit: Int16Array;
  stats: HolyStats;
};

export function createHoly(cells: number, civs: number, religions: number, seed: number): HolyState {
  return {
    rng: createRng(deriveSeed(seed, 'holy')),
    slot: new Uint8Array(cells),
    idolRuin: new Uint8Array(cells),
    att: new Uint8Array(cells).fill(255),
    up: new Float32Array(cells),
    holdF: new Float32Array(cells).fill(1),
    fadeF: new Float32Array(cells).fill(1),
    pullF: new Float32Array(cells).fill(1),
    pullR: new Uint8Array(cells).fill(255),
    creedAdd: new Float32Array(civs),
    builtYear: new Int32Array(civs),
    temples: new Int16Array(civs),
    settlements: new Int16Array(civs),
    ibShare: new Float32Array(civs),
    ibRel: new Int8Array(civs).fill(-1),
    hit: new Int16Array(religions),
    stats: {
      shrinesBegun: 0, shrinesBuilt: 0, upgradesBegun: 0, templesBuilt: 0, repairs: 0, ruinsUpkeep: 0, ruinsIdolShrine: 0, ruinsIdolTemple: 0,
      upgradesLost: 0, capBound: 0, lostAttendance: 0, msPlan: 0, planCalls: 0, msYear: 0,
    },
  };
}

/**
 * The economy's calls into worship.ts (planWorship and friends), set by worship.ts when it loads (simulation.ts imports
 * it): economy.ts cannot import worship.ts without an import cycle (worship -> religion -> simulation -> economy).
 * Only called with HOLY.on = 1.
 */
export const WORSHIP = {
  plan: (_sim: Simulation, _cell: number, _yearEnd: boolean): boolean => false,
  work: (_sim: Simulation, _cell: number): void => {},
  built: (_sim: Simulation, _cell: number, _slot: number): void => {},
  ruin: (_sim: Simulation, _slot: number): void => {},
};
