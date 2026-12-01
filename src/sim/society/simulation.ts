import { advanceWar, createWar, reconcileWar, resetWarCiv, runWarYearStep, type WarState } from './war';
import { createMilitary, soldiersAt, threatened, updateMilitary, TROOP_TYPES, type Military } from './military';
import {
  advanceGovernment,
  createGovernment,
  prepareGovernment,
  updateGovernment,
  updateGovernmentProjects,
  updateGovernmentUpkeep,
  type Government,
  type GovernmentYear,
} from './government';
import { DIRECTION_COUNT } from '../hex';
import { MinHeap } from '../minHeap';
import { createRng, deriveSeed, type Rng } from '../rng';
import type { Term } from '../terms';
import { BIOMES, isWaterBiome } from '../world/biomes';
import { clamp } from '../world/climate';
import { addRoad, hasRoad, stepCost } from '../world/roads';
import type { World } from '../world/world';
import {
  MAX_CIVS,
  MAX_CIV_ID,
  createCivilization,
  emptyFaithLedger,
  generateCivName,
  pickCivColor,
  type CivOrigin,
  type Civilization,
} from './civilizations';
import { CULTURE_COUNT, driftCulture, landCulture, terrainAppeal } from './culture';
import { Ev, createLeaders, leaderEvent, L, LEVERS, type Leaders } from './leaders';
import { resetLeaderCiv, updateLeaders } from './leaderRules';
import { BUILDINGS, FIRST_LUXURY, cityTier, GOOD_NAMES, SLOTS, SlotState, countSlots, createEconomy, isLuxury, isStored, type Economy } from './buildings';
import {
  EXPANSION_GROUP,
  EXPAND_MIN_CONNECTION,
  capacityAfterRepair,
  cellModifiers,
  isSettlementTarget,
  continueEconomy,
  continueSeatPlan,
  rawMaterials,
  startSeatPlan,
  updateCellSupply,
  usableSlots,
  type SeatPlan,
} from './economy';
import {
  MOOD_NEW_PEOPLE,
  SATISFACTION_MAX,
  addMood,
  birthFactor,
  cellOwners,
  connectionValue,
  hasSeat,
  pruneMoods,
  seatsOf,
  updateSatisfaction,
} from './satisfaction';
import { WORKSHOP_OF, buildSupplyRoad, advanceTrips, createTrade, sumCivWants, type Trade, PRICE, stockOf, addStock } from './trade';
import {
  GRACE_YEARS,
  createDiplomacy,
  mayPass,
  PAIRS,
  measureDistances,
  updateTransitHubsStep,
  noteEmigration,
  payToll,
  resetCivRelations,
  tollValue,
  updateDiplomacy,
  type Diplomacy,
} from './diplomacy';
import { advanceRivals, createGods, rivalYear, type Gods } from './gods';
import { probe } from './religionProbe';
import './worship';
import { addedInhabitant, createReligions, faithStep, initReligions, religionYearStep, resetFaithCiv, type Religions } from './religion';
import { createMandate, resetMandateCiv, type Mandate } from './mandate';
import { allocateSlot, createPopulation, releaseSlot, type Population } from './population';
import { PLAYER_GOD, advanceGod, createGacha, resetGodCiv, setWorship, startGodTick, updateWorship, type Gacha } from './gacha';
import { SUPPLY_KINDS, supplyTerms, type SupplyModifier } from './supply';
import { advanceBiomes, createBiomes, initBiomes, type Biomes } from './biomes';

// The living world: inhabitants age, have children and die; when a hex can't
// provide enough food, water or space, a group moves on to a free neighbor
// and a road connects the two. Civilizations spread that way and new peoples
// appear. Unhappy settlements send people away and, joined by roads into a
// league, break away (satisfaction.ts). One tick is one week. Each
// inhabitant is updated once a year, staggered so that every tick handles
// 1/52 of them (design doc, section 11).

export const TICKS_PER_YEAR = 52;
/** Map snapshot and civilization stats are refreshed this often (quarterly). */
const REFRESH_TICKS = 13;
/** Weeks of the year (0..51, none a refresh) for seats of government, deposit capture and supply roads. */
const SEATS_WEEK = 6;
const CAPTURE_WEEK = 19;
const SUPPLY_ROADS_WEEK = 32;
const DIPLOMACY_WEEK = 45;
/** Soldiers' pay, training and strength (military.ts), before diplomacy rates the danger from it. */
const MILITARY_WEEK = 40;
/** Age of a dismissed soldier who goes back to the population (soldiers don't age). */
const SOLDIER_RETURN_AGE = 30;
/** The war's yearly part: end checks, new armies, declarations (war.ts). */
const WAR_WEEK = 47;
const GOVERNMENT_WEEK = 28;
/** The religions' year (religion.ts, RELIGION_STEPS parts): at the year's end, after the peoples' year. */
const RELIGION_WEEK = 0;
const GOVERNMENT_UPKEEP_WEEK = 29;
const GOVERNMENT_PROJECTS_WEEK = 30;
/** Districts whose next seat of government one part of a tick plans (see stepSimulationPart). */
const SEAT_DISTRICTS_PER_PART = 2;
/**
 * Hexes with people or buildings whose quarterly economy one part of a tick
 * runs (see stepSimulationPart). A hex with merchants sends them and plans
 * trade roads, so a whole week's share of an aged trade world (about 9 hexes)
 * cost up to ~10 ms in one frame on the benchmark emulator.
 */
const ECONOMY_HEXES_PER_PART = 3;
/** Settlers cross at most this many hexes of land opened to them to reach free land beyond it. */
const CROSSING_REACH = 4;
/** Faith from which an inhabitant counts as a believer who prays to the player. */
export const BELIEVER_FAITH = 0.5;
const START_TRIBE_SIZE = 20;
/** From this age inhabitants count as adults (they have children and earn money). */
const ADULT_AGE = 16;
/** Civilization slots per cell in `cellCivPop` at first (index 0 = nobody); doubles as needed. */
const INITIAL_CIV_SLOTS = 8;
export { EXPANSION_GROUP };
/** Unhappy people move to settlements reachable by road within this travel cost. */
const MIGRATION_REACH = 8;
/** ...that are at least this much more satisfied than their own. */
const MIGRATION_MIN_GAIN = 10;
/** Expansion score per point of satisfaction the new hex's connection promises (×1/100). */
const SATISFACTION_APPEAL = 0.5;
/** Score lost per unit of travel cost into the new hex: easy land is settled first. */
const TRAVEL_EFFORT = 0.05;
/** Score per unit of wood and stone the new hex yields per year: building material is worth having. */
const RAW_MATERIAL_APPEAL = 0.02;
/**
 * A people lacking a luxury good sends groups of CAPTURE_GROUP towards a
 * free deposit of it within CAPTURE_REACH hexes, one hex a year, once it
 * has CAPTURE_MIN_PEOPLE (smaller peoples hardly need luxury goods), from
 * settlements of CAPTURE_MIN_SOURCE.
 */
export const CAPTURE_GROUP = 10;
const CAPTURE_REACH = 4;
const CAPTURE_MIN_PEOPLE = 100;
export const CAPTURE_MIN_SOURCE = 2 * EXPANSION_GROUP;
/** Space supply of the best land; normalizes how much a new hex can hold. */
const GOOD_LAND_PEOPLE = 150;
/** Years of population and believer counts kept for the trend chart. */
const HISTORY_YEARS = 200;
const NEW_TRIBE_MIN_YEAR = 25;
const NEW_TRIBE_CHANCE = 0.03;
/** Soft cap on living peoples and yearly chance of a new tribe; mutable only for tools/warMapStats.ts comparisons. */
export const TRIBE_TUNING = { maxCivs: MAX_CIVS, tribeChance: NEW_TRIBE_CHANCE };
/** New tribes appear at least this many hexes from anyone else. */
const NEW_TRIBE_DISTANCE = 8;

/**
 * A notable event; `cell` is where it happened (-1 for none), so the player
 * can jump there. `important` ones (founding, new people, uprising,
 * secession, a people vanished, game end, first contact, border closed) open
 * the chronicle dialog and pause the game; the others only go into the
 * chronicle list (Requirement Zufriedenheit, section 5).
 */
export type ChronicleEntry = { tick: number; text: string; cell: number; important: boolean };

export type Simulation = {
  world: World;
  rng: Rng;
  /** Separate from `rng`, so picking colors doesn't change the world's history. */
  colorRng: Rng;
  tick: number;
  pop: Population;
  /** Index = civilization id; null for free slots. Index 0 is never used. */
  civs: (Civilization | null)[];
  /** Inhabitants per cell, kept exact on every birth, death and move. */
  cellPop: Int32Array;
  /** Civilization ids 0..civSlots-1 that `civs` and `cellCivPop` have room for (grows, see growCivSlots). */
  civSlots: number;
  /** Inhabitants per cell and civilization: cell * civSlots + civ. */
  cellCivPop: Int32Array;
  /** Food, water and space per hex in people: cell * SUPPLY_KINDS + kind (see supply.ts). */
  cellSupply: Float32Array;
  /** People a hex supports: its scarcest supply. */
  cellCapacity: Float32Array;
  /** Food, water and space per hex without its buildings, for planning them (see economy.ts). */
  baseSupply: Float32Array;
  /**
   * Changes to hexes' supplies from outside nature's defaults other than
   * buildings (abilities, depletion; none yet). Recompute supply after
   * changing them (updateCellSupply).
   */
  supplyModifiers: Map<number, SupplyModifier[]>;
  /** Wood and stone stock and buildings per hex (see buildings.ts). */
  economy: Economy;
  /** 1 for hexes that ever had a building (ruins stay forever), so the economy can skip the rest. */
  hasBuildings: Uint8Array;
  /** Satisfaction per settled hex, -100..100 (see satisfaction.ts). */
  satisfaction: Float32Array;
  /** Quarters in a row a settlement's satisfaction was below zero. */
  unhappyQuarters: Uint8Array;
  /** 1 once a settled hex has a satisfaction; a new settlement starts at its target. */
  moodSet: Uint8Array;
  /** Travel cost to the nearest seat of government of the hex's people, Infinity if none in reach. */
  seatCost: Float32Array;
  /**
   * Settlements chosen for their people's next seat of government: the year
   * they were chosen + 1 (0 = none); a plan expires after SAVE_UP_YEARS
   * (economy.ts). A failed site is skipped for a while (seatRetry: year it may be chosen again + 1).
   */
  seatSite: Uint16Array;
  seatRetry: Uint16Array;
  /** Year + 1 a settlement last wanted to send settlers but the expansion stop held it back. */
  frontierBlocked: Uint16Array;
  /** Merchants on their way and what settlements ask for and spare (see trade.ts). */
  trade: Trade;
  /** Relations between the peoples: trust, danger, borders, agreements (see diplomacy.ts). */
  diplomacy: Diplomacy;
  /** The central government of every people: districts, taxes, treasuries, its buildings and traders (see government.ts). */
  government: Government;
  /** Soldiers and strengths (see military.ts). */
  military: Military;
  /** Leaders of the peoples: their state and the lever set the decisions read (see leaders.ts). */
  leaders: Leaders;
  /** Wars, armies and sieges (see war.ts). */
  war: WarState;
  /** The player's Faith, pulls and charges, and the god's layer of effects (see gacha.ts). */
  gacha: Gacha;
  /** Rival gods (Requirement Religion 12): per religion slot, gods.ts. */
  gods: Gods;
  /** Dynamic biomes: pinned hexes, climax, trend, overgrazing, the random numbers "biome" (see biomes.ts). */
  biomes: Biomes;
  /** Religions, their traits and believers, the lever layer "Glaube", Creed, Faith in trust, holy wars (see religion.ts). */
  religion: Religions;
  /** The Mandate: loyalty, legitimacy, blocs and countdowns, vassals (see mandate.ts). */
  mandate: Mandate;
  /** `diplomacy.bordersVersion` the cut-off check and the map snapshot last saw. */
  bordersSeen: number;
  /** Owner of every hex as the last cut-off check left it (land also changes hands after it: uprisings, migration). */
  cutOwnerSeen: Uint8Array;
  /** Inhabitants of 16 and older per hex, counted at every refresh (they earn money). */
  cellAdults: Int32Array;
  /** Notable events, oldest first. */
  chronicle: ChronicleEntry[];
  /** Groups that left unhappy settlements so far, and how many of them joined another people. */
  migrations: { groups: number; abroad: number };
  /** Believers in all civilizations at the last refresh. */
  believers: number;
  /** Totals at the end of each year, oldest first, at most HISTORY_YEARS. */
  history: { population: number[]; believers: number[] };
  /** Nobody prays to the player anymore (design doc, section 9). */
  gameOver: boolean;
  /** Increases whenever the map snapshot in `world` changes. */
  snapshotVersion: number;
  /** The part of the current tick that runs next (see stepSimulationPart); TickPart.Start between ticks. */
  part: TickPart;
  /** Owner of every hex for the current tick's refresh, from one of its parts to the next. */
  refreshOwner: Uint8Array | null;
  /** The current tick's seat planning while it runs in parts. */
  seatPlan: SeatPlan | null;
  /** The next step of a yearly plan that runs in several parts (the military's, the war's, diplomacy's); 0 otherwise. */
  planStep: number;
  /** The current tick's government year (districts, taxes) while it runs in parts. */
  governmentYear: GovernmentYear | null;
  /** The hex the current tick's economy continues at while it runs in parts; -1 before it starts. */
  economyCell: number;
};

/** Settles the player's starting tribe in a freshly generated world. */
export function createSimulation(world: World): Simulation {
  const n = world.cellCount;
  const sim: Simulation = {
    world,
    rng: createRng(deriveSeed(world.seed, 'society')),
    colorRng: createRng(deriveSeed(world.seed, 'civ-colors')),
    tick: 0,
    pop: createPopulation(1024),
    civs: new Array<Civilization | null>(INITIAL_CIV_SLOTS).fill(null),
    civSlots: INITIAL_CIV_SLOTS,
    cellPop: new Int32Array(n),
    cellCivPop: new Int32Array(n * INITIAL_CIV_SLOTS),
    cellSupply: new Float32Array(n * SUPPLY_KINDS),
    cellCapacity: new Float32Array(n),
    baseSupply: new Float32Array(n * SUPPLY_KINDS),
    supplyModifiers: new Map(),
    economy: createEconomy(n),
    hasBuildings: new Uint8Array(n),
    satisfaction: new Float32Array(n),
    unhappyQuarters: new Uint8Array(n),
    moodSet: new Uint8Array(n),
    seatCost: new Float32Array(n).fill(Infinity),
    seatSite: new Uint16Array(n),
    seatRetry: new Uint16Array(n),
    frontierBlocked: new Uint16Array(n),
    trade: createTrade(world.seed, n),
    diplomacy: createDiplomacy(n),
    government: createGovernment(n),
    military: createMilitary(n),
    leaders: createLeaders(world.seed),
    war: createWar(world.seed, n),
    gacha: createGacha(world.seed, n),
    gods: createGods(world),
    biomes: createBiomes(world),
    religion: createReligions(world),
    mandate: createMandate(world),
    bordersSeen: 0,
    cutOwnerSeen: new Uint8Array(world.cellCount),
    cellAdults: new Int32Array(n),
    chronicle: [],
    migrations: { groups: 0, abroad: 0 },
    believers: 0,
    history: { population: [], believers: [] },
    gameOver: false,
    snapshotVersion: 0,
    part: TickPart.Start,
    refreshOwner: null,
    seatPlan: null,
    planStep: 0,
    governmentYear: null,
    economyCell: -1,
  };
  computeCapacity(sim);
  initBiomes(sim);

  const start = world.startCell;
  const tribe = foundCivilization(sim, 'start', start, null)!;
  setWorship(sim, tribe.id, PLAYER_GOD, true);
  for (let i = 0; i < START_TRIBE_SIZE; i++) {
    addInhabitant(sim, start, tribe.id, 2 + Math.floor(sim.rng() * 36), 0.75 + 0.25 * sim.rng());
  }
  // Religion 0, the player's (Requirement Religion 3.1).
  initReligions(sim, tribe.id);
  record(sim, `The ${tribe.name} settle in the ${biomeName(world, start)}. They pray to you.`, start, true);
  updateSatisfaction(sim, cellOwners(sim));
  refreshSnapshot(sim);
  return sim;
}

/**
 * The parts of a tick, in order. The game clock runs a tick part by part,
 * spread over frames when a part is long (stepSimulationPart), so no single
 * frame carries a whole quarterly refresh or yearly plan. Parts that have
 * nothing to do in a tick are skipped.
 */
export const TickPart = {
  /** Inhabitants (and merchants on their way, except at the year's end). */
  Start: 0,
  /** The year's end for the peoples, then merchants on their way. */
  YearEnd: 1,
  /** The week's share of the quarterly economy, a few hexes per part. */
  Economy: 2,
  /** Quarterly: new settlements and the owner of every hex. */
  RefreshLand: 3,
  /** Quarterly: land cut off from its people. */
  RefreshCutOff: 4,
  /** Quarterly: satisfaction and the peoples' wants. */
  RefreshSatisfaction: 5,
  /** Quarterly: migration and breakaways. */
  RefreshPeople: 6,
  /** Quarterly: the map snapshot. */
  RefreshSnapshot: 7,
  /** The yearly plan of this week (seats of government, the government's, military's, war's and diplomacy's years in several parts). */
  Plan: 8,
  /** Government traders, armies on their way, battles and sieges. */
  Armies: 10,
  /** Distances. */
  Finish: 9,
  /** Transit hubs (a few per part), the year's totals. */
  Hubs: 11,
} as const;
/** Number of TickPart values (for tables by part). */
export const TICK_PARTS = 12;
/** TickPart names by value (perf diagnostics). */
export const TICK_PART_NAMES = [
  'Start',
  'YearEnd',
  'Economy',
  'RefreshLand',
  'RefreshCutOff',
  'RefreshSatisfaction',
  'RefreshPeople',
  'RefreshSnapshot',
  'Plan',
  'Finish',
  'Armies',
  'Hubs',
] as const;
export type TickPart = (typeof TickPart)[keyof typeof TickPart];

/** Advances the world by one week (or finishes the week stepSimulationPart has started). */
export function stepSimulation(sim: Simulation): void {
  while (!stepSimulationPart(sim));
}

/**
 * Runs the next part of the current tick (or starts a new tick); true when
 * the tick is complete. Running a tick in parts gives exactly the same
 * result as stepSimulation, as long as nothing else changes the simulation
 * between its parts.
 */
export function stepSimulationPart(sim: Simulation): boolean {
  if (sim.part === TickPart.Start && sim.gameOver) return true;
  const isRefresh = () => sim.tick % REFRESH_TICKS === 0;
  const weekOfYear = sim.tick % TICKS_PER_YEAR;
  switch (sim.part) {
    case TickPart.Start: {
      // The rotating check of the land: biomes and regrowing resources (biomes.ts).
      advanceBiomes(sim);
      // Charges cast while the last tick ran in parts take effect now (gacha.ts).
      startGodTick(sim);
      // The rival gods' year (Requirement Religion 12), the week after the religions' count (gods.ts).
      if (sim.tick % TICKS_PER_YEAR === 1) rivalYear(sim);
      const { pop } = sim;
      const end = pop.end;
      for (let i = sim.tick % TICKS_PER_YEAR; i < end; i += TICKS_PER_YEAR) {
        if (pop.alive[i]) updateInhabitant(sim, i);
      }
      sim.tick++;
      // Faith from the believers, the god's effects that end, the fires.
      advanceGod(sim);
      advanceRivals(sim);
      // The peoples' year's end gets a part of its own.
      if (sim.tick % TICKS_PER_YEAR === 0) {
        sim.part = TickPart.YearEnd;
        return false;
      }
      moveMerchants(sim);
      sim.part = TickPart.Economy;
      return false;
    }
    case TickPart.YearEnd: {
      updateCivilizations(sim);
      moveMerchants(sim);
      sim.part = TickPart.Economy;
      return false;
    }
    case TickPart.Economy: {
      // Every hex's economy runs once a quarter, a 13th of the hexes each week;
      // upkeep is due in the year's last quarter.
      // A few hexes per part, continued in the next part.
      const week = sim.tick - 1;
      const from = sim.economyCell < 0 ? week % REFRESH_TICKS : sim.economyCell;
      const next = continueEconomy(sim, Math.floor(week / REFRESH_TICKS) % 4 === 3, from, REFRESH_TICKS, ECONOMY_HEXES_PER_PART);
      if (next < sim.world.cellCount) {
        sim.economyCell = next;
        return false;
      }
      sim.economyCell = -1;
      sim.part = isRefresh() ? TickPart.RefreshLand : TickPart.Plan;
      return false;
    }
    case TickPart.RefreshLand: {
      expandSettlements(sim);
      sim.refreshOwner = cellOwners(sim);
      sim.part = TickPart.RefreshCutOff;
      return false;
    }
    case TickPart.RefreshCutOff: {
      splitCutOffLand(sim, sim.refreshOwner!);
      sim.part = TickPart.RefreshSatisfaction;
      return false;
    }
    case TickPart.RefreshSatisfaction: {
      const owner = sim.refreshOwner!;
      updateSatisfaction(sim, owner);
      sumCivWants(sim, owner);
      sim.part = TickPart.RefreshPeople;
      return false;
    }
    case TickPart.RefreshPeople: {
      const owner = sim.refreshOwner!;
      sim.refreshOwner = null;
      emigrate(sim, owner);
      sim.part = TickPart.RefreshSnapshot;
      return false;
    }
    case TickPart.RefreshSnapshot: {
      refreshSnapshot(sim);
      sim.part = TickPart.Plan;
      return false;
    }
    case TickPart.Plan: {
      // The people's yearly plans each get a week of their own, away from the
      // refreshes, so no single tick carries them all.
      const owner = sim.world.owner;
      // The government's year: districts, then what they have and need, a part each; the taxes below.
      if (weekOfYear === GOVERNMENT_WEEK && !prepareGovernment(sim, owner)) return false;
      if (weekOfYear === SEATS_WEEK) {
        // A part for the candidates, then a few districts per part.
        if (!sim.seatPlan) {
          sim.seatPlan = startSeatPlan(sim, owner);
          return false;
        }
        if (!continueSeatPlan(sim, sim.seatPlan, SEAT_DISTRICTS_PER_PART)) return false;
        sim.seatPlan = null;
      } else if (weekOfYear === CAPTURE_WEEK) captureDeposits(sim, owner);
      else if (weekOfYear === SUPPLY_ROADS_WEEK) buildSupplyRoads(sim, owner);
      else if (weekOfYear === MILITARY_WEEK) {
        const next = runMilitaryYearStep(sim, sim.planStep);
        if (next >= 0) {
          sim.planStep = next;
          return false;
        }
        sim.planStep = 0;
      }
      else if (weekOfYear === WAR_WEEK) {
        // One running war per part, then the declarations up to one new war per part.
        const next = runWarYearStep(sim, sim.planStep);
        if (next >= 0) {
          sim.planStep = next;
          return false;
        }
        sim.planStep = 0;
      }
      else if (weekOfYear === DIPLOMACY_WEEK) {
        // Relations, the running trade agreements, new ones: a part each.
        const next = updateDiplomacy(sim, owner, (text, cell, important) => record(sim, text, cell, important), sim.planStep);
        if (next >= 0) {
          sim.planStep = next;
          return false;
        }
        sim.planStep = 0;
      }
      else if (weekOfYear === RELIGION_WEEK) {
        // Counting, traits, schisms, merges, contagion, levers and the leaders' faith: a part each.
        const p = probe.on;
        const t0 = p !== null && p.clock !== null ? p.clock() : 0;
        const next = religionYearStep(sim, sim.planStep);
        if (p !== null && p.clock !== null) p.msReligion += p.clock() - t0;
        if (next >= 0) {
          sim.planStep = next;
          return false;
        }
        sim.planStep = 0;
      }
      else if (weekOfYear === GOVERNMENT_WEEK) updateGovernment(sim, owner, (text, cell, important) => record(sim, text, cell, important));
      else if (weekOfYear === GOVERNMENT_UPKEEP_WEEK) updateGovernmentUpkeep(sim, owner);
      else if (weekOfYear === GOVERNMENT_PROJECTS_WEEK) updateGovernmentProjects(sim, owner);
      sim.part = TickPart.Armies;
      return false;
    }
    case TickPart.Armies: {
      advanceGovernment(sim);
      advanceWar(sim);
      sim.part = TickPart.Finish;
      return false;
    }
    case TickPart.Finish: {
      measureDistances(sim, sim.world.owner);
      sim.part = TickPart.Hubs;
      return false;
    }
    case TickPart.Hubs: {
      const next = updateTransitHubsStep(sim, sim.planStep);
      if (next >= 0) {
        sim.planStep = next;
        return false;
      }
      sim.planStep = 0;
      if (weekOfYear === 0) closeYear(sim);
      sim.part = TickPart.Start;
      return true;
    }
  }
}

/** Merchants on their way, and the supply of the hexes they changed. */
function moveMerchants(sim: Simulation): void {
  advanceTrips(sim);
  for (let i = 0; i < sim.trade.supplyDirtyCount; i++) updateCellSupply(sim, sim.trade.supplyDirty[i]);
  sim.trade.supplyDirtyCount = 0;
}

/** Keeps the year's totals for the trend chart and starts new faith ledgers. */
function closeYear(sim: Simulation): void {
  const { history } = sim;
  history.population.push(sim.pop.count);
  history.believers.push(sim.believers);
  if (history.population.length > HISTORY_YEARS) {
    history.population.shift();
    history.believers.shift();
  }
  for (const civ of livingCivilizations(sim)) {
    civ.faithLastYear = civ.faithYear;
    civ.faithYear = emptyFaithLedger();
  }
}

/** In-game year, starting at 1. */
export function simulationYear(sim: Simulation): number {
  return Math.floor(sim.tick / TICKS_PER_YEAR) + 1;
}

export function livingCivilizations(sim: Simulation): Civilization[] {
  return sim.civs.filter((c): c is Civilization => c !== null);
}

// ---------------------------------------------------------------------------
// Inhabitants

function addInhabitant(sim: Simulation, cell: number, civ: number, age: number, faith: number, parent = -1): number {
  const { pop } = sim;
  const i = allocateSlot(pop);
  pop.alive[i] = 1;
  pop.age[i] = age;
  pop.cell[i] = cell;
  pop.civ[i] = civ;
  pop.faith[i] = faith;
  pop.count++;
  sim.cellPop[cell]++;
  sim.cellCivPop[cell * sim.civSlots + civ]++;
  addedInhabitant(sim, i, parent, cell);
  return i;
}

/** The military's year (military.ts: updateMilitary): pay, dismissals, training; trained adults leave the population, dismissed soldiers return to it. */
export function runMilitaryYear(sim: Simulation): void {
  for (let step = 0; step >= 0; step = runMilitaryYearStep(sim, step));
}

/** runMilitaryYear in two steps (0, then 1; returns the next, -1 after the last), so the game clock can spread it over frames. */
function runMilitaryYearStep(sim: Simulation, step: number): number {
  const owner = sim.world.owner;
  if (step === 0) {
    updateMilitary(sim, owner);
    drawSoldiers(sim);
    return 1;
  }
  returnSoldiers(sim, owner);
  reconcileWar(sim);
  return -1;
}

/**
 * Soldiers dismissed for lack of pay, or beyond their buildings' capacity
 * (military.release), go back to their settlement as adults of its people,
 * with their soldiers' mean faith; without a settlement they are lost.
 */
function returnSoldiers(sim: Simulation, owner: Uint8Array): void {
  const { military } = sim;
  for (let c = 0; c < sim.world.cellCount; c++) {
    const n = military.release[c];
    const stay = soldiersAt(sim, c);
    if (n === 0) {
      if (stay === 0) military.faith[c] = 0;
      continue;
    }
    military.release[c] = 0;
    const faith = military.faith[c] / (stay + n);
    military.faith[c] = stay > 0 ? faith * stay : 0;
    const civ = owner[c];
    if (civ === 0 || sim.cellPop[c] === 0) continue;
    for (let k = 0; k < n; k++) {
      const i = addInhabitant(sim, c, civ, SOLDIER_RETURN_AGE, faith);
      if (faith >= BELIEVER_FAITH && sim.pop.religion[i] === 0) sim.civs[civ]!.faithYear.discharged++;
    }
  }
}

/**
 * Takes the adults the military buildings trained (military.train per hex)
 * out of the population; their faith goes with them (military.faith).
 * Soldiers not found among the adults are dropped.
 */
export function drawSoldiers(sim: Simulation): void {
  const { pop, military } = sim;
  let open = 0;
  for (let c = 0; c < sim.world.cellCount; c++) open += military.train[c];
  if (open === 0) return;
  for (let i = 0; i < pop.end && open > 0; i++) {
    if (!pop.alive[i] || pop.age[i] < ADULT_AGE) continue;
    const c = pop.cell[i];
    if (military.train[c] === 0) continue;
    military.train[c]--;
    open--;
    military.faith[c] += pop.faith[i];
    const civ = sim.civs[pop.civ[i]];
    if (civ && pop.faith[i] >= BELIEVER_FAITH && pop.religion[i] === 0) civ.faithYear.enlisted++;
    removeInhabitant(sim, i);
  }
  // Rare: fewer adults than counted; the missing soldiers are not there.
  if (open > 0) {
    for (let c = 0; c < sim.world.cellCount && open > 0; c++) {
      let missing = military.train[c];
      for (let t = 0; t < TROOP_TYPES && missing > 0; t++) {
        const cut = Math.min(missing, military.soldiers[c * TROOP_TYPES + t]);
        military.soldiers[c * TROOP_TYPES + t] -= cut;
        missing -= cut;
      }
      open -= military.train[c];
      military.train[c] = 0;
    }
  }
}

/**
 * War phase 5: `n` soldiers of the cell (melee, militia) go back to its
 * people as adults, with the soldiers' mean faith (like returnSoldiers).
 */
export function dischargeSoldiers(sim: Simulation, cell: number, n: number): void {
  const m = sim.military;
  const have = Math.min(n, m.soldiers[cell * TROOP_TYPES]);
  if (have <= 0) return;
  const before = soldiersAt(sim, cell);
  m.soldiers[cell * TROOP_TYPES] -= have;
  const stay = before - have;
  const faith = before > 0 ? m.faith[cell] / before : 0.5;
  m.faith[cell] = stay > 0 ? faith * stay : 0;
  const civ = sim.world.owner[cell];
  if (civ === 0 || sim.cellPop[cell] === 0) return;
  for (let k = 0; k < have; k++) addInhabitant(sim, cell, civ, SOLDIER_RETURN_AGE, faith);
}

/** Inhabitant `i` dies of something other than age (a god's fire): booked in its people's faith ledger. */
export function killInhabitant(sim: Simulation, i: number): void {
  const civ = sim.civs[sim.pop.civ[i]];
  if (civ && sim.pop.faith[i] >= BELIEVER_FAITH && sim.pop.religion[i] === 0) civ.faithYear.died++;
  removeInhabitant(sim, i);
}

function removeInhabitant(sim: Simulation, i: number): void {
  const { pop } = sim;
  const cell = pop.cell[i];
  sim.cellPop[cell]--;
  sim.cellCivPop[cell * sim.civSlots + pop.civ[i]]--;
  releaseSlot(pop, i);
  pop.count--;
}

function moveInhabitant(sim: Simulation, i: number, to: number): void {
  const { pop } = sim;
  const from = pop.cell[i];
  const civ = pop.civ[i];
  sim.cellPop[from]--;
  sim.cellCivPop[from * sim.civSlots + civ]--;
  sim.cellPop[to]++;
  sim.cellCivPop[to * sim.civSlots + civ]++;
  pop.cell[i] = to;
}

export function changeCiv(sim: Simulation, i: number, civ: number): void {
  const { pop } = sim;
  const cell = pop.cell[i];
  sim.cellCivPop[cell * sim.civSlots + pop.civ[i]]--;
  sim.cellCivPop[cell * sim.civSlots + civ]++;
  pop.civ[i] = civ;
}

/** Yearly chance to die by age. */
function ageMortality(age: number): number {
  if (age < 5) return 0.03;
  if (age < 45) return 0.006;
  return 0.006 + (age - 45) * 0.007;
}

/** One inhabitant's year: aging, death, faith and children. */
function updateInhabitant(sim: Simulation, i: number): void {
  const { pop, world, rng } = sim;
  const cell = pop.cell[i];
  const civId = pop.civ[i];
  const civ = sim.civs[civId]!;
  const age = Math.min(255, pop.age[i] + 1);
  pop.age[i] = age;

  // Shortage (of food, water or space) kills once a hex holds more people than it supports.
  const crowding = sim.cellPop[cell] / Math.max(1, sim.cellCapacity[cell]);
  const death = ageMortality(age) + world.danger[cell] * 0.01 + (crowding > 1 ? (crowding - 1) * 0.3 : 0);
  const ledger = civ.faithYear;
  if (rng() < death) {
    if (pop.faith[i] >= BELIEVER_FAITH && pop.religion[i] === 0) ledger.died++;
    removeInhabitant(sim, i);
    return;
  }

  // Faith in the inhabitant's religion (religion.ts faithStep: the hex's faith, devotion, fading, conversion).
  // The player's believers' ledger books who crossed the believer line of religion 0, and why.
  const before = pop.faith[i];
  const neighborFaith = world.population[cell] > 0 ? world.faith[cell] : before;
  const relBefore = pop.religion[i];
  const faith = faithStep(sim, i, civId, cell, before);
  pop.faith[i] = faith;
  const wasBeliever = before >= BELIEVER_FAITH && relBefore === 0;
  const isBeliever = faith >= BELIEVER_FAITH && pop.religion[i] === 0;
  if (wasBeliever !== isBeliever) {
    const changed = relBefore !== pop.religion[i];
    if (wasBeliever) {
      if (changed) ledger.lostToNeighbors++;
      else ledger.forgot++;
    } else if (changed) ledger.wonByNeighbors++;
    else ledger.grewDevout++;
  }

  // Full birth rate up to half the hex's capacity, none once it is overfull;
  // satisfied settlements have more children, unhappy ones fewer.
  const birth = 0.17 * clamp((1.1 - crowding) / 0.6, 0, 1) * birthFactor(sim.satisfaction[cell]) * sim.leaders.lev[civId * LEVERS + L.birth];
  if (age >= 16 && age <= 42 && rng() < birth) {
    const childFaith = clamp(faith * 0.9 + neighborFaith * 0.1 + (rng() - 0.5) * 0.1, 0, 1);
    if (childFaith >= BELIEVER_FAITH && pop.religion[i] === 0) ledger.born++;
    addInhabitant(sim, cell, civId, 0, childFaith, i);
  }

}

// ---------------------------------------------------------------------------
// Map snapshot and statistics

/**
 * Each hex's supply and the people it supports, from its current natural
 * resources. Nature doesn't change yet, so this runs once per world; it has
 * to run again once resources deplete or abilities change the land.
 * Buildings update their own hex (updateCellSupply).
 */
function computeCapacity(sim: Simulation): void {
  for (let c = 0; c < sim.world.cellCount; c++) updateCellSupply(sim, c);
}

/** How a hex's food, water and space come about, indexed by SupplyKind (see supply.ts), buildings included. */
export function hexSupplyTerms(sim: Simulation, cell: number): Term[][] {
  return supplyTerms(sim.world, cell, cellModifiers(sim, cell));
}

// ---------------------------------------------------------------------------
// Expansion

/**
 * Quarterly: every hex whose people need more than it provides sends a group
 * of EXPANSION_GROUP of the civilization living there to the best free
 * neighboring hex that can hold them (counting repairable ruins), and a road
 * links the two. The best hex has room, appeals to the people's culture and
 * yields building material. No settlers go where the connection to the
 * nearest seat of government would be below EXPAND_MIN_CONNECTION: such a
 * settlement is marked as held back, and its people first extend their
 * reach (a seat nearby, roads to the seat; planSeats, buildSupplyRoads).
 * Without a neighbor the people stay; they build (see economy.ts), and
 * shortage thins them out.
 */
function expandSettlements(sim: Simulation): void {
  const { world } = sim;
  // Overloaded hexes are few; find them once instead of once per people.
  // A leader (Pioneer, goal Expansion) lets its people send settlers before the hex is overloaded (lever settleOver < 1).
  let leastOver = 1;
  const levers = sim.leaders.lev;
  for (let id = 1; id < sim.civSlots; id++) if (sim.civs[id] && levers[id * LEVERS + L.settleOver] < leastOver) leastOver = levers[id * LEVERS + L.settleOver];
  const overloaded: number[] = [];
  for (let c = 0; c < world.cellCount; c++) if (sim.cellPop[c] > sim.cellCapacity[c] * leastOver) overloaded.push(c);
  if (overloaded.length === 0) return;
  for (const civ of livingCivilizations(sim)) {
    const over = levers[civ.id * LEVERS + L.settleOver];
    const travel = levers[civ.id * LEVERS + L.travel];
    const sources = overloaded.filter((c) => sim.cellCivPop[c * sim.civSlots + civ.id] > EXPANSION_GROUP && sim.cellPop[c] > sim.cellCapacity[c] * over);
    if (sources.length === 0) continue;
    // Most overloaded first, so it gets the pick of the free land.
    sources.sort((a, b) => sim.cellPop[b] - sim.cellCapacity[b] - (sim.cellPop[a] - sim.cellCapacity[a]));
    for (const source of sources) {
      let best = -1;
      let bestScore = -Infinity;
      let held = false;
      for (let d = 0; d < DIRECTION_COUNT; d++) {
        const target = world.neighbors[source * DIRECTION_COUNT + d];
        if (target < 0 || !isSettlementTarget(sim, target)) continue;
        const step = stepCost(world, source, d);
        // Rather stop spreading than found a settlement that is unhappy from the start.
        if (connectionValue((sim.seatCost[source] + step) * travel) < EXPAND_MIN_CONNECTION) {
          held = true;
          continue;
        }
        const score =
          capacityAfterRepair(sim, target) / GOOD_LAND_PEOPLE +
          terrainAppeal(world, civ.culture, target) +
          RAW_MATERIAL_APPEAL * rawMaterials(sim, target) +
          (SATISFACTION_APPEAL * connectionValue(sim.seatCost[source] + step)) / SATISFACTION_MAX -
          TRAVEL_EFFORT * travel * step;
        if (score > bestScore) {
          bestScore = score;
          best = d;
        }
      }
      if (best < 0) {
        // Held back by the stop: its people first extend their reach (seat, roads).
        if (held) sim.frontierBlocked[source] = Math.floor(sim.tick / TICKS_PER_YEAR) + 1;
        else settleBeyond(sim, source, civ);
        continue;
      }
      moveGroup(sim, source, world.neighbors[source * DIRECTION_COUNT + best], civ.id, EXPANSION_GROUP);
      addRoad(world, source, best);
    }
  }
}

/** Breadth-first predecessors for settleBeyond, all -2 between calls. */
let crossPrev = new Int32Array(0);

/**
 * A settlement without free land next door sends its settlers across land
 * whose people opened their borders to them (at most CROSSING_REACH hexes,
 * no other people's land) to the best free hex beyond it, paying toll to
 * every foreign settlement on the way (goods it asks for first, then money
 * of the source). A road is built along the way. Returns whether they went.
 */
function settleBeyond(sim: Simulation, source: number, civ: Civilization): boolean {
  const { world } = sim;
  const dip = sim.diplomacy;
  const owner = world.owner;
  const n = world.cellCount;
  if (crossPrev.length !== n) crossPrev = new Int32Array(n).fill(-2);
  const prev = crossPrev;
  const touched = [source];
  prev[source] = -1;
  let frontier = [source];
  let best = -1;
  let bestScore = -Infinity;
  for (let step = 1; step <= CROSSING_REACH && frontier.length > 0; step++) {
    const next: number[] = [];
    for (const c of frontier) {
      for (let d = 0; d < DIRECTION_COUNT; d++) {
        const nb = world.neighbors[c * DIRECTION_COUNT + d];
        if (nb < 0 || prev[nb] !== -2 || isWaterBiome(world.biome[nb])) continue;
        const o = owner[nb];
        if (o === 0 && sim.cellPop[nb] === 0) {
          // Free land: only beyond foreign land (free land next door is the normal expansion).
          if (c === source || !isSettlementTarget(sim, nb)) continue;
          prev[nb] = c;
          touched.push(nb);
          const score = capacityAfterRepair(sim, nb) / GOOD_LAND_PEOPLE + terrainAppeal(world, civ.culture, nb) - TRAVEL_EFFORT * step;
          if (score > bestScore) {
            bestScore = score;
            best = nb;
          }
          continue;
        }
        if (o === civ.id || o === 0 || !mayPass(dip, civ.id, o)) continue;
        prev[nb] = c;
        touched.push(nb);
        next.push(nb);
      }
    }
    frontier = next;
  }
  let went = false;
  if (best >= 0) {
    // Toll to every foreign settlement on the way, from the source's stock and money.
    const way: number[] = [];
    for (let c = prev[best]; c !== source; c = prev[c]) way.push(c);
    let total = 0;
    const tolls = way.map((c) => {
      const v = sim.cellPop[c] > 0 && owner[c] !== civ.id ? tollValue(sim, c, owner[c], civ.id, false) : 0;
      total += v;
      return v;
    });
    if (canAfford(sim, source, way, tolls, total)) {
      way.forEach((c, i) =>
        payToll(sim, c, tolls[i], (g) => stockOf(sim.economy, source, g), (g, u) => addStock(sim.economy, source, g, -u, sim.trade), PRICE, source),
      );
      moveGroup(sim, source, best, civ.id, EXPANSION_GROUP);
      for (let c = best; c !== source; c = prev[c]) {
        const from = prev[c];
        const dir = neighborDirection(world, from, c);
        if (dir >= 0) addRoad(world, from, dir);
      }
      went = true;
    }
  }
  for (const c of touched) prev[c] = -2;
  return went;
}

/** Whether the source's goods (asked for along the way) and money cover all tolls. */
function canAfford(sim: Simulation, source: number, way: number[], tolls: number[], total: number): boolean {
  if (total <= sim.economy.money[source]) return true;
  let goods = 0;
  way.forEach((c, i) => {
    let v = 0;
    for (let g = 0; g < PRICE.length; g++) v += Math.min(sim.trade.want[c * PRICE.length + g], stockOf(sim.economy, source, g)) * PRICE[g];
    goods += Math.min(v, tolls[i]);
  });
  return goods + sim.economy.money[source] >= total;
}

/** Breadth-first predecessors for captureDeposits, all -2 between calls. */
let capturePrev = new Int32Array(0);

/** Yearly: every settlement the expansion stop held back this or last year builds on a road to its nearest seat. */
function buildSupplyRoads(sim: Simulation, owner: Uint8Array): void {
  const year = Math.floor(sim.tick / TICKS_PER_YEAR);
  const seats = seatsOf(sim, owner);
  const isSeat = new Uint8Array(sim.world.cellCount);
  for (const list of seats) for (const c of list) isSeat[c] = 1;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (!owner[c] || !sim.frontierBlocked[c] || year + 1 - sim.frontierBlocked[c] > 1) continue;
    if (sim.seatCost[c] === Infinity) continue;
    buildSupplyRoad(sim, c, isSeat, sim.seatCost[c]);
  }
}

/**
 * Yearly, per people of CAPTURE_MIN_PEOPLE that lacks a luxury good whose
 * deposit lies on free land within CAPTURE_REACH hexes: a group of
 * CAPTURE_GROUP from the nearest settlement of CAPTURE_MIN_SOURCE moves one hex towards it,
 * with a road, over hexes that hold such a group. Year by year the people
 * reaches the deposit and builds its workshop there.
 */
function captureDeposits(sim: Simulation, owner: Uint8Array): void {
  const { world, economy } = sim;
  const n = world.cellCount;
  const group = CAPTURE_GROUP;
  // The luxury goods each people makes (workshops standing or being built).
  const makes = new Uint8Array(sim.civSlots);
  for (let c = 0; c < n; c++) {
    if (!owner[c] || !sim.hasBuildings[c]) continue;
    for (let s = c * sim.economy.slots, end = s + sim.economy.slots; s < end; s++) {
      const st = economy.state[s];
      if (st === SlotState.Empty || st === SlotState.Ruin) continue;
      const good = BUILDINGS[economy.type[s]].good;
      if (isStored(good)) makes[owner[c]] |= 1 << (good - FIRST_LUXURY);
    }
  }
  const free = (c: number) => owner[c] === 0 && sim.cellPop[c] === 0 && !isWaterBiome(world.biome[c]) && sim.cellCapacity[c] >= group;
  if (capturePrev.length !== n) capturePrev = new Int32Array(n).fill(-2);
  const prev = capturePrev;
  for (const civ of livingCivilizations(sim)) {
    if (civ.population < CAPTURE_MIN_PEOPLE) continue;
    // Breadth-first from the people's big enough settlements over free land.
    let frontier: number[] = [];
    const touched: number[] = [];
    for (let c = 0; c < n; c++) {
      if (owner[c] === civ.id && sim.cellCivPop[c * sim.civSlots + civ.id] >= CAPTURE_MIN_SOURCE) {
        prev[c] = -1;
        touched.push(c);
        frontier.push(c);
      }
    }
    let found = -1;
    for (let step = 1; step <= CAPTURE_REACH && found < 0 && frontier.length > 0; step++) {
      const next: number[] = [];
      for (const c of frontier) {
        for (let d = 0; d < DIRECTION_COUNT && found < 0; d++) {
          const nb = world.neighbors[c * DIRECTION_COUNT + d];
          if (nb < 0 || prev[nb] !== -2 || !free(nb)) continue;
          prev[nb] = c;
          touched.push(nb);
          const workshop = WORKSHOP_OF[world.deposit[nb]];
          // Luxury deposits always; iron and flint only while the people feels threatened (war phase 1).
          const good = workshop === undefined ? -1 : BUILDINGS[workshop].good;
          if (good >= 0 && !(makes[civ.id] & (1 << (good - FIRST_LUXURY))) && (isLuxury(good) || (isStored(good) && threatened(sim, civ.id, PAIRS)))) found = nb;
          else next.push(nb);
        }
      }
      frontier = next;
    }
    if (found >= 0) {
      // The first hex on the way, and the settlement it starts from.
      let first = found;
      while (prev[prev[first]] !== -1) first = prev[first];
      const source = prev[first];
      const dir = world.neighbors.subarray(source * DIRECTION_COUNT, source * DIRECTION_COUNT + DIRECTION_COUNT).indexOf(first);
      moveGroup(sim, source, first, civ.id, group);
      addRoad(world, source, dir);
      owner[first] = civ.id;
      if (first === found) record(sim, `The ${civ.name} settled the ${GOOD_NAMES[BUILDINGS[WORKSHOP_OF[world.deposit[found]]].good].toLowerCase()} of the ${biomeName(world, found)}.`, found, false);
    }
    for (const c of touched) prev[c] = -2;
  }
}

/** Scratch for splitCutOffLand: group per hex (-1 between calls) and visit stamps. */
let cutGroup = new Int32Array(0);
let cutMarks = new Int32Array(0);
let cutStamp = 0;

/** splitCutOffLand without remembering the owners it saw. */
function splitCutOffLandOnce(sim: Simulation, owner: Uint8Array): void {
  const { world, pop } = sim;
  const n = world.cellCount;
  // Land is only cut off after a border changed (every people is checked)
  // or a hex changed hands since the last check (`cutOwnerSeen`; uprisings
  // and migration happen after it): then the people that lost it is
  // checked, and those that could pass through it. A grace period running
  // is checked again, for its people.
  const dip = sim.diplomacy;
  const seen = sim.cutOwnerSeen;
  let pending: Set<number> | null = null;
  if (sim.bordersSeen === dip.bordersVersion) {
    for (let c = 0; c < n; c++) {
      const lost = seen[c];
      if (lost === 0 || owner[c] === lost) continue;
      (pending ??= new Set()).add(lost);
      // The people that took it, too: land handed over without a road to its capital (a vassal's bloc, Mandat) is cut off as well.
      if (owner[c] !== 0) pending.add(owner[c]);
      for (let p = 1; p <= dip.maxId; p++) if (dip.open[lost * PAIRS + p]) pending.add(p);
    }
    for (let c = 0; c < n; c++) if (dip.cutOffSince[c] >= 0 && owner[c]) (pending ??= new Set()).add(owner[c]);
    if (!pending) return;
  }
  sim.bordersSeen = dip.bordersVersion;
  if (cutGroup.length !== n) {
    cutGroup = new Int32Array(n).fill(-1);
    cutMarks = new Int32Array(n);
  }
  const group = cutGroup;
  for (const parent of livingCivilizations(sim)) {
    if (pending && !pending.has(parent.id)) continue;
    if (owner[parent.capital] !== parent.id) {
      const capital = mostPopulousCell(sim, parent.id, null);
      if (capital < 0 || owner[capital] !== parent.id) continue;
      parent.capital = capital;
    }
    // Roads through its own land and land opened to it connect; foreign
    // land crossed this way doesn't join the group.
    const touched: number[] = [];
    const connect = (start: number, id: number, through: (o: number) => boolean): number[] => {
      const cells = [start];
      const queue = [start];
      group[start] = id;
      touched.push(start);
      for (let k = 0; k < queue.length; k++) {
        const c = queue[k];
        for (let d = 0; d < DIRECTION_COUNT; d++) {
          if (!hasRoad(world, c, d)) continue;
          const nb = world.neighbors[c * DIRECTION_COUNT + d];
          if (nb < 0 || group[nb] >= 0) continue;
          if (owner[nb] === parent.id) {
            group[nb] = id;
            touched.push(nb);
            cells.push(nb);
            queue.push(nb);
          } else if (owner[nb] !== 0 && through(owner[nb]) && group[nb] !== id) {
            group[nb] = id;
            queue.push(nb);
          }
        }
      }
      for (const c of queue) if (owner[c] !== parent.id) group[c] = -1;
      return cells;
    };
    connect(parent.capital, 0, (o) => mayPass(dip, parent.id, o));
    for (let c = 0; c < n; c++) if (owner[c] === parent.id && group[c] === 0) dip.cutOffSince[c] = -1;
    const cutOff: number[][] = [];
    for (let c = 0; c < n; c++) {
      if (owner[c] !== parent.id || group[c] >= 0) continue;
      const cells = connect(c, cutOff.length + 1, () => false);
      // Cut off only by a closed border (connected through any foreign
      // land): GRACE_YEARS to open it again before it breaks away.
      const marks = cutMarks;
      const stamp = ++cutStamp;
      let viaForeign = false;
      const queue = [parent.capital];
      marks[parent.capital] = stamp;
      for (let k = 0; k < queue.length && !viaForeign; k++) {
        const q = queue[k];
        for (let d = 0; d < DIRECTION_COUNT; d++) {
          if (!hasRoad(world, q, d)) continue;
          const nb = world.neighbors[q * DIRECTION_COUNT + d];
          if (nb < 0 || marks[nb] === stamp || owner[nb] === 0) continue;
          if (group[nb] === cutOff.length + 1) viaForeign = true;
          marks[nb] = stamp;
          queue.push(nb);
        }
      }
      let since = sim.tick;
      for (const x of cells) {
        if (dip.cutOffSince[x] < 0) dip.cutOffSince[x] = sim.tick;
        since = Math.min(since, dip.cutOffSince[x]);
      }
      if (viaForeign && sim.tick - since < GRACE_YEARS * TICKS_PER_YEAR) continue;
      cutOff.push(cells);
    }
    for (const c of touched) group[c] = -1;
    // Largest groups first, while civilization slots last.
    const people = (cells: number[]) => cells.reduce((sum, c) => sum + sim.cellCivPop[c * sim.civSlots + parent.id], 0);
    cutOff.sort((a, b) => people(b) - people(a));
    for (const cells of cutOff) {
      const inGroup = new Uint8Array(n);
      for (const c of cells) inGroup[c] = 1;
      const capital = mostPopulousCell(sim, parent.id, inGroup);
      if (capital < 0) continue; // nobody of the people lives there
      const civ = foundCivilization(sim, 'secession', capital, parent);
      if (!civ) break; // all civilization ids in use; try again next quarter
      for (let i = 0; i < pop.end; i++) {
        if (!pop.alive[i] || pop.civ[i] !== parent.id || !inGroup[pop.cell[i]]) continue;
        if (pop.faith[i] >= BELIEVER_FAITH && pop.religion[i] === 0) parent.faithYear.brokeAway++;
        // The faith stays as it is (Requirement Religion 3: a new people keeps its religion).
        changeCiv(sim, i, civ.id);
      }
      for (const c of cells) {
        owner[c] = civ.id;
        dip.cutOffSince[c] = -1;
      }
      record(sim, `The ${civ.name} in the ${biomeName(world, capital)}, cut off from the ${parent.name}, became their own people.`, capital, true);
    }
  }
}

/**
 * Quarterly: a people's hexes that are no longer connected to its capital by
 * roads through its own hexes (e.g. because a hex between them emptied and
 * was lost) found a new civilization, one per cut-off group. This ignores the
 * soft cap MAX_CIVS (only new tribes respect it). Its people keep 60 % of their faith and no
 * longer worship the player (design doc, section 5).
 */
export function splitCutOffLand(sim: Simulation, owner: Uint8Array): void {
  splitCutOffLandOnce(sim, owner);
  sim.cutOwnerSeen.set(owner);
}

/**
 * Moves `count` people of a civilization from one hex to another; settling
 * with another people (`joinCiv`) makes them part of it, faith unchanged.
 */
function moveGroup(sim: Simulation, from: number, to: number, civId: number, count: number, joinCiv = civId): void {
  const { pop } = sim;
  let moved = 0;
  for (let i = 0; i < pop.end && moved < count; i++) {
    if (pop.alive[i] && pop.cell[i] === from && pop.civ[i] === civId) {
      moveInhabitant(sim, i, to);
      if (joinCiv !== civId) {
        if (pop.faith[i] >= BELIEVER_FAITH && pop.religion[i] === 0) {
          sim.civs[civId]!.faithYear.emigrated++;
          sim.civs[joinCiv]!.faithYear.immigrated++;
        }
        changeCiv(sim, i, joinCiv);
      }
      moved++;
    }
  }
}

// ---------------------------------------------------------------------------
// Map snapshot and statistics

/**
 * Recomputes the per-hex snapshot the map shows (owner, population, faith),
 * civilization stats, extinctions and game over.
 */
/** refreshSnapshot's sums, reused (a new world or more peoples make them anew). */
let snapFaith = new Float64Array(0);
let snapCivFaith = new Float64Array(0);
let snapBelievers = new Int32Array(0);
let snapCivPop = new Int32Array(0);
let snapTerritory = new Int32Array(0);

function refreshSnapshot(sim: Simulation): void {
  const { world, pop } = sim;

  if (snapFaith.length !== world.cellCount) snapFaith = new Float64Array(world.cellCount);
  if (snapCivPop.length !== sim.civSlots) {
    snapCivFaith = new Float64Array(sim.civSlots);
    snapBelievers = new Int32Array(sim.civSlots);
    snapCivPop = new Int32Array(sim.civSlots);
    snapTerritory = new Int32Array(sim.civSlots);
  }
  const faithSum = snapFaith.fill(0);
  const believers = snapBelievers.fill(0);
  const civFaithSum = snapCivFaith.fill(0);
  sim.cellAdults.fill(0);
  for (let i = 0; i < pop.end; i++) {
    if (!pop.alive[i]) continue;
    if (pop.age[i] >= ADULT_AGE) sim.cellAdults[pop.cell[i]]++;
    faithSum[pop.cell[i]] += pop.faith[i];
    civFaithSum[pop.civ[i]] += pop.faith[i];
    // Believers of the player's religion (0): Faith, worship and the game's end count them.
    if (pop.faith[i] >= BELIEVER_FAITH && pop.religion[i] === 0) believers[pop.civ[i]]++;
  }

  const civPop = snapCivPop.fill(0);
  const territory = snapTerritory.fill(0);
  for (let c = 0; c < world.cellCount; c++) {
    const people = sim.cellPop[c];
    world.population[c] = people;
    world.faith[c] = people > 0 ? faithSum[c] / people : 0;
    let owner = 0;
    let most = 0;
    // An empty hex has nobody of any people (most hexes: skip them).
    for (let id = 1; people > 0 && id < sim.civSlots; id++) {
      const n = sim.cellCivPop[c * sim.civSlots + id];
      civPop[id] += n;
      if (n > most) {
        most = n;
        owner = id;
      }
    }
    const was = world.owner[c];
    world.owner[c] = owner;
    // A hex that changed hands under a Golden Harvest (the food lever of either people): its food anew.
    if (was !== owner && sim.leaders.lev[was * LEVERS + L.food] !== sim.leaders.lev[owner * LEVERS + L.food]) updateCellSupply(sim, c);
    if (owner) territory[owner]++;
    if (sim.hasBuildings[c]) {
      world.buildings[c] = countSlots(sim.economy, c, SlotState.Standing);
      world.cityTier[c] = cityTier(world.buildings[c], usableSlots(sim, c));
      world.ruins[c] = countSlots(sim.economy, c, SlotState.Ruin) + countSlots(sim.economy, c, SlotState.Repair);
      world.harbors[c] = sim.trade.harbor[c];
    }
    world.seats[c] = owner && sim.hasBuildings[c] && hasSeat(sim.economy, c) ? 1 : 0;
  }
  for (const civ of sim.civs) if (civ && civ.capital >= 0) world.seats[civ.capital] = 2;

  sim.believers = 0;
  for (let id = 1; id < sim.civSlots; id++) {
    const civ = sim.civs[id];
    if (!civ) continue;
    civ.population = civPop[id];
    civ.territory = territory[id];
    civ.believers = believers[id];
    civ.averageFaith = civ.population > 0 ? civFaithSum[id] / civ.population : 0;
    sim.believers += believers[id];
    if (civ.population === 0) {
      record(sim, `The ${civ.name} have vanished.`, civ.capital, true);
      sim.civs[id] = null;
      continue;
    }
    if (sim.cellCivPop[civ.capital * sim.civSlots + id] === 0) civ.capital = mostPopulousCell(sim, id, null);
  }

  world.openBorders.set(sim.diplomacy.open);

  if (sim.believers === 0) {
    sim.gameOver = true;
    record(sim, 'Nobody prays to you anymore.', -1, true);
  }
  sim.snapshotVersion++;
}

export function mostPopulousCell(sim: Simulation, civId: number, allowed: Uint8Array | null): number {
  let best = -1;
  let most = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (allowed && !allowed[c]) continue;
    const n = sim.cellCivPop[c * sim.civSlots + civId];
    if (n > most) {
      most = n;
      best = c;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Civilizations

/** Yearly: culture drift, fading moods and new tribes (new seats of government: see stepSimulation). */
function updateCivilizations(sim: Simulation): void {
  const target = new Float32Array(CULTURE_COUNT);
  for (const civ of livingCivilizations(sim)) {
    pruneMoods(civ, sim.tick);
    const { cells, weights } = civCells(sim, civ.id);
    if (cells.length === 0) continue;
    landCulture(sim.world, cells, weights, target);
    driftCulture(civ.culture, target);
  }
  tryNewTribe(sim);
  updateLeaders(sim);
  updateWorship(sim);
}

function civCells(sim: Simulation, civId: number): { cells: number[]; weights: number[] } {
  const cells: number[] = [];
  const weights: number[] = [];
  for (let c = 0; c < sim.world.cellCount; c++) {
    const n = sim.cellCivPop[c * sim.civSlots + civId];
    if (n > 0) {
      cells.push(c);
      weights.push(n);
    }
  }
  return { cells, weights };
}

// ---------------------------------------------------------------------------
// Satisfaction: migration and breakaway

/**
 * Quarterly: an unhappy settlement sends a group of EXPANSION_GROUP people
 * away, with a yearly chance that grows with its unhappiness (certain at
 * -100), as long as some of its people stay. They go to the best of: a free
 * neighboring hex (a road is built), or a settlement of any people reachable
 * by road within MIGRATION_REACH that has room and is clearly more
 * satisfied. Settling with another people makes them part of it; their faith
 * stays as it is.
 */
function emigrate(sim: Simulation, owner: Uint8Array): void {
  const { world, rng } = sim;
  for (let c = 0; c < world.cellCount; c++) {
    const mood = sim.satisfaction[c];
    const civId = owner[c];
    if (mood >= 0 || civId === 0 || sim.cellCivPop[c * sim.civSlots + civId] <= EXPANSION_GROUP) continue;
    if (rng() >= -mood / SATISFACTION_MAX / 4) continue;
    const target = migrationTarget(sim, owner, c, civId);
    if (target < 0) continue;
    const dir = neighborDirection(world, c, target);
    if (sim.cellPop[target] === 0 && dir >= 0) addRoad(world, c, dir);
    moveGroup(sim, c, target, civId, EXPANSION_GROUP, owner[target] || civId);
    sim.migrations.groups++;
    if (owner[target] && owner[target] !== civId) {
      sim.migrations.abroad++;
      noteEmigration(sim, civId, owner[target]);
    }
  }
}

/** Travel cost along roads from the source, reset for every search (see migrationTarget). */
let roadCost = new Float32Array(0);
const roadHeap = new MinHeap(64);
const roadTouched: number[] = [];

/** Where an unhappy settlement's group goes, or -1 if nowhere is clearly better. */
function migrationTarget(sim: Simulation, owner: Uint8Array, source: number, civId: number): number {
  const { world } = sim;
  const mood = sim.satisfaction[source];
  let best = -1;
  let bestScore = -Infinity;

  // Free land next door, valued by the connection it would have.
  for (let d = 0; d < DIRECTION_COUNT; d++) {
    const nb = world.neighbors[source * DIRECTION_COUNT + d];
    if (nb < 0 || !isSettlementTarget(sim, nb)) continue;
    const step = stepCost(world, source, d);
    const promise = connectionValue(sim.seatCost[source] + step);
    if (promise < mood + MIGRATION_MIN_GAIN) continue;
    const score = promise / SATISFACTION_MAX + capacityAfterRepair(sim, nb) / GOOD_LAND_PEOPLE - TRAVEL_EFFORT * step;
    if (score > bestScore) {
      bestScore = score;
      best = nb;
    }
  }

  // Settlements of any people along the roads.
  if (roadCost.length !== world.cellCount) roadCost = new Float32Array(world.cellCount).fill(Infinity);
  roadCost[source] = 0;
  roadTouched.push(source);
  roadHeap.push(source, 0);
  while (roadHeap.size > 0) {
    const c = roadHeap.pop();
    const here = roadCost[c];
    if (c !== source && sim.cellPop[c] > 0 && owner[c] !== 0) {
      const room = sim.cellCapacity[c] - sim.cellPop[c];
      if (room >= EXPANSION_GROUP && sim.satisfaction[c] >= mood + MIGRATION_MIN_GAIN) {
        const score = sim.satisfaction[c] / SATISFACTION_MAX + room / GOOD_LAND_PEOPLE - TRAVEL_EFFORT * here;
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
    }
    for (let d = 0; d < DIRECTION_COUNT; d++) {
      if (!hasRoad(world, c, d)) continue;
      const nb = world.neighbors[c * DIRECTION_COUNT + d];
      if (nb < 0) continue;
      const next = here + stepCost(world, c, d);
      if (next < roadCost[nb] && next <= MIGRATION_REACH) {
        if (roadCost[nb] === Infinity) roadTouched.push(nb);
        roadCost[nb] = next;
        roadHeap.push(nb, next);
      }
    }
  }
  for (const c of roadTouched) roadCost[c] = Infinity;
  roadTouched.length = 0;
  return best;
}

function neighborDirection(world: World, cell: number, other: number): number {
  for (let d = 0; d < DIRECTION_COUNT; d++) if (world.neighbors[cell * DIRECTION_COUNT + d] === other) return d;
  return -1;
}

/** Statistics only (tools/economyStats.ts: why settlements rise up): called with the settlements of every rebel group (rebellion.ts) before they change sides; unset in the game. */
export const UPRISING_HOOK: { fn: ((sim: Simulation, cells: readonly number[], parent: number) => void) | null } = { fn: null };

/** Occasionally a new people appears in empty, livable land far from everyone. */
function tryNewTribe(sim: Simulation): void {
  const { world, rng } = sim;
  if (simulationYear(sim) < NEW_TRIBE_MIN_YEAR || livingCivilizations(sim).length >= TRIBE_TUNING.maxCivs) return;
  if (rng() >= TRIBE_TUNING.tribeChance) return;

  const settled: number[] = [];
  for (let c = 0; c < world.cellCount; c++) if (sim.cellPop[c] > 0) settled.push(c);
  const near = distanceField(world, settled, NEW_TRIBE_DISTANCE - 1, () => true);

  let best = -1;
  let bestScore = -Infinity;
  for (let c = 0; c < world.cellCount; c++) {
    if (near[c] >= 0 || sim.cellCapacity[c] < 15) continue;
    const score = sim.cellCapacity[c] / GOOD_LAND_PEOPLE - world.danger[c] + rng() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (best < 0) return;

  const civ = foundCivilization(sim, 'tribe', best, null);
  if (!civ) return;
  const size = 15 + Math.floor(rng() * 10);
  for (let i = 0; i < size; i++) addInhabitant(sim, best, civ.id, 2 + Math.floor(rng() * 36), rng() * 0.1);
  record(sim, `A new people, the ${civ.name}, appeared in the ${biomeName(world, best)}.`, best, true);
}

/**
 * Creates a civilization in a free slot. Its culture comes from the land
 * around its capital; a breakaway starts halfway between that and its
 * parent's culture.
 */
export function foundCivilization(
  sim: Simulation,
  origin: CivOrigin,
  capital: number,
  parent: Civilization | null,
): Civilization | null {
  const { world, rng } = sim;
  const living = livingCivilizations(sim);
  let id = sim.civs.indexOf(null, 1);
  if (id < 0 && sim.civSlots <= MAX_CIV_ID) {
    growCivSlots(sim);
    id = sim.civs.indexOf(null, 1);
  }
  if (id < 0) return null;
  const color = pickCivColor(sim.colorRng, living.map((c) => c.color));
  const name = generateCivName(rng, new Set(living.map((c) => c.name)));

  const civ = createCivilization(id, name, color, origin, sim.tick, capital);
  const around = distanceField(world, [capital], 2, (c) => !isWaterBiome(world.biome[c]));
  const cells: number[] = [];
  for (let c = 0; c < world.cellCount; c++) if (around[c] >= 0) cells.push(c);
  landCulture(world, cells, cells.map(() => 1), civ.culture);
  for (let k = 0; k < CULTURE_COUNT; k++) {
    const own = clamp(civ.culture[k] + (rng() - 0.5) * 0.2, 0, 1);
    civ.culture[k] = parent ? (own + parent.culture[k]) / 2 : own;
  }
  if (parent) civ.parentName = parent.name;
  addMood(civ, 'A new people', MOOD_NEW_PEOPLE, sim.tick);
  resetCivRelations(sim.diplomacy, id);
  resetWarCiv(sim, id);
  resetLeaderCiv(sim, id);
  resetGodCiv(sim, id);
  resetFaithCiv(sim, id);
  resetMandateCiv(sim, id);
  if (parent && origin === 'revolution') {
    leaderEvent(sim, parent.id, Ev.Uprising);
    sim.leaders.uprisings[parent.id]++;
  }
  sim.civs[id] = civ;
  return civ;
}

/**
 * Doubles the room for civilization ids (up to MAX_CIV_ID): `civs` gets free
 * slots and `cellCivPop` is copied into a wider layout. Rare, so the copy is fine.
 */
function growCivSlots(sim: Simulation): void {
  const old = sim.civSlots;
  const slots = Math.min(old * 2, MAX_CIV_ID + 1);
  const n = sim.world.cellCount;
  const cellCivPop = new Int32Array(n * slots);
  for (let c = 0; c < n; c++) cellCivPop.set(sim.cellCivPop.subarray(c * old, (c + 1) * old), c * slots);
  sim.cellCivPop = cellCivPop;
  for (let id = old; id < slots; id++) sim.civs.push(null);
  sim.civSlots = slots;
}

// ---------------------------------------------------------------------------
// Helpers

/**
 * Breadth-first hex distance from the source cells, walking only through
 * cells that `passable` allows. -1 for cells not reached within `maxDistance`.
 */
function distanceField(
  world: World,
  sources: readonly number[],
  maxDistance: number,
  passable: (cell: number) => boolean,
): Int32Array {
  const distance = new Int32Array(world.cellCount).fill(-1);
  let frontier: number[] = [];
  for (const s of sources) {
    if (s < 0 || distance[s] >= 0) continue;
    distance[s] = 0;
    frontier.push(s);
  }
  for (let d = 1; d <= maxDistance && frontier.length > 0; d++) {
    const next: number[] = [];
    for (const c of frontier) {
      for (let k = 0; k < DIRECTION_COUNT; k++) {
        const nb = world.neighbors[c * DIRECTION_COUNT + k];
        if (nb < 0 || distance[nb] >= 0 || !passable(nb)) continue;
        distance[nb] = d;
        next.push(nb);
      }
    }
    frontier = next;
  }
  return distance;
}

function biomeName(world: World, cell: number): string {
  return BIOMES[world.biome[cell]].name.toLowerCase();
}

export function record(sim: Simulation, text: string, cell: number, important = false): void {
  sim.chronicle.push({ tick: sim.tick, text, cell, important });
}
