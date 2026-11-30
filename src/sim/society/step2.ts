import { createRng, deriveSeed, type Rng } from '../rng';
import type { Simulation } from './simulation';

// Religion step 2 PROTOTYPE (Requirement Religion 4.1-4.3, 12; Requirement Gacha 7.1a), behind switches. With all
// switches 0 the game is the step-1 game, bit for bit. The switches and the numbers are STEP2 (tools/religionStats.ts
// sets them: "name:step2.a=1,step2.b=1,step2.c=1"):
//   a = trait pool 38 + 21 exclusion pairs + natural slots 2 (+1 per 20 years, at most slotsMax / slotsMax0) + the
//       8 new levers (traits 25-38); b = abilities stack (factor stackFactor); c = rival gods (gods.ts).
// The prototype's own state lives here, not in the save game (a WeakMap per simulation: not saved, created on
// demand), so the saved layout (saveSchema.txt) is unchanged. The real implementation moves it into the state.

export const STEP2 = {
  a: 0,
  b: 0,
  c: 0,
  /** A: natural trait slots at most (the player's religion 0 up to slotsMax0). */
  slotsMax: 7,
  slotsMax0: 9,
  /** B: f(k) = 1 + stackLog * log2(k). */
  stackLog: 0.5,
  /** C: believers a religion needs for awakeYears years in a row, living rival gods at most, casts per god and year. */
  awakeBelievers: 150,
  awakeYears: 15,
  maxRivals: 3,
  castsPerYear: 1,
  /** C: share of a people a religion needs for the people to count as its own. */
  ownShare: 0.4,
  /** C: strength of a preferred ability in GOD_WEIGHTS at level 2 (the table's x2..x4 are scaled with this: 1 = as written). */
  weightScale: 1,
  /** Against fragmentation (T1: truce years between a new people and its mother from the rebel war's start; T2: years without a new countdown in both; T3: no independence/autonomy bloc while this many peoples live). 0 = off. */
  t1: 0,
  t2: 0,
  cap: 0,
  /** Measure the cost of the parts in milliseconds (performance.now). */
  timing: 0,
};

/** Strength factor of the k-th stack (Requirement Gacha 7.1a). */
export function stackFactor(k: number): number {
  return k <= 1 ? 1 : 1 + STEP2.stackLog * Math.log2(k);
}
/** base^f, exactly base for f = 1 (the unstacked game stays bit-identical). */
export function stackPow(base: number, f: number): number {
  return f === 1 ? base : Math.pow(base, f);
}

export const GODS_N = 16;
export const ABILITIES_N = 31;
const MAX_EFFECTS = 256;

export type Step2Stats = {
  /** Stacks: the highest k reached, how often a cast reached k (index min(k, 64)). */
  maxStack: number;
  stackHist: Int32Array;
  /** Final stacks of entries that ended (the distribution of k at the end). */
  endStackHist: Int32Array;
  /** Caps: Divine over +-15 before the clamp (times, largest |x|), moisture clamped at 0, Creed over +-8 (people-years, largest |x|), loyalty clamped (settlement-years). */
  divineClamp: number;
  divineMax: number;
  moistureClamp: number;
  creedClamp: number;
  creedMax: number;
  creedYears: number;
  loyaltyLow: number;
  loyaltyHigh: number;
  loyaltyYears: number;
  /** Largest and smallest values of the god layer's birth, travel and settleOver factors. */
  godBirthMax: number;
  godBirthMin: number;
  godTravelMin: number;
  /** Trait life (years) of removed traits, and of those that faded away by themselves. */
  life: number[];
  lifeDecay: number[];
  /** Trait counts per religion at ages 50, 100, 200, 300 (all religions, religion 0 apart). */
  ageAll: number[][];
  age0: number[][];
  /** Rival gods. */
  awakened: number;
  firstAwake: number;
  godLife: number[];
  deathMerged: number;
  deathReligion: number;
  casts: Int32Array;
  castsPerGod: number[];
  hitsPlayer: Int32Array;
  hitsPlayerPeople: number;
  /** Harmful casts that hit the player's peoples or faith: year * 100 + ability. */
  hitLog: number[];
  hitsOther: number;
  hitsWithPlayerPeople: number;
  noTarget: number;
  /** God-years with a charge to cast: without an own people (share >= ownShare), without an enemy people. */
  castYears: number;
  noOwn: number;
  noEnemy: number;
  pulls: number;
  yearsWithGods: number;
  godCount: Int32Array;
  faithGathered: number;
  /** Accumulated milliseconds (timing = 1). */
  msTick: number;
  msYear: number;
  msReligion: number;
  msLevers: number;
};

export type Step2State = {
  /** Timed effects: stack k (1 = unstacked), the casting god of a Prophet's Light (0 = the player's). */
  effStack: Uint16Array;
  effGod: Int8Array;
  /** Prophet's Light of a rival god per (people, god religion). */
  rivalLight: Float32Array;
  /** Rival gods, indexed by the religion they belong to (religion 0 is the player's: not used here). */
  godAlive: Uint8Array;
  godSerial: Int32Array;
  godFaith: Float64Array;
  godPulls: Int32Array;
  godCharges: Int32Array;
  godBorn: Int32Array;
  godCasts: Int32Array;
  streak: Uint8Array;
  /** Set by religion.ts when a religion is lost: 1 merged into another, 2 died. */
  cause: Uint8Array;
  /** T2: per people, the year until which it and its realm start no new countdown. */
  noUntil: Int32Array;
  rng: Rng;
  stats: Step2Stats;
};

const hist = () => new Int32Array(65);
function newStats(): Step2Stats {
  return {
    maxStack: 0, stackHist: hist(), endStackHist: hist(),
    divineClamp: 0, divineMax: 0, moistureClamp: 0, creedClamp: 0, creedMax: 0, creedYears: 0, loyaltyLow: 0, loyaltyHigh: 0, loyaltyYears: 0,
    godBirthMax: 1, godBirthMin: 1, godTravelMin: 1,
    life: [], lifeDecay: [], ageAll: [[], [], [], []], age0: [[], [], [], []],
    awakened: 0, firstAwake: 0, godLife: [], deathMerged: 0, deathReligion: 0,
    casts: new Int32Array(ABILITIES_N), castsPerGod: [], hitsPlayer: new Int32Array(ABILITIES_N), hitsPlayerPeople: 0, hitLog: [], hitsOther: 0, hitsWithPlayerPeople: 0,
    noTarget: 0, castYears: 0, noOwn: 0, noEnemy: 0, pulls: 0, yearsWithGods: 0, godCount: new Int32Array(4), faithGathered: 0,
    msTick: 0, msYear: 0, msReligion: 0, msLevers: 0,
  };
}

const states = new WeakMap<object, Step2State>();
let lastSim: object | null = null;
let lastState: Step2State | null = null;

/** The prototype's state of `sim` (created on first use). */
export function proto(sim: Simulation): Step2State {
  if (sim === lastSim && lastState !== null) return lastState;
  let s = states.get(sim);
  if (!s) {
    s = {
      effStack: new Uint16Array(MAX_EFFECTS).fill(1),
      effGod: new Int8Array(MAX_EFFECTS),
      rivalLight: new Float32Array(256 * GODS_N),
      godAlive: new Uint8Array(GODS_N),
      godSerial: new Int32Array(GODS_N),
      godFaith: new Float64Array(GODS_N),
      godPulls: new Int32Array(GODS_N),
      godCharges: new Int32Array(GODS_N * ABILITIES_N),
      godBorn: new Int32Array(GODS_N),
      godCasts: new Int32Array(GODS_N),
      streak: new Uint8Array(GODS_N),
      cause: new Uint8Array(GODS_N),
      noUntil: new Int32Array(256),
      rng: createRng(deriveSeed(sim.world.seed, 'gods')),
      stats: newStats(),
    };
    states.set(sim, s);
  }
  lastSim = sim;
  lastState = s;
  return s;
}

export const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
