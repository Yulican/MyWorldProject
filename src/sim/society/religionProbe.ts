// Measurements of religion step 2 for the tools (tools/religionStats.ts) and tests: stacks, caps, trait life, rival
// gods, cost. Not part of the game state and not saved: the game runs with `probe.on === null`, and every hook is a
// single null check. A tool sets `probe.on = newProbe(clock)` before it runs a world (one world at a time) and reads
// it afterwards. The clock is the tool's (the simulation itself never reads the time).

export const PROBE_ABILITIES = 31;

export type ReligionProbe = {
  /** The tool's clock in milliseconds for the cost fields (null: no timing). */
  clock: (() => number) | null;
  /** Stacks: the highest k reached, casts by the k they reached and k of entries that ran out (index min(k, 64)). */
  maxStack: number;
  stackHist: Int32Array;
  endStackHist: Int32Array;
  /** Caps: Divine over +-15 before the clamp (times, largest |x|), moisture held at 0, Creed over +-8 (people-years, largest |x|), loyalty clamped (settlement-years). */
  divineClamp: number;
  divineMax: number;
  moistureClamp: number;
  creedClamp: number;
  creedMax: number;
  creedYears: number;
  loyaltyLow: number;
  loyaltyHigh: number;
  loyaltyYears: number;
  /** Largest and smallest birth factor and the smallest travel factor of the god layer. */
  godBirthMax: number;
  godBirthMin: number;
  godTravelMin: number;
  /** Years a removed trait lived (all, and those that faded by themselves). */
  life: number[];
  lifeDecay: number[];
  /** Trait counts per religion at ages 50, 100, 200, 300 (all religions; religion 0 apart). */
  ageAll: number[][];
  age0: number[][];
  /** Rival gods: awakenings, the first one's year, life of dead gods, deaths by cause, casts by ability and per dead god. */
  awakened: number;
  firstAwake: number;
  godLife: number[];
  deathMerged: number;
  deathReligion: number;
  casts: Int32Array;
  castsPerGod: number[];
  /** Harmful casts on the player's peoples or faith by ability, in all, their year * 100 + ability; on others. */
  hitsPlayer: Int32Array;
  hitsPlayerPeople: number;
  hitLog: number[];
  hitsOther: number;
  /** God-years with a charge but no valid target; with a charge; of those without an own people / without an enemy. */
  noTarget: number;
  castYears: number;
  noOwn: number;
  noEnemy: number;
  pulls: number;
  yearsWithGods: number;
  /** Years with 0, 1, 2, 3 living rival gods. */
  godCount: Int32Array;
  faithGathered: number;
  /** Milliseconds (with a clock): rival Faith per tick, rival year, religion year steps. */
  msTick: number;
  msYear: number;
  msReligion: number;
};

export function newProbe(clock: (() => number) | null = null): ReligionProbe {
  const hist = () => new Int32Array(65);
  return {
    clock,
    maxStack: 0, stackHist: hist(), endStackHist: hist(),
    divineClamp: 0, divineMax: 0, moistureClamp: 0, creedClamp: 0, creedMax: 0, creedYears: 0, loyaltyLow: 0, loyaltyHigh: 0, loyaltyYears: 0,
    godBirthMax: 1, godBirthMin: 1, godTravelMin: 1,
    life: [], lifeDecay: [], ageAll: [[], [], [], []], age0: [[], [], [], []],
    awakened: 0, firstAwake: 0, godLife: [], deathMerged: 0, deathReligion: 0,
    casts: new Int32Array(PROBE_ABILITIES), castsPerGod: [], hitsPlayer: new Int32Array(PROBE_ABILITIES), hitsPlayerPeople: 0, hitLog: [], hitsOther: 0,
    noTarget: 0, castYears: 0, noOwn: 0, noEnemy: 0, pulls: 0, yearsWithGods: 0, godCount: new Int32Array(4), faithGathered: 0,
    msTick: 0, msYear: 0, msReligion: 0,
  };
}

/** The probe in use (null in the game). */
export const probe: { on: ReligionProbe | null } = { on: null };
